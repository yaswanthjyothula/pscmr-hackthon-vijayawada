"""Production hardening: fail-closed start, role-limited reads, task ownership, run queue, persistence,
audit outbox, CSV safety and user administration (Supabase mocked; no network)."""
import json
import threading

import pytest
from fastapi.testclient import TestClient

from api import admin_users, auth, server, state_store
from src.governance import audit

P, H, A, W, PROC, V, SAP = ("Supply chain planner", "Supply chain head", "Auditor", "Execution – Warehouse",
                            "Execution – Procurement", "Viewer", "SAP admin")
PEOPLE = {f"tok-{i}": auth.Identity(f"u{i}", f"{i}@example.test", f"Person {i}", r)
          for i, r in enumerate([P, H, A, W, PROC, V, SAP, "Super admin"])}
TOK = {r: t for t, i in PEOPLE.items() for r in [i.role]}


def h(role):
    return {"Authorization": f"Bearer {TOK[role]}"}


@pytest.fixture
def signed_in(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.test")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    monkeypatch.setattr(auth, "identify", lambda hdr: PEOPLE[hdr.split(" ", 1)[1]])
    monkeypatch.setattr(server, "_RATE", {})
    return TestClient(server.app)


def test_production_refuses_to_start_without_sign_in(monkeypatch):
    monkeypatch.setenv("OPENCHAIN_ENV", "production")
    with pytest.raises(RuntimeError, match="Refusing to start"):
        auth.startup_check(sync_enabled=False)
    monkeypatch.setenv("SUPABASE_URL", "https://x.supabase.test")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "k")
    with pytest.raises(RuntimeError, match="SUPABASE_SECRET_KEY"):
        auth.startup_check(sync_enabled=False)
    auth.startup_check(sync_enabled=True)            # fully configured: starts
    monkeypatch.setenv("OPENCHAIN_ENV", "development")
    monkeypatch.setenv("SUPABASE_URL", "")
    auth.startup_check(sync_enabled=False)           # local demo still runs offline


def test_reads_follow_the_role_matrix(signed_in):
    c = signed_in
    assert c.get("/api/audit", headers=h(V)).status_code == 403
    assert c.get("/api/audit.csv", headers=h(W)).status_code == 403
    assert c.get("/api/audit", headers=h(A)).status_code == 200
    assert c.get("/api/tasks", headers=h(A)).status_code == 403
    assert c.get("/api/tasks", headers=h(W)).status_code == 200
    assert c.get("/api/stock", headers=h(V)).status_code == 403
    assert c.get("/api/stock", headers=h(SAP)).status_code == 200
    assert c.get("/api/data-sources", headers=h(P)).status_code == 403
    assert c.get("/api/runs", headers=h(V)).status_code == 200


def test_only_the_owning_team_or_planners_update_tasks(signed_in, monkeypatch):
    c = signed_in
    task = {"task_id": "PL-ABCDEF-T01", "run_id": "PL-ABCDEF", "option": "C", "team": "Warehouse", "what": "Move stock",
            "start_day": 10, "end_day": 11, "qty": 100, "cost": 0, "status": "OPEN", "created": "x", "created_by": "P"}
    monkeypatch.setattr(server, "_TASKS", [task])
    monkeypatch.setattr(server, "_HYDRATED", True)
    body = {"status": "IN_PROGRESS", "planner": "x", "role": "Super admin"}   # the body's role is ignored
    assert c.post("/api/tasks/PL-ABCDEF-T01", headers=h(PROC), json=body).status_code == 403
    assert c.post("/api/tasks/PL-ABCDEF-T01", headers=h(A), json=body).status_code == 403
    assert c.post("/api/tasks/PL-ABCDEF-T01", headers=h(W), json=body).status_code == 200
    blocked = {"status": "BLOCKED", "planner": "x", "role": "x"}
    assert c.post("/api/tasks/PL-ABCDEF-T01", headers=h(W), json=blocked).status_code == 422   # needs a note
    assert c.post("/api/tasks/PL-ABCDEF-T01", headers=h(P), json={**blocked, "note": "Truck broke down"}).status_code == 200
    assert json.loads(state_store.TASKS_PATH.read_text())[0]["status"] == "BLOCKED"          # persisted locally


def test_text_fields_are_bounded(signed_in):
    r = signed_in.post("/api/runs/PL-ABCDEF/decision", headers=h(P),
                       json={"option": "C", "decision": "REJECT", "planner": "x", "role": "x", "reason": "x" * 501})
    assert r.status_code == 422


def test_run_queue_is_limited(signed_in, monkeypatch):
    busy = {f"PL-00000{i}": {"run_id": f"PL-00000{i}", "status": "RUNNING"} for i in range(server.MAX_QUEUED_RUNS)}
    monkeypatch.setattr(server, "_RUNS", __import__("collections").OrderedDict(busy))
    monkeypatch.setattr(server, "_HYDRATED", True)
    r = signed_in.post("/api/runs", headers=h(P), json={"seed": 42, "scenario_id": "SC-1", "llm": False})
    assert r.status_code == 429


def test_writes_are_rate_limited(signed_in, monkeypatch):
    monkeypatch.setitem(server.RATE_LIMITS, "write", (2, 60.0))
    codes = [signed_in.post("/api/stock", headers=h(V), json={"entries": []}).status_code for _ in range(3)]
    assert codes[-1] == 429


