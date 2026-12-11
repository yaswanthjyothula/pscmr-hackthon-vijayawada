"""End-to-end run (SDD B1.2): load -> data quality -> detect -> agents -> coordinator -> baselines -> KPIs.

Used by the API, run_scenario.py and evaluate.py. Every number in the result comes from tools, the
solver or the simulator.
"""
from __future__ import annotations

import concurrent.futures as cf
import csv
import hashlib
import json
import time
import uuid
from pathlib import Path
from typing import Callable, Optional

from src.agents.demand_agent import DemandAgent
from src.agents.inventory_agent import InventoryAgent
from src.agents.llm_client import LLMClient
from src.agents.logistics_agent import LogisticsAgent
from src.agents.supplier_risk_agent import SupplierRiskAgent
from src.baselines import opt_only
from src.baselines.reorder import ReorderPolicy
from src.config import ROOT
from src.coordinator import coordinator
from src.data import quality
from src.data.loader import Network, load_network
from src.schemas import AgentContext, AgentResult, DQIssue, Limits, Scenario
from src.sim import kpis as kpi_mod
from src.sim.simulator import PlanController, SimResult, simulate
from src.tools.supply_tools import compute_shortage

Progress = Optional[Callable[[str, float], None]]
RUNS_DIR = ROOT / "runs"


class BlockingDataError(Exception):
    def __init__(self, issues):
        super().__init__("Blocking data-quality issues")
        self.issues = issues


def _stage(cb: Progress, name: str, pct: float):
    if cb:
        cb(name, pct)


def run_agents(net: Network, shortage, llm: LLMClient, run_id: str, progress: Progress = None) -> list[AgentResult]:
    """Demand first (Inventory needs its forecast), then Supplier Risk, Inventory and Logistics in parallel."""
    cfg = net.cfg
    timeout = float(cfg["agents"]["timeout_s"])
    warnings = [i for i in net.dq_issues if i.severity == "WARNING"]

    def ctx(peers=None):
        return AgentContext(run_id=run_id, scenario=net.scenario, data_slice={}, shortage_summary=shortage,
                            dq_warnings=warnings, peer_outputs=peers or {})

    results: list[AgentResult] = []
    _stage(progress, "Running agents (1 of 4): Demand Intelligence", 0.25)
    demand = DemandAgent(cfg)
    dres = _with_timeout(lambda: demand.run(net, ctx(), llm), timeout, "demand")
    results.append(dres)
    peers = {"forecast": dres.tool_results.get("forecast", {}), "demand_at_risk": dres.tool_results.get("demand_at_risk")}
    _stage(progress, "Running agents (4 of 4): Supplier Risk, Inventory, Logistics", 0.4)
    agents = [SupplierRiskAgent(cfg), InventoryAgent(cfg), LogisticsAgent(cfg)]
    with cf.ThreadPoolExecutor(max_workers=3) as ex:
        futs = {a.name: ex.submit(a.run, net, ctx(peers), llm) for a in agents}
        for a in agents:
            try:
                results.append(futs[a.name].result(timeout=timeout))
            except cf.TimeoutError:
                results.append(AgentResult(agent=a.name, proposals=[], tool_results={}, timed_out=True))
    return results


def _with_timeout(fn, timeout, name):
    with cf.ThreadPoolExecutor(max_workers=1) as ex:
        fut = ex.submit(fn)
        try:
            return fut.result(timeout=timeout)
        except cf.TimeoutError:
            return AgentResult(agent=name, proposals=[], tool_results={}, timed_out=True)


