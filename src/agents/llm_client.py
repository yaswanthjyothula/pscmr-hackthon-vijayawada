"""LLM client: Claude via the Anthropic SDK, with a response cache and a template fallback.

The LLM only selects among tool-computed options and writes rationale. It never computes numbers:
callers validate every returned number against tool output (FM-01) and fall back to rule-based
output when the call fails, times out, returns invalid JSON (FM-02, FM-03) or no key is set.
The API key is read from the environment and never logged (NFR-11).
"""
from __future__ import annotations

import hashlib
import json
import os
import threading
import time
from pathlib import Path

from src.config import ROOT


class LLMClient:
    def __init__(self, cfg: dict, enabled: bool = True):
        self.cfg = cfg["llm"]
        key = os.environ.get(self.cfg["api_key_env"]) or os.environ.get("ANTHROPIC_API_KEY")
        self.enabled = bool(enabled and key)
        self._key = key
        self._client = None
        self.cache_dir = ROOT / self.cfg["cache_dir"]
        self.calls = 0
        self.cache_hits = 0
        self.errors: list[str] = []
        self.tokens = {"input": 0, "output": 0}
        self._lock = threading.Lock()

    @property
    def mode(self) -> str:
        return "llm" if self.enabled else "template"

    def _get_client(self):
        if self._client is None:
            import anthropic  # imported lazily so template mode needs no SDK
            self._client = anthropic.Anthropic(api_key=self._key, timeout=float(self.cfg["timeout_s"]), max_retries=1)
        return self._client

    def _cache_path(self, payload: dict) -> Path:
        h = hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()
        return self.cache_dir / f"{h}.json"

    def complete_json(self, system: str, user: str, schema: dict) -> dict | None:
        """Return the model's JSON object, or None on any failure (callers then use templates)."""
        if not self.enabled:
            return None
        payload = {"model": self.cfg["model"], "effort": self.cfg["effort"], "system": system, "user": user, "schema": schema}
        path = self._cache_path(payload)
        if path.exists():
            try:
                with self._lock:
                    self.cache_hits += 1
                return json.loads(path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                pass
        try:
            client = self._get_client()
            kwargs = dict(
                model=self.cfg["model"],
                max_tokens=int(self.cfg["max_tokens"]),
                system=system,
                messages=[{"role": "user", "content": user}],
                output_config={"effort": self.cfg["effort"], "format": {"type": "json_schema", "schema": schema}},
            )
            t0 = time.perf_counter()
            if self.cfg.get("refusal_fallback"):
                resp = client.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs)
            else:
                resp = client.messages.create(**kwargs)
            with self._lock:
                self.calls += 1
                self.tokens["input"] += getattr(resp.usage, "input_tokens", 0) or 0
                self.tokens["output"] += getattr(resp.usage, "output_tokens", 0) or 0
            if resp.stop_reason in ("refusal", "max_tokens"):
                self._error(f"stop_reason={resp.stop_reason}")
                return None
            text = "".join(getattr(b, "text", "") for b in resp.content if getattr(b, "type", "") == "text")
            data = json.loads(text)
            if not isinstance(data, dict):
                self._error("response was not a JSON object")
                return None
            self.cache_dir.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(data, sort_keys=True), encoding="utf-8")
            _ = time.perf_counter() - t0
            return data
        except Exception as exc:  # noqa: BLE001 - any API, network or parse error means template mode
            self._error(type(exc).__name__)
            return None

    def _error(self, msg: str) -> None:
        with self._lock:
            self.errors.append(msg)

    def stats(self) -> dict:
        return {"mode": self.mode, "model": self.cfg["model"] if self.enabled else None, "calls": self.calls,
                "cache_hits": self.cache_hits, "errors": list(self.errors), "tokens": dict(self.tokens)}