def test_security_headers(signed_in):
    r = signed_in.get("/api/health")
    assert r.headers["X-Frame-Options"] == "DENY" and "frame-ancestors 'none'" in r.headers["Content-Security-Policy"]
    assert r.headers["X-Content-Type-Options"] == "nosniff" and r.headers["Cache-Control"] == "no-store"


def test_interrupted_runs_are_failed_not_stuck(monkeypatch):
    st = {"run_id": "PL-123ABC", "status": "RUNNING", "stage": "Running agents", "created": "2026-12-11T10:00:00+00:00",
          "planner": "P", "role": P, "request": {}, "revision": 1}
    state_store.save_run(st)
    monkeypatch.setattr(server, "_RUNS", __import__("collections").OrderedDict())
    monkeypatch.setattr(server, "_TASKS", [])
    monkeypatch.setattr(server, "_HYDRATED", False)
    server._hydrate_once()
    got = server._RUNS["PL-123ABC"]
    assert got["status"] == "FAILED" and "restarted" in got["error"]["message"]
    assert state_store.load_run("PL-123ABC")["status"] == "FAILED"
    assert state_store.load_run("../etc") is None          # run ids are validated before touching the disk


def test_evicted_runs_load_from_storage(monkeypatch):
    pub = {"options": [], "scenario": {"id": "SC-1"}}
    state_store.save_run({"run_id": "PL-0A0B0C", "status": "AWAITING_APPROVAL", "created": "t", "revision": 2,
                          "public": pub})
    monkeypatch.setattr(server, "_RUNS", __import__("collections").OrderedDict())
    monkeypatch.setattr(server, "_HYDRATED", True)
    st = server._get_run("PL-0A0B0C")
    assert st["status"] == "AWAITING_APPROVAL" and st["result"] == pub and st["revision"] == 2


def test_audit_outbox_retries_in_order(monkeypatch):
    sent, up = [], {"ok": False}
    monkeypatch.setattr(server.supabase_sync, "enabled", lambda: True)
    monkeypatch.setattr(server.supabase_sync, "sync_audit", lambda r: up["ok"] and (sent.append(r["event"]) or True))
    server._log_audit("A1", "x")
    server._log_audit("A2", "x")
    assert sent == [] and len(server._OUTBOX.read_text().splitlines()) == 2
    up["ok"] = True
    server._log_audit("A3", "x")
    assert sent == ["A1", "A2", "A3"] and not server._OUTBOX.exists()


def test_audit_append_is_safe_across_threads():
    threads = [threading.Thread(target=lambda i=i: audit.append(f"E{i}", "x")) for i in range(40)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    v = audit.verify()
    assert v["ok"] and v["events"] == 40


def test_audit_csv_neutralises_formulas():
    out = audit.to_csv([{"ts": "t", "planner": "=HYPERLINK(\"http://x\")", "event": "E", "reason": "+1", "role": "@a"}])
    assert "'=HYPERLINK" in out and ",'+1," in out and "'@a" in out


def test_user_admin_is_for_admins_only(signed_in, monkeypatch):
    calls = []
    monkeypatch.setattr(admin_users, "set_role", lambda uid, role: calls.append((uid, role)) or {"id": uid, "email": "e", "role": role})
    monkeypatch.setattr(admin_users, "invite", lambda e, n, r, url: calls.append((e, r, url)) or {"id": "new", "email": e, "role": r})
    c = signed_in
    assert c.get("/api/admin/users", headers=h(P)).status_code == 403
    assert c.post("/api/admin/users/u0/role", headers=h(H), json={"role": "Super admin"}).status_code == 403
    assert c.post("/api/admin/users/u6/role", headers=h(SAP), json={"role": V}).status_code == 403   # not yourself
    assert c.post("/api/admin/users/u0/role", headers=h(SAP), json={"role": "Boss"}).status_code == 422
    assert c.post("/api/admin/users/u0/role", headers=h(SAP), json={"role": H}).status_code == 200
    r = c.post("/api/admin/users/invite", headers=h(SAP), json={"email": "New@Example.test", "full_name": "N", "role": W})
    assert r.status_code == 200 and calls[-1][0] == "new@example.test" and calls[-1][2].endswith("/reset-password")
    assert c.post("/api/admin/users/invite", headers=h(SAP), json={"email": "bad", "full_name": "N", "role": W}).status_code == 422
    events = [e["event"] for e in audit.read()]
    assert "ROLE_CHANGED" in events and "USER_INVITED" in events


def test_deactivated_accounts_are_refused(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.test")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "k")
    auth.clear_cache()

    class R:
        def __init__(self, ok, data, code=200):
            self.ok, self._d, self.status_code = ok, data, code

        def json(self):
            return self._d

    def fake_get(url, **kw):
        if url.endswith("/auth/v1/user"):
            return R(True, {"id": "u9", "email": "x@example.test"})
        return R(True, [{"full_name": "X", "role": P, "email": "x@example.test", "active": False}])

    monkeypatch.setattr(auth.requests, "get", fake_get)
    with pytest.raises(auth.AuthError) as e:
        auth.identify("Bearer t-deactivated")
    assert e.value.status == 403 and "deactivated" in e.value.message
