"""Tests for Gemini support in src/agents/llm_client.py (HTTP mocked, no network)."""
from src.agents.base import SELECTION_SCHEMA
from src.agents.llm_client import LLMClient, _strip_additional_properties
from src.config import load_config
from src.coordinator.explainer import SCHEMA as EXPLAINER_SCHEMA


class _Resp:
    def __init__(self, status, body):
        self.status_code = status
        self._body = body
        self.ok = 200 <= status < 300

    def json(self):
        return self._body


def test_gemini_detected_from_env(monkeypatch, tmp_path):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaTestKey123")
    cfg = load_config()
    cfg["llm"]["cache_dir"] = str(tmp_path / "cache")
    llm = LLMClient(cfg)
    assert llm.enabled is True
    assert llm.provider == "gemini"
    assert llm.model == "gemini-2.5-flash"


def test_gemini_detected_from_llm_api_key_prefix(monkeypatch, tmp_path):
    monkeypatch.setenv("LLM_API_KEY", "AIzaTestKey456")
    cfg = load_config()
    cfg["llm"]["cache_dir"] = str(tmp_path / "cache")
    llm = LLMClient(cfg)
    assert llm.enabled is True
    assert llm.provider == "gemini"


def test_strip_additional_properties_handles_agent_and_explainer_schemas():
    for schema in (SELECTION_SCHEMA, EXPLAINER_SCHEMA):
        cleaned = _strip_additional_properties(schema)
        assert "additionalProperties" not in str(cleaned)


def test_gemini_complete_json_and_cache(monkeypatch, tmp_path):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaTestKey789")
    cfg = load_config()
    cfg["llm"]["cache_dir"] = str(tmp_path / "cache")
    llm = LLMClient(cfg)

    calls = []

    def fake_post(url, headers=None, json=None, timeout=None):
        calls.append((url, headers, json))
        return _Resp(200, {
            "candidates": [{
                "finishReason": "STOP",
                "content": {"parts": [{"text": '{"explanation": "Option C protects 4,998 units."}'}]},
            }],
            "usageMetadata": {"promptTokenCount": 120, "candidatesTokenCount": 25},
        })

    monkeypatch.setattr("src.agents.llm_client.requests.post", fake_post)
    out1 = llm.complete_json("sys", "usr", EXPLAINER_SCHEMA)
    out2 = llm.complete_json("sys", "usr", EXPLAINER_SCHEMA)
    assert out1 == {"explanation": "Option C protects 4,998 units."}
    assert out2 == out1
    assert len(calls) == 1
    assert "AIzaTestKey789" not in calls[0][0]
    assert calls[0][1]["x-goog-api-key"] == "AIzaTestKey789"
    assert llm.stats()["calls"] == 1
    assert llm.stats()["cache_hits"] == 1
    assert llm.stats()["tokens"] == {"input": 120, "output": 25}


def test_gemini_error_returns_none_without_raising(monkeypatch, tmp_path):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaTestKeyErr")
    cfg = load_config()
    cfg["llm"]["cache_dir"] = str(tmp_path / "cache")
    llm = LLMClient(cfg)

    monkeypatch.setattr("src.agents.llm_client.requests.post", lambda *a, **kw: _Resp(403, {}))
    assert llm.complete_json("sys", "usr", EXPLAINER_SCHEMA) is None
    assert llm.stats()["errors"] == ["HTTP_403"]