def series(sim: SimResult, net: Network) -> dict:
    """Compact daily series for charts."""
    log = sim.log
    return {
        "day": [r["day"] for r in log],
        "backlog": [round(r["backlog"]) for r in log],
        "served": [round(r["served"]) for r in log],
        "demand": [round(r["demand"]) for r in log],
        "dc_inventory": [round(sum(r[f"fg_{d}"] for d in net.dcs)) for r in log],
        "by_dc": {d: [round(r[f"fg_{d}"]) for r in log] for d in net.dcs},
        "backlog_by_dc": {d: [round(r[f"backlog_{d}"]) for r in log] for d in net.dcs},
        "comp": {p: [round(r[f"comp_{p}"]) for r in log] for p in net.plants},
    }


def run_baselines(net: Network) -> dict:
    t0 = time.perf_counter()
    reorder_sim = simulate(net, ReorderPolicy(net), "reorder")
    r_k = kpi_mod.compute(reorder_sim, time.perf_counter() - t0)
    t1 = time.perf_counter()
    plan, info = opt_only.plan(net)
    opt_sim = simulate(net, PlanController(plan), "opt_only")
    o_k = kpi_mod.compute(opt_sim, time.perf_counter() - t1)
    return {"reorder": {"kpis": r_k, "sim": reorder_sim},
            "opt_only": {"kpis": o_k, "sim": opt_sim, "plan": plan, "solver": info}}


def apply_stock_snapshot(net: Network, snap: dict) -> None:
    """Replace the generated on-hand figures with counted stock (api/stock.py snapshot).

    The count's age becomes last_updated, so DQ-06 flags counts older than the stale limit and the
    agents lower their confidence for those sites. Large changes against the previous figure become a
    DQ-09 warning for the planner. The data hash then covers the snapshot, keeping runs traceable."""
    for r in snap["rows"]:
        key = (r["node_id"], r["sku"])
        if key not in net.inv:
            continue
        net.inv[key]["on_hand"] = float(r["on_hand"])
        net.inv[key]["last_updated"] = -int(r["age_days"])
        if "LARGE_CHANGE" in (r.get("flags") or []):
            net.load_issues.append(DQIssue(
                rule="DQ-09", severity="WARNING", file="stock_counts", node_id=r["node_id"],
                message=f"{net.name(r['node_id'])} {r['sku']} count of {r['on_hand']:.0f} by {r['counted_by']} "
                        f"is a large change from the previous figure",
                handling="Value used; planner should confirm the count with the site."))
    net.data_hash = hashlib.sha256(f"{net.data_hash}:{snap['hash']}".encode()).hexdigest()


def run_full(seed: int, scenario: Scenario | str, llm_on: bool = True, limits: Limits | None = None,
             progress: Progress = None, run_id: str | None = None, save: bool = True,
             demand_scale: float = 1.0, with_baselines: bool = True, stock_snapshot: dict | None = None) -> dict:
    run_id = run_id or f"run-{uuid.uuid4().hex[:8]}"
    t_start = time.perf_counter()
    stages = {}
    _stage(progress, "Validating data", 0.05)
    net = load_network(seed, scenario, demand_scale=demand_scale)
    if stock_snapshot:
        apply_stock_snapshot(net, stock_snapshot)
    issues = quality.check(net)
    blocking = quality.blocking(issues)
    if blocking:
        raise BlockingDataError(blocking)
    stages["validate_s"] = round(time.perf_counter() - t_start, 3)

    _stage(progress, "Detecting disruption", 0.15)
    shortage = compute_shortage(net)
    llm = LLMClient(net.cfg, enabled=llm_on)

    t = time.perf_counter()
    agent_results = run_agents(net, shortage, llm, run_id, progress)
    stages["agents_s"] = round(time.perf_counter() - t, 3)
    proposals = [p for r in agent_results for p in r.proposals]

    _stage(progress, "Resolving conflicts and solving options A, B, C", 0.6)
    t = time.perf_counter()
    coord = coordinator.run(net, proposals, shortage, llm, limits, run_id=run_id)
    stages["coordinator_s"] = round(time.perf_counter() - t, 3)
    runtime_to_options = round(time.perf_counter() - t_start, 3)
    for o in coord.options:
        o.kpis.runtime_s = runtime_to_options

    baselines = None
    if with_baselines:
        _stage(progress, "Simulating baselines", 0.85)
        t = time.perf_counter()
        baselines = run_baselines(net)
        stages["baselines_s"] = round(time.perf_counter() - t, 3)

    _stage(progress, "Writing explanations", 0.95)
    result = {
        "run_id": run_id, "seed": seed, "scenario": net.scenario.model_dump(), "config_hash": net.config_hash,
        "data_hash": net.data_hash, "llm": llm.stats(), "stages": stages, "runtime_s": runtime_to_options,
        "dq_issues": [i.model_dump() for i in issues], "shortage": shortage.model_dump(),
        "agents": [r.model_dump() for r in agent_results],
        "proposals": [p.model_dump() for p in proposals],
        "conflicts": [c.model_dump() for c in coord.conflicts],
        "candidates": [c.model_dump() for c in coord.candidates],
        "options": [o.model_dump() for o in coord.options],
        "option_rule": coord.option_rule, "option_rule_text": coord.option_rule_text,
        "limits": (limits or Limits()).model_dump(),
        "stock": ({"source": "counts", "taken_at": stock_snapshot["taken_at"], "hash": stock_snapshot["hash"],
                   "rows": stock_snapshot["rows"]} if stock_snapshot else {"source": "dataset"}),
        "_net": net, "_coord": coord, "_baselines": baselines, "_proposals": proposals, "_shortage": shortage,
    }
    if save:
        save_run(result)
    _stage(progress, "Done", 1.0)
    return result


