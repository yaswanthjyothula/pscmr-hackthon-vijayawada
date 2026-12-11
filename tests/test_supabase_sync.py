"""Tests for api/supabase_sync.py and server sync hooks (HTTP mocked, no network)."""
from fastapi.testclient import TestClient

from api import server, supabase_sync


class _Resp:
    def __init__(self, status, body=None):
        self.status_code = status
        self._body = body
        self.ok = 200 <= status < 300
        self.text = "" if body is None else str(body)

    def json(self):
        if self._body is None:
            raise ValueError("empty")
        return self._body


def test_meta_never_exposes_secret_key(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.test")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_super_secret")
    monkeypatch.setattr(supabase_sync, "tables_ready", lambda force=False: True)
    client = TestClient(server.app)
    res = client.get("/api/meta")
    assert res.status_code == 200
    body = res.json()
    assert body["sync"] == {"enabled": True, "tables_ready": True}
    assert "sb_secret_super_secret" not in res.text


def test_tables_ready_handles_missing_migration(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.test")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_test")
    supabase_sync._tables_ready = None
    supabase_sync._last_probe = 0.0

    class _Session:
        def get(self, url, headers=None, params=None, timeout=None):
            return _Resp(404, {"code": "PGRST205", "message": "Could not find the table"})

    monkeypatch.setattr(supabase_sync, "_http", lambda: _Session())
    assert supabase_sync.tables_ready(force=True) is False


def test_sync_roundtrip_and_hydration(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.test")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_test")
    supabase_sync._tables_ready = True
    supabase_sync._last_progress_sent.clear()

    posts = []
    patches = []

    class _Session:
        def post(self, url, headers=None, params=None, json=None, timeout=None):
            posts.append((url, headers, params, json))
            return _Resp(201)

        def patch(self, url, headers=None, params=None, json=None, timeout=None):
            patches.append((url, headers, params, json))
            return _Resp(204)

        def get(self, url, headers=None, params=None, timeout=None):
            if url.endswith("/runs"):
                return _Resp(200, [{
                    "run_id": "PL-ABC123",
                    "status": "APPROVED",
                    "stage": "Done",
                    "progress": 1.0,
                    "seed": 42,
                    "scenario_id": "SC-1",
                    "scenario": {"id": "SC-1", "name": "Test"},
                    "planner": "Ananya Rao",
                    "role": "Supply chain planner",
                    "revision": 1,
                    "decision": {"option": "C", "status": "APPROVED"},
                    "options": [{"option": "C", "label": "Balanced", "extra_cost_inr": 1000,
                                 "fill_rate": 0.9, "confidence": 0.9, "needs_head_approval": False}],
                    "request": {"seed": 42, "scenario_id": "SC-1"},
                    "result": {"run_id": "PL-ABC123", "status": "APPROVED", "scenario": {"id": "SC-1"}, "options": []},
                    "created_at": "2026-12-11T10:00:00+00:00",
                    "finished_at": "2026-12-11T10:00:03+00:00",
                }])
            if url.endswith("/tasks"):
                return _Resp(200, [{
                    "task_id": "PL-ABC123-T01",
                    "run_id": "PL-ABC123",
                    "option": "C",
                    "team": "Procurement",
                    "what": "Order coils",
                    "start_day": 10,
                    "end_day": 14,
                    "qty": 500,
                    "cost": 25000,
                    "status": "OPEN",
                    "created_at": "2026-12-11T10:01:00+00:00",
                    "created_by": "Ananya Rao",
                }])
            return _Resp(200, [])

    monkeypatch.setattr(supabase_sync, "_http", lambda: _Session())

    state = {
        "run_id": "PL-ABC123",
        "status": "RUNNING",
        "stage": "Queued",
        "progress": 0.0,
        "created": "2026-12-11T10:00:00+00:00",
        "planner": "Ananya Rao",
        "role": "Supply chain planner",
        "request": {"seed": 42, "scenario_id": "SC-1"},
        "revision": 1,
    }
    assert supabase_sync.sync_run(state) is True
    assert supabase_sync.sync_run_progress("PL-ABC123", "Running agents", 0.5) is True
    assert supabase_sync.sync_task({
        "task_id": "PL-ABC123-T01", "run_id": "PL-ABC123", "option": "C",
        "team": "Procurement", "what": "Order coils", "start_day": 10, "end_day": 14,
        "qty": 500, "cost": 25000, "status": "OPEN", "created": "2026-12-11T10:01:00+00:00",
        "created_by": "Ananya Rao",
    }) is True
    assert supabase_sync.sync_audit({
        "ts": "2026-12-11T10:00:00+00:00", "planner": "Ananya Rao", "role": "Supply chain planner",
        "event": "RUN_STARTED", "run_id": "PL-ABC123", "prev_hash": "0" * 64,
    }) is True

    assert len(posts) == 3
    assert len(patches) == 1
    assert posts[0][1]["apikey"] == "sb_secret_test"
    assert "Authorization" not in posts[0][1]

    runs = supabase_sync.load_runs()
    tasks = supabase_sync.load_tasks()
    assert len(runs) == 1 and runs[0]["run_id"] == "PL-ABC123"
    assert len(tasks) == 1 and tasks[0]["task_id"] == "PL-ABC123-T01"



def test_saved_whatif_scenarios_api_and_sync(monkeypatch, tmp_path):
    monkeypatch.setattr(server, "_WHATIF_PATH", tmp_path / "whatif.json")
    monkeypatch.setattr(server.audit, "append", lambda *a, **kw: {})
    synced = []
    deleted = []
    monkeypatch.setattr(supabase_sync, "sync_saved_scenario", lambda row: synced.append(row) or True)
    monkeypatch.setattr(supabase_sync, "delete_saved_scenario", lambda key: deleted.append(key) or True)

    client = TestClient(server.app)
    res = client.post("/api/what-if/scenarios", json={
        "name": "WI-01 · S1 7d",
        "seed": 42,
        "params": {"supplier": "S1", "start_day": 10, "duration": 7, "capacity_factor": 0.0,
                   "demand_shock_pct": 10, "s2_capacity_factor": 1.0},
        "expedite_budget_inr": 500000,
        "fill_rate": 0.85,
        "extra_cost_inr": 250000,
        "planner": "Ananya Rao",
        "role": "Supply chain planner",
    })
    assert res.status_code == 200
    saved = res.json()
    assert saved["scenario_key"].startswith("WI-")
    assert len(synced) == 1

    listed = client.get("/api/what-if/scenarios")
    assert listed.status_code == 200
    assert [r["scenario_key"] for r in listed.json()] == [saved["scenario_key"]]

    viewer = client.post("/api/what-if/scenarios", json={
        "name": "Bad", "seed": 42,
        "params": {"supplier": "S1", "start_day": 10, "duration": 7, "capacity_factor": 0.0,
                   "demand_shock_pct": 0, "s2_capacity_factor": 1.0},
        "planner": "V", "role": "Viewer",
    })
    assert viewer.status_code == 403

    rm = client.delete(f"/api/what-if/scenarios/{saved['scenario_key']}")
    assert rm.status_code == 200
    assert deleted == [saved["scenario_key"]]
    assert client.get("/api/what-if/scenarios").json() == []
