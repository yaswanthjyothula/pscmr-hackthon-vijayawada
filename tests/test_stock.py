"""Stock counts: role scope, validation, append-only history and use in planner runs."""
from datetime import datetime, timedelta, timezone

import pytest

from api import stock
from src import pipeline
from src.data import quality
from src.data.loader import load_network

WH, PLANT, ADMIN, PLANNER = "Execution – Warehouse", "Execution – Plant", "Super admin", "Supply chain planner"


@pytest.fixture
def store(tmp_path):
    p = tmp_path / "stock_counts.jsonl"
    stock._LOADED_FROM = None
    yield p
    stock._LOADED_FROM = None


def test_role_scope(store):
    m = stock.master()
    assert stock.allowed_nodes(WH, m["nodes"]) == {"DC1", "DC2", "DC3"}
    assert stock.allowed_nodes(PLANT, m["nodes"]) == {"P1", "P2"}
    assert stock.allowed_nodes(ADMIN, m["nodes"]) == {"DC1", "DC2", "DC3", "P1", "P2"}
    with pytest.raises(stock.StockError) as e:
        stock.submit([{"node_id": "P1", "sku": "COMP-1", "counted": 10}], WH, "Sunil", None, "form", path=store)
    assert e.value.status == 422 and "cannot update" in e.value.errors[0]
    with pytest.raises(stock.StockError) as e:
        stock.submit([{"node_id": "DC1", "sku": "FG-A", "counted": 10}], PLANNER, "Ananya", None, "form", path=store)
    assert e.value.status == 403


def test_validation_is_all_or_nothing(store):
    bad = [{"node_id": "DC1", "sku": "FG-A", "counted": 900},
           {"node_id": "DC2", "sku": "FG-A", "counted": -5},
           {"node_id": "DC3", "sku": "FG-B", "counted": 100, "blocked": 200},
           {"node_id": "DC3", "sku": "FG-A", "counted": 99999},
           {"node_id": "DC9", "sku": "FG-A", "counted": 1},
           {"node_id": "DC1", "sku": "FG-B", "counted": 1.5}]
    with pytest.raises(stock.StockError) as e:
        stock.submit(bad, WH, "Sunil", None, "form", path=store)
    assert len(e.value.errors) == 5
    assert stock.history(path=store) == []  # the valid first row was not saved either


def test_submit_latest_and_flags(store):
    rows = stock.submit([{"node_id": "dc3", "sku": "fg-a", "counted": 300, "blocked": 20, "note": "cycle count"}],
                        WH, "Sunil Patil", None, "form", path=store)
    r = rows[0]
    assert (r["node_id"], r["sku"], r["on_hand"], r["previous"]) == ("DC3", "FG-A", 280, 1080)
    assert r["flags"] == ["LARGE_CHANGE"]
    stock.submit([{"node_id": "DC3", "sku": "FG-A", "counted": 290}], WH, "Sunil Patil", None, "form", path=store)
    assert stock.latest(path=store)[("DC3", "FG-A")]["on_hand"] == 290
    assert len(stock.history(path=store)) == 2
    pos = {(p["node_id"], p["sku"]): p for p in stock.position(path=store)}
    assert pos[("DC3", "FG-A")]["source"] == "count" and pos[("DC1", "FG-A")]["source"] == "dataset"
    # store survives a reload from disk
    stock._LOADED_FROM = None
    assert len(stock.history(path=store)) == 2


def test_csv_parse():
    rows = stock.parse_csv("﻿node_id,sku,counted,blocked,note\nDC1,FG-A,1100,0,ok\n\nDC1,FG-B,780,,\n")
    assert rows == [{"node_id": "DC1", "sku": "FG-A", "counted": "1100", "blocked": "0", "note": "ok"},
                    {"node_id": "DC1", "sku": "FG-B", "counted": "780", "blocked": "", "note": ""}]
    with pytest.raises(stock.StockError):
        stock.parse_csv("site,qty\nDC1,5\n")


def test_snapshot_changes_run_inputs(store):
    stock.submit([{"node_id": "DC3", "sku": "FG-A", "counted": 300}], WH, "Sunil Patil", None, "form", path=store)
    later = datetime.now(timezone.utc) + timedelta(days=4)
    snap = stock.snapshot(path=store, now=later)
    assert snap["rows"][0]["age_days"] == 4 and len(snap["hash"]) == 64

    base = load_network(42, "SC-1")
    net = load_network(42, "SC-1")
    pipeline.apply_stock_snapshot(net, snap)
    assert net.inv[("DC3", "FG-A")]["on_hand"] == 300 and net.inv[("DC1", "FG-A")] == base.inv[("DC1", "FG-A")]
    assert net.data_hash != base.data_hash
    rules = {(i.rule, i.node_id) for i in quality.check(net)}
    assert ("DQ-06", "DC3") in rules and ("DQ-09", "DC3") in rules   # 4-day-old count is stale; big drop flagged


def test_no_counts_no_snapshot(store):
    assert stock.snapshot(path=store) is None


# ----------------------------------------------------------------------------- API (signed-in roles, mocked Supabase)
@pytest.fixture
def client(monkeypatch, store):
    from fastapi.testclient import TestClient
    from api import auth, server
    people = {"tok-wh": auth.Identity("u1", "w@example.test", "Sunil Patil", WH),
              "tok-plan": auth.Identity("u2", "p@example.test", "Ananya Rao", PLANNER)}
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.test")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    monkeypatch.setattr(auth, "identify", lambda h: people[h.split(" ", 1)[1]])
    monkeypatch.setattr(stock, "STORE_PATH", store)
    events = []
    monkeypatch.setattr(server.audit, "append", lambda event, planner, **kw: events.append((event, planner, kw)) or {})
    return TestClient(server.app), events


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def test_api_role_comes_from_the_session(client):
    c, events = client
    # the body claims Super admin, the session says warehouse: P1 is refused
    r = c.post("/api/stock", headers=H("tok-wh"), json={"entries": [{"node_id": "P1", "sku": "COMP-1", "counted": 5}],
                                                         "planner": "x", "role": "Super admin"})
    assert r.status_code == 422 and "cannot update" in r.json()["detail"]["errors"][0]
    r = c.post("/api/stock", headers=H("tok-plan"), json={"entries": [{"node_id": "DC1", "sku": "FG-A", "counted": 5}]})
    assert r.status_code == 403
    r = c.post("/api/stock", headers=H("tok-wh"), json={"entries": [{"node_id": "DC1", "sku": "FG-A", "counted": 1150}]})
    assert r.status_code == 200 and r.json()["rows"][0]["counted_by"] == "Sunil Patil"
    assert events[-1][0] == "STOCK_COUNTED" and events[-1][1] == "Sunil Patil"
    r = c.post("/api/stock/csv", headers=H("tok-wh"), json={"csv": "node_id,sku,counted\nDC2,FG-B,700\n"})
    assert r.status_code == 200 and r.json()["rows"][0]["source"] == "csv"
    pos = {(p["node_id"], p["sku"]): p for p in c.get("/api/stock", headers=H("tok-plan")).json()["rows"]}
    assert pos[("DC1", "FG-A")]["on_hand"] == 1150 and pos[("DC2", "FG-B")]["source"] == "count"
    assert c.get("/api/stock", headers=H("tok-wh")).json()["my_nodes"] == ["DC1", "DC2", "DC3"]
    assert len(c.get("/api/stock/history", headers=H("tok-plan")).json()) == 2
