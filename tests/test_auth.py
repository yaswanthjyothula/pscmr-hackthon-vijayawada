"""Sign-in gate (api/auth.py + server middleware). Supabase itself is mocked: no network, no accounts."""
import pytest
from fastapi.testclient import TestClient

from api import auth, server

PEOPLE = {
    "tok-viewer": auth.Identity("u1", "v@example.test", "Val Viewer", "Viewer"),
    "tok-planner": auth.Identity("u2", "p@example.test", "Pat Planner", "Supply chain planner"),
}


@pytest.fixture
def signed_in(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.test")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")

    def fake_identify(header):
        if not header or not header.startswith("Bearer "):
            raise auth.AuthError(401, "Sign in required")
        who = PEOPLE.get(header.split(" ", 1)[1])
        if who is None:
            raise auth.AuthError(401, "Session expired; sign in again")
        return who

    events = []
    monkeypatch.setattr(auth, "identify", fake_identify)
    monkeypatch.setattr(server.audit, "append", lambda event, planner, **kw: events.append((event, planner, kw)) or {})
    return TestClient(server.app), events


def test_public_endpoints_need_no_session(signed_in):
    client, _ = signed_in
    assert client.get("/api/health").status_code == 200
    meta = client.get("/api/meta").json()
    assert meta["auth"]["enabled"] is True and meta["auth"]["publishable_key"] == "sb_publishable_test"


def test_api_refuses_calls_without_a_valid_session(signed_in):
    client, _ = signed_in
    assert client.get("/api/runs").status_code == 401
    assert client.get("/api/runs", headers={"Authorization": "Bearer forged"}).status_code == 401


def test_role_comes_from_the_profile_not_the_request_body(signed_in):
    client, events = signed_in
    h = {"Authorization": "Bearer tok-viewer"}
    r = client.post("/api/runs", headers=h, json={"seed": 42, "scenario_id": "SC-1", "llm": False,
                                                  "planner": "Mallory", "role": "Super admin"})
    assert r.status_code == 403 and "Viewer" in r.json()["detail"]
    me = client.get("/api/me", headers=h).json()
    assert me == {"auth": True, "user_id": "u1", "email": "v@example.test", "name": "Val Viewer", "role": "Viewer"}


def test_sign_in_is_audited_under_the_verified_name(signed_in):
    client, events = signed_in
    assert client.post("/api/session", headers={"Authorization": "Bearer tok-planner"}).status_code == 200
    assert events[-1][0] == "SIGNED_IN" and events[-1][1] == "Pat Planner"
    assert events[-1][2]["role"] == "Supply chain planner"


class _Resp:
    def __init__(self, status, body):
        self.status_code, self._body, self.ok = status, body, 200 <= status < 300

    def json(self):
        return self._body


def test_identify_reads_user_then_profile(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.test")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    auth._cache.clear()
    calls = []

    def fake_get(url, headers, timeout, params=None):
        calls.append(url)
        assert headers["Authorization"] == "Bearer good" and headers["apikey"] == "sb_publishable_test"
        if url.endswith("/auth/v1/user"):
            return _Resp(200, {"id": "u9", "email": "h@example.test"})
        return _Resp(200, [{"full_name": "Hari Head", "role": "Supply chain head", "email": "h@example.test"}])

    monkeypatch.setattr(auth.requests, "get", fake_get)
    who = auth.identify("Bearer good")
    assert (who.name, who.role) == ("Hari Head", "Supply chain head")
    auth.identify("Bearer good")
    assert len(calls) == 2, "second call within the TTL is served from cache"


def test_identify_rejects_unknown_token_and_missing_profile(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.test")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
    auth._cache.clear()
    monkeypatch.setattr(auth.requests, "get", lambda url, headers, timeout, params=None: _Resp(401, {}))
    with pytest.raises(auth.AuthError) as e:
        auth.identify("Bearer stale")
    assert e.value.status == 401

    def no_profile(url, headers, timeout, params=None):
        return _Resp(200, {"id": "u0"}) if url.endswith("/user") else _Resp(200, [])
    monkeypatch.setattr(auth.requests, "get", no_profile)
    with pytest.raises(auth.AuthError) as e:
        auth.identify("Bearer orphan")
    assert e.value.status == 403