def save_run(result: dict) -> Path:
    """runs/<run_id>/: proposals.json, plan_options.json, dq_report.json, sim_log.csv (DR-10..DR-15)."""
    out = RUNS_DIR / result["run_id"]
    out.mkdir(parents=True, exist_ok=True)
    (out / "proposals.json").write_text(json.dumps(result["proposals"], indent=1, default=str), encoding="utf-8")
    (out / "plan_options.json").write_text(json.dumps(result["options"], indent=1, default=str), encoding="utf-8")
    if result.get("stock", {}).get("source") == "counts":
        (out / "stock_snapshot.json").write_text(json.dumps(result["stock"], indent=1), encoding="utf-8")
    (out / "dq_report.json").write_text(json.dumps(result["dq_issues"], indent=1, default=str), encoding="utf-8")
    sims = {f"openchain_{k}": v for k, v in result["_coord"].sims.items()}
    if result.get("_baselines"):
        sims["reorder"] = result["_baselines"]["reorder"]["sim"]
        sims["opt_only"] = result["_baselines"]["opt_only"]["sim"]
    rows = []
    for method, sim in sims.items():
        for r in sim.log:
            rows.append({"method": method, **{k: (round(v, 2) if isinstance(v, float) else v) for k, v in r.items()}})
    if rows:
        with open(out / "sim_log.csv", "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()), lineterminator="\n")
            w.writeheader()
            w.writerows(rows)
    return out


def rerun_coordinator(prev: dict, limits: Limits, revision: int, llm_on: bool = True) -> dict:
    """Modify flow (FR-42): new limits re-run the coordinator only; agents are not re-run."""
    net: Network = prev["_net"]
    llm = LLMClient(net.cfg, enabled=llm_on)
    coord = coordinator.run(net, prev["_proposals"], prev["_shortage"], llm, limits, revision=revision,
                            run_id=prev["run_id"])
    out = dict(prev)
    out["options"] = [o.model_dump() for o in coord.options]
    out["option_rule"], out["option_rule_text"] = coord.option_rule, coord.option_rule_text
    out["conflicts"] = [c.model_dump() for c in coord.conflicts]
    out["candidates"] = [c.model_dump() for c in coord.candidates]
    out["limits"] = limits.model_dump()
    out["_coord"] = coord
    out["revision"] = revision
    return out
