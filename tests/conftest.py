"""Tests run in demo mode (no Supabase sign-in or sync) unless a test turns it on itself.
Set before api.auth is imported, so a developer's .env cannot switch the suite to real sign-in."""
import os

os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_PUBLISHABLE_KEY"] = ""
os.environ["SUPABASE_SECRET_KEY"] = ""
os.environ["SUPABASE_SERVICE_ROLE_KEY"] = ""
os.environ["GEMINI_API_KEY"] = ""
os.environ["GOOGLE_API_KEY"] = ""
os.environ["LLM_API_KEY"] = ""
os.environ["ANTHROPIC_API_KEY"] = ""


import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def _isolated_state(tmp_path, monkeypatch):
    """Every test writes runs, tasks, stock counts and audit events into its own temporary folder,
    never into the real runs/ and logs/ of this checkout."""
    from api import server, state_store, stock
    from src import pipeline
    from src.governance import audit
    monkeypatch.setattr(audit, "LOG_PATH", tmp_path / "logs" / "audit_log.jsonl")
    monkeypatch.setattr(state_store, "RUNS_DIR", tmp_path / "runs")
    monkeypatch.setattr(state_store, "TASKS_PATH", tmp_path / "logs" / "tasks.json")
    monkeypatch.setattr(stock, "STORE_PATH", tmp_path / "logs" / "stock_counts.jsonl")
    monkeypatch.setattr(pipeline, "RUNS_DIR", tmp_path / "runs")
    monkeypatch.setattr(server, "_OUTBOX", tmp_path / "logs" / "audit_outbox.jsonl")
    stock._LOADED_FROM = None
    yield
    stock._LOADED_FROM = None
