"""LLM client: supports Google Gemini and Anthropic Claude, with a response cache and template fallback.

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

import requests

from src.config import ROOT

_GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def _strip_additional_properties(node):
    """Gemini responseSchema uses an OpenAPI 3.0 subset that rejects additionalProperties."""
    if isinstance(node, dict):
        return {
            k: _strip_additional_properties(v)
            for k, v in node.items()
            if k != "additionalProperties"
        }
    if isinstance(node, list):
        return [_strip_additional_properties(v) for v in node]
    return node


def _resolve_provider_and_key(cfg: dict) -> tuple[str | None, str | None, str]:
    gemini_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    env_key = os.environ.get(cfg["api_key_env"])
    anthropic_key = os.environ.get("ANTHROPIC_API_KEY")
    configured_model = str(cfg.get("model") or "")
    gemini_model = str(cfg.get("gemini_model") or "gemini-2.5-flash")

    if env_key and env_key.startswith("AIza"):
        model = configured_model if configured_model.startswith("gemini-") else gemini_model
        return "gemini", env_key, model
    if gemini_key:
        model = configured_model if configured_model.startswith("gemini-") else gemini_model
        return "gemini", gemini_key, model
    key = env_key or anthropic_key
    if key:
        if configured_model.startswith("gemini-"):
            return "gemini", key, configured_model
        return "anthropic", key, configured_model
    return None, None, configured_model


class LLMClient:
    def __init__(self, cfg: dict, enabled: bool = True):
        self.cfg = cfg["llm"]
        provider, key, model = _resolve_provider_and_key(self.cfg)
        self.provider = provider
        self.model = model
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

    def _get_anthropic_client(self):
        if self._client is None:
            import anthropic  # imported lazily so template / Gemini mode needs no Anthropic SDK
            self._client = anthropic.Anthropic(api_key=self._key, timeout=float(self.cfg["timeout_s"]), max_retries=1)
        return self._client

    def _cache_path(self, payload: dict) -> Path:
        h = hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()
        return self.cache_dir / f"{h}.json"

    def _complete_gemini(self, system: str, user: str, schema: dict) -> str | None:
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {
                "temperature": 0.2,
                "maxOutputTokens": int(self.cfg["max_tokens"]),
                "responseMimeType": "application/json",
                "responseSchema": _strip_additional_properties(schema),
            },
        }
        resp = requests.post(
            _GEMINI_URL.format(model=self.model),
            headers={"x-goog-api-key": self._key or "", "Content-Type": "application/json"},
            json=body,
            timeout=float(self.cfg["timeout_s"]),
        )
        if not resp.ok:
            self._error(f"HTTP_{resp.status_code}")
            return None
        raw = resp.json()
        usage = raw.get("usageMetadata") or {}
        with self._lock:
            self.calls += 1
            self.tokens["input"] += int(usage.get("promptTokenCount") or 0)
            self.tokens["output"] += int(usage.get("candidatesTokenCount") or 0)
        candidates = raw.get("candidates") or []
        if not candidates:
            self._error("no_candidates")
            return None
        cand = candidates[0]
        finish = cand.get("finishReason")
        if finish and finish not in ("STOP", "FINISH_REASON_UNSPECIFIED"):
            self._error(f"finishReason={finish}")
            return None
        parts = (cand.get("content") or {}).get("parts") or []
        return "".join(p.get("text", "") for p in parts if isinstance(p, dict) and not p.get("thought"))

    def _complete_anthropic(self, system: str, user: str, schema: dict) -> str | None:
        client = self._get_anthropic_client()
        kwargs = dict(
            model=self.model,
            max_tokens=int(self.cfg["max_tokens"]),
            system=system,
            messages=[{"role": "user", "content": user}],
            output_config={"effort": self.cfg["effort"], "format": {"type": "json_schema", "schema": schema}},
        )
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
        return "".join(getattr(b, "text", "") for b in resp.content if getattr(b, "type", "") == "text")

    def complete_json(self, system: str, user: str, schema: dict) -> dict | None:
        """Return the model's JSON object, or None on any failure (callers then use templates)."""
        if not self.enabled:
            return None
        payload = {"provider": self.provider, "model": self.model, "effort": self.cfg["effort"],
                   "system": system, "user": user, "schema": schema}
        path = self._cache_path(payload)
        if path.exists():
            try:
                with self._lock:
                    self.cache_hits += 1
                return json.loads(path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                pass
        try:
            t0 = time.perf_counter()
            if self.provider == "gemini":
                text = self._complete_gemini(system, user, schema)
            else:
                text = self._complete_anthropic(system, user, schema)
            if not text:
                return None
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
        return {"mode": self.mode, "provider": self.provider if self.enabled else None,
                "model": self.model if self.enabled else None, "calls": self.calls,
                "cache_hits": self.cache_hits, "errors": list(self.errors), "tokens": dict(self.tokens)}
