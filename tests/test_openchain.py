"""OpenChAIn acceptance tests (SRS T-01..T-14). Run: python -m pytest -q

The full pipeline runs once per scenario (module-scoped fixtures) without the LLM, so the suite
is deterministic and needs no API key.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from src.config import load_config
from src.coordinator import numbers
from src.coordinator.conflicts import detect
from src.coordinator.validator import validate
from src.data import quality
from src.data.generate_data import generate
from src.data.loader import custom_scenario, load_network
from src.governance import audit
from src.pipeline import run_full
from src.schemas import Plan, Proposal
from src.sim.kpis import recovery_time
from src.tools.supply_tools import compute_shortage


def _net(scenario, seed=42):
    """Load a network the way the pipeline does: quality.check() also builds the cleaned demand plan."""
    net = load_network(seed, scenario)
    quality.check(net)
    return net


@pytest.fixture(scope="module")
def sc1():
    return run_full(42, "SC-1", llm_on=False, save=False, run_id="t-sc1")


@pytest.fixture(scope="module")
def sc0():
    return run_full(42, "SC-0", llm_on=False, save=False, with_baselines=False)


# T-01 reproducibility: same seed + config -> identical bytes
def test_t01_same_seed_same_hash(tmp_path):
    a = generate(42, out_dir=tmp_path / "a")
    b = generate(42, out_dir=tmp_path / "b")
    c = generate(7, out_dir=tmp_path / "c")
    assert a["data_hash"] == b["data_hash"]
    assert a["files"] == b["files"]
    assert a["data_hash"] != c["data_hash"]


# T-02 network matches the handoff spec
def test_t02_network_values():
    net = load_network(42, "SC-0")
    sup = {s.id: s for s in net.suppliers} if isinstance(net.suppliers, list) else net.suppliers
    cfg = load_config()
    caps = {s["supplier_id"]: s["daily_capacity"] for s in cfg["suppliers"]}
    assert caps == {"S1": 900, "S2": 200, "S3": 100}
    assert sum(p["daily_capacity"] for p in cfg["plants"]) == 1100
    assert sup is not None


# T-03 SC-1 shortage timing and size (spec: P1 ~day 13, P2 ~day 16, ~4,900 coils)
def test_t03_sc1_shortage():
    sh = compute_shortage(_net("SC-1"))
    by = {p.plant: p for p in sh.plants}
    assert sh.disrupted_supplier == "S1"
    assert 11 <= by["P1"].stockout_day <= 14
    assert 13 <= by["P2"].stockout_day <= 17
    assert 4000 <= sh.total_shortfall_units <= 5600


# T-04 normal scenario has no shortage and every option coincides at full service
def test_t04_sc0_no_disruption(sc0):
    assert sc0["shortage"]["total_shortfall_units"] == 0
    for o in sc0["options"]:
        assert o["kpis"]["fill_rate"] >= 0.999


# T-05 determinism: two runs give identical plans and KPIs
def test_t05_pipeline_deterministic(sc1):
    again = run_full(42, "SC-1", llm_on=False, save=False, with_baselines=False, run_id="t-sc1")
    def strip(o):  # wall-clock runtimes are the only fields allowed to differ
        o = json.loads(json.dumps(o))
        o.pop("solver", None)
        o["kpis"].pop("runtime_s", None)
        o["plan"].get("est_kpis", {}).pop("runtime_s", None)
        return o
    assert [strip(o) for o in again["options"]] == [strip(o) for o in sc1["options"]]


# T-06 option ordering: B serves at least as well as C, C at least as well as A; no hard violations
def test_t06_options_ordered(sc1):
    o = {x["option"]: x for x in sc1["options"]}
    assert set(o) == {"A", "B", "C"}
    assert o["B"]["kpis"]["fill_rate"] >= o["C"]["kpis"]["fill_rate"] - 1e-6
    assert o["C"]["kpis"]["fill_rate"] >= o["A"]["kpis"]["fill_rate"] - 1e-6
    assert all(x["kpis"]["constraint_violations"] == 0 for x in sc1["options"])
    assert all(not x["violations"] for x in sc1["options"])


# T-07 OpenChAIn beats the reorder rule and protects key accounts
def test_t07_beats_reorder(sc1):
    c = next(x for x in sc1["options"] if x["option"] == "C")
    reorder = sc1["_baselines"]["reorder"]["kpis"]
    assert c["kpis"]["fill_rate"] > reorder.fill_rate
    assert c["kpis"]["fill_rate_key"] >= load_config()["service"]["KEY"]["fill_rate_target"] - 1e-6


# T-08 agents only propose valid schema objects; proposals carry rationale <= 400 chars
def test_t08_proposals_schema(sc1):
    assert len(sc1["proposals"]) >= 4
    agents = {p["agent"] for p in sc1["proposals"]}
    assert {"demand", "supplier_risk", "inventory", "logistics"} <= agents
    for p in sc1["proposals"]:
        Proposal(**p)
        assert len(p["rationale"]) <= 400
        assert 0 <= p["confidence"] <= 0.95


# T-09 conflict detection: duplicate and out-of-window proposals are caught
def test_t09_conflicts():
    net = _net("SC-1")
    base = dict(agent="supplier_risk", action="ALT_SOURCE", sku="COMP-1", from_node="S2", to_node="P2",
                lane_id="S2-P2-N", qty=1000, start_day=12, end_day=16, est_cost=1000.0, est_units_protected=1000,
                confidence=0.8, rationale="test")
    props = [Proposal(proposal_id="SR-1", **base), Proposal(proposal_id="SR-2", **base),
             Proposal(proposal_id="SR-3", **(base | {"start_day": 1, "end_day": 2}))]
    conflicts, _, rejected = detect(props, net, 41)
    rules = {c.rule for c in conflicts} | {r.reason.split(":")[0] for r in rejected}
    assert any("CF-2" in r for r in rules)
    assert any("CF-5" in r for r in rules) or any(r.proposal_id == "SR-3" for r in rejected)


# T-10 validator flags a supplier over-capacity plan
def test_t10_validator_catches_violation():
    net = _net("SC-1")
    plan = Plan(plan_id="bad", method="openchain", lines=[{"day": 12, "kind": "PURCHASE", "sku": "COMP-1", "from_node": "S1", "to_node": "P1",
                                       "lane_id": "S1-P1-N", "qty": 500}])
    v = validate(plan, net)
    assert v, "S1 has zero capacity on day 12; the validator must flag it"


# T-11 number-checker accepts tool numbers and rejects invented ones (Indian digit grouping)
def test_t11_number_checker():
    allowed = numbers.collect_numbers({"cost": 709195.0, "fill": 0.694, "units": 4998})
    assert numbers.check("Option C costs Rs 7,09,195 and reaches 69.4% fill, protecting 4,998 units.", allowed) == []
    assert numbers.check("Option C costs Rs 9,99,999.", allowed)


# T-12 bad data (SC-4) is detected but not blocking; confidence drops for flagged proposals
def test_t12_bad_data_flags():
    net = load_network(42, "SC-4")
    issues = quality.check(net)
    rules = {i.rule for i in issues}
    assert {"DQ-04", "DQ-05", "DQ-06"} <= rules
    assert not quality.blocking(issues)


# T-13 audit log is an append-only hash chain; tampering is detected
def test_t13_audit_chain(tmp_path):
    log = tmp_path / "audit.jsonl"
    audit.append("RUN_STARTED", "tester", path=log, run_id="X1")
    audit.append("PLAN_APPROVED", "tester", path=log, run_id="X1", option_id="C")
    assert audit.verify(log)["ok"]
    lines = log.read_text(encoding="utf-8").splitlines()
    rec = json.loads(lines[0]); rec["planner"] = "mallory"; lines[0] = json.dumps(rec)
    log.write_text("\n".join(lines) + "\n", encoding="utf-8")
    assert not audit.verify(log)["ok"]


# T-14 API: roles enforced, approval above the limit goes to the head, then tasks are created
def test_t14_api_flow():
    from fastapi.testclient import TestClient
    import api.server as server

    client = TestClient(server.app)
    assert client.get("/api/health").status_code == 200
    r = client.post("/api/runs", json={"seed": 42, "scenario_id": "SC-1", "llm": False, "planner": "T", "role": "Supply chain planner"})
    rid = r.json()["run_id"]
    for _ in range(600):
        st = client.get(f"/api/runs/{rid}").json()
        if st["status"] != "RUNNING":
            break
        import time; time.sleep(0.1)
    assert st["status"] == "AWAITING_APPROVAL"
    viewer = client.post(f"/api/runs/{rid}/decision", json={"option": "C", "decision": "APPROVE", "planner": "V", "role": "Viewer"})
    assert viewer.status_code == 403
    no_reason = client.post(f"/api/runs/{rid}/decision", json={"option": "C", "decision": "REJECT", "planner": "T", "role": "Supply chain planner"})
    assert no_reason.status_code in (400, 422)
    opt = next(o for o in st["options"] if o["option"] == "B")
    d = client.post(f"/api/runs/{rid}/decision", json={"option": "B", "decision": "APPROVE", "planner": "T", "role": "Supply chain planner"}).json()
    if opt["needs_head_approval"]:
        assert d["status"] == "AWAITING_HEAD"
        h = client.post(f"/api/runs/{rid}/head-decision", json={"decision": "APPROVE", "planner": "H", "role": "Supply chain head"})
        assert h.json()["status"] == "APPROVED"
    tasks = client.get(f"/api/tasks?run_id={rid}").json()
    assert tasks and all(t["run_id"] == rid for t in tasks)


def test_recovery_time_ignores_brief_gaps():
    log = [{"backlog": b} for b in [0, 0, 5, 0, 0, 0, 7, 3, 0, 0, 0, 0]]
    assert recovery_time(log, 1) == 8 - 1
    assert recovery_time([{"backlog": 0}] * 10, 2) == 0
    assert recovery_time([{"backlog": 1}] * 10, 2) is None


def test_custom_scenario_matches_sc1():
    a = compute_shortage(_net(custom_scenario("S1", 10, 7, 0, 1.0, 0.0)))
    b = compute_shortage(_net("SC-1"))
    assert a.total_shortfall_units == b.total_shortfall_units
