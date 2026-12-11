"""Optional Supabase persistence & Realtime sync backend for OpenChAIn.

Enabled when SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) are set.
Writes runs, execution tasks, and audit events to Supabase Postgres via the REST API so:
  1. Server restarts keep runs and tasks instead of losing in-memory state.
  2. Connected browsers receive live changes through Supabase Realtime subscriptions.

If the sync tables (supabase/migrations/20261211164304_realtime_sync.sql) have not been
created yet or Supabase is temporarily unreachable, calls degrade gracefully without breaking
in-memory or local JSONL operation.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from typing import Optional

import requests

from api import auth  # noqa: F401  (ensures .env is loaded once)

log = logging.getLogger("openchain.supabase_sync")

_TIMEOUT = 6.0
_PROBE_INTERVAL_S = 30.0
_PROGRESS_MIN_INTERVAL_S = 0.45

_lock = threading.Lock()
_session: Optional[requests.Session] = None
_tables_ready: Optional[bool] = None
_last_probe = 0.0
_last_progress_sent: dict[str, tuple[float, float]] = {}


def settings() -> dict:
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    secret = os.environ.get("SUPABASE_SECRET_KEY") or os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    return {"enabled": bool(url and secret), "url": url, "secret_key": secret}


def enabled() -> bool:
    return settings()["enabled"]


def _http() -> requests.Session:
    global _session
    if _session is None:
        _session = requests.Session()
    return _session


def _headers(secret_key: str, prefer: Optional[str] = None) -> dict[str, str]:
    h = {"apikey": secret_key, "Content-Type": "application/json"}
    if not secret_key.startswith("sb_secret_"):
        h["Authorization"] = f"Bearer {secret_key}"
    if prefer:
        h["Prefer"] = prefer
    return h


def _table_missing(resp: requests.Response) -> bool:
    if resp.status_code == 404:
        return True
    try:
        body = resp.json()
        code = str(body.get("code") or "")
        msg = str(body.get("message") or "")
        return code == "PGRST205" or "Could not find the table" in msg
    except ValueError:
        return False


def tables_ready(force: bool = False) -> bool:
    """Return True if public.runs, public.tasks, and public.audit_events exist in Supabase."""
    global _tables_ready, _last_probe
    s = settings()
    if not s["enabled"]:
        return False
    now = time.monotonic()
    with _lock:
        if not force and _tables_ready is True:
            return True
        if not force and _tables_ready is False and (now - _last_probe) < _PROBE_INTERVAL_S:
            return False
    ready = True
    headers = _headers(s["secret_key"])
    for table, col in (("runs", "run_id"), ("tasks", "task_id"), ("audit_events", "id")):
        try:
            r = _http().get(f"{s['url']}/rest/v1/{table}", headers=headers,
                            params={"select": col, "limit": "1"}, timeout=_TIMEOUT)
            if not r.ok:
                ready = False
                break
        except requests.RequestException:
            ready = False
            break
    with _lock:
        _tables_ready = ready
        _last_probe = now
    return ready


def status() -> dict:
    """Safe status summary for /api/meta (never contains secrets)."""
    s = settings()
    if not s["enabled"]:
        return {"enabled": False, "tables_ready": False}
    return {"enabled": True, "tables_ready": tables_ready()}


def _mark_missing() -> None:
    global _tables_ready, _last_probe
    with _lock:
        _tables_ready = False
        _last_probe = time.monotonic()


def _option_summaries(options: Optional[list[dict]]) -> Optional[list[dict]]:
    if not options:
        return None
    return [
        {
            "option": o["option"],
            "label": o["label"],
            "extra_cost_inr": o["extra_cost_inr"],
            "fill_rate": o["kpis"]["fill_rate"],
            "confidence": o["confidence"],
            "needs_head_approval": o["needs_head_approval"],
        }
        for o in options
    ]


def _run_row(state: dict, public_view: Optional[dict] = None) -> dict:
    req = state.get("request") or {}
    pub = public_view or state.get("public")
    res = state.get("result")
    scenario = (pub or {}).get("scenario") or (res or {}).get("scenario")
    options = (pub or {}).get("options") or (res or {}).get("options")
    return {
        "run_id": state["run_id"],
        "status": state["status"],
        "stage": state.get("stage", "Queued"),
        "progress": float(state.get("progress", 0.0)),
        "seed": int(req.get("seed") or (pub or {}).get("seed") or (res or {}).get("seed") or 42),
        "scenario_id": (scenario or {}).get("id") or req.get("scenario_id") or "SC-1",
        "scenario": scenario,
        "planner": state.get("planner", ""),
        "role": state.get("role", ""),
        "revision": int(state.get("revision", 1)),
        "decision": state.get("decision"),
        "options": _option_summaries(options),
        "recommended": (pub or {}).get("recommended"),
        "request": req or None,
        "result": pub,
        "error": state.get("error"),
        "created_at": state.get("created"),
        "finished_at": state.get("finished"),
    }


def sync_run(state: dict, public_view: Optional[dict] = None) -> bool:
    if not tables_ready():
        return False
    s = settings()
    row = _run_row(state, public_view)
    try:
        r = _http().post(
            f"{s['url']}/rest/v1/runs",
            headers=_headers(s["secret_key"], "resolution=merge-duplicates,return=minimal"),
            params={"on_conflict": "run_id"},
            json=row,
            timeout=_TIMEOUT,
        )
        if _table_missing(r):
            _mark_missing()
            return False
        if not r.ok:
            log.warning("Supabase sync_run failed (%s): %s", r.status_code, r.text[:200])
            return False
        return True
    except requests.RequestException as exc:
        log.warning("Supabase sync_run unreachable: %s", exc)
        return False


def sync_run_progress(run_id: str, stage: str, progress: float) -> bool:
    if not tables_ready():
        return False
    now = time.monotonic()
    with _lock:
        prev_t, prev_p = _last_progress_sent.get(run_id, (0.0, -1.0))
        if progress < 1.0 and (now - prev_t) < _PROGRESS_MIN_INTERVAL_S and abs(progress - prev_p) < 0.1:
            return False
        _last_progress_sent[run_id] = (now, progress)
    s = settings()
    try:
        r = _http().patch(
            f"{s['url']}/rest/v1/runs",
            headers=_headers(s["secret_key"], "return=minimal"),
            params={"run_id": f"eq.{run_id}"},
            json={"stage": stage, "progress": progress},
            timeout=_TIMEOUT,
        )
        if _table_missing(r):
            _mark_missing()
            return False
        return r.ok
    except requests.RequestException:
        return False


def _task_row(t: dict) -> dict:
    return {
        "task_id": t["task_id"],
        "run_id": t["run_id"],
        "option": t["option"],
        "team": t["team"],
        "what": t["what"],
        "start_day": int(t["start_day"]),
        "end_day": int(t["end_day"]),
        "qty": float(t.get("qty", 0)),
        "cost": float(t.get("cost", 0)),
        "status": t["status"],
        "created_by": t["created_by"],
        "updated_by": t.get("updated_by"),
        "note": t.get("note"),
        "created_at": t["created"],
        "updated_at": t.get("updated") or t["created"],
    }


def sync_tasks(tasks: list[dict]) -> bool:
    if not tasks or not tables_ready():
        return False
    s = settings()
    rows = [_task_row(t) for t in tasks]
    try:
        r = _http().post(
            f"{s['url']}/rest/v1/tasks",
            headers=_headers(s["secret_key"], "resolution=merge-duplicates,return=minimal"),
            params={"on_conflict": "task_id"},
            json=rows,
            timeout=_TIMEOUT,
        )
        if _table_missing(r):
            _mark_missing()
            return False
        if not r.ok:
            log.warning("Supabase sync_tasks failed (%s): %s", r.status_code, r.text[:200])
            return False
        return True
    except requests.RequestException as exc:
        log.warning("Supabase sync_tasks unreachable: %s", exc)
        return False


def sync_task(task: dict) -> bool:
    return sync_tasks([task])


def sync_audit(rec: dict) -> bool:
    if not rec or not tables_ready():
        return False
    s = settings()
    row = {
        "ts": rec["ts"],
        "planner": rec["planner"],
        "role": rec.get("role", ""),
        "event": rec["event"],
        "run_id": rec.get("run_id"),
        "scenario": rec.get("scenario"),
        "seed": rec.get("seed"),
        "option_id": rec.get("option_id"),
        "decision": rec.get("decision"),
        "reason": rec.get("reason"),
        "kpis": rec.get("kpis") or {},
        "config_hash": rec.get("config_hash"),
        "data_hash": rec.get("data_hash"),
        "detail": rec.get("detail") or {},
        "prev_hash": rec.get("prev_hash", ""),
    }
    try:
        r = _http().post(
            f"{s['url']}/rest/v1/audit_events",
            headers=_headers(s["secret_key"], "return=minimal"),
            json=row,
            timeout=_TIMEOUT,
        )
        if _table_missing(r):
            _mark_missing()
            return False
        if not r.ok:
            log.warning("Supabase sync_audit failed (%s): %s", r.status_code, r.text[:200])
            return False
        return True
    except requests.RequestException as exc:
        log.warning("Supabase sync_audit unreachable: %s", exc)
        return False


def load_runs(limit: int = 12, run_id: Optional[str] = None) -> list[dict]:
    if not tables_ready():
        return []
    s = settings()
    params = {"select": "*", "order": "created_at.desc", "limit": str(limit)}
    if run_id:
        params["run_id"] = f"eq.{run_id}"
    try:
        r = _http().get(
            f"{s['url']}/rest/v1/runs",
            headers=_headers(s["secret_key"]),
            params=params,
            timeout=_TIMEOUT,
        )
        if not r.ok:
            return []
        out = []
        for row in reversed(r.json()):
            pub = row.get("result")
            st = {
                "run_id": row["run_id"],
                "status": row["status"],
                "stage": row.get("stage") or "Done",
                "progress": float(row.get("progress") or 0.0),
                "created": row.get("created_at"),
                "finished": row.get("finished_at"),
                "planner": row.get("planner"),
                "role": row.get("role"),
                "request": row.get("request"),
                "revision": int(row.get("revision") or 1),
                "decision": row.get("decision"),
                "error": row.get("error"),
            }
            if pub:
                st["public"] = pub
                st["public_rev"] = st["revision"]
                st["result"] = pub
            elif row.get("options") or row.get("scenario"):
                st["summary_scenario"] = row.get("scenario")
                st["summary_options"] = row.get("options")
            out.append(st)
        return out
    except requests.RequestException:
        return []


def load_tasks() -> list[dict]:
    if not tables_ready():
        return []
    s = settings()
    try:
        r = _http().get(
            f"{s['url']}/rest/v1/tasks",
            headers=_headers(s["secret_key"]),
            params={"select": "*", "order": "created_at.asc"},
            timeout=_TIMEOUT,
        )
        if not r.ok:
            return []
        return [
            {
                "task_id": row["task_id"],
                "run_id": row["run_id"],
                "option": row["option"],
                "team": row["team"],
                "what": row["what"],
                "start_day": row["start_day"],
                "end_day": row["end_day"],
                "qty": row["qty"],
                "cost": row["cost"],
                "status": row["status"],
                "created": row["created_at"],
                "created_by": row["created_by"],
                **({"updated": row["updated_at"]} if row.get("updated_at") else {}),
                **({"updated_by": row["updated_by"]} if row.get("updated_by") else {}),
                **({"note": row["note"]} if row.get("note") else {}),
            }
            for row in r.json()
        ]
    except requests.RequestException:
        return []


def load_audit(run_id: Optional[str] = None, limit: int = 500) -> list[dict]:
    if not tables_ready():
        return []
    s = settings()
    params = {"select": "*", "order": "id.desc", "limit": str(limit)}
    if run_id:
        params["run_id"] = f"eq.{run_id}"
    try:
        r = _http().get(
            f"{s['url']}/rest/v1/audit_events",
            headers=_headers(s["secret_key"]),
            params=params,
            timeout=_TIMEOUT,
        )
        if not r.ok:
            return []
        return [
            {
                "ts": row["ts"],
                "planner": row["planner"],
                "role": row.get("role", ""),
                "event": row["event"],
                "run_id": row.get("run_id"),
                "scenario": row.get("scenario"),
                "seed": row.get("seed"),
                "option_id": row.get("option_id"),
                "decision": row.get("decision"),
                "reason": row.get("reason"),
                "kpis": row.get("kpis") or {},
                "config_hash": row.get("config_hash"),
                "data_hash": row.get("data_hash"),
                "detail": row.get("detail") or {},
                "prev_hash": row.get("prev_hash", ""),
            }
            for row in r.json()
        ]
    except requests.RequestException:
        return []


# ----------------------------------------------------------------------------- stock counts
_STOCK_COLS = ("count_id", "batch_id", "node_id", "sku", "counted", "blocked", "on_hand", "previous", "counted_at",
               "counted_by", "counted_by_id", "role", "source", "note", "flags")


def sync_stock_counts(rows: list[dict]) -> bool:
    """Mirror new stock-count rows to public.stock_counts (append-only; existing ids are ignored)."""
    s = settings()
    if not rows or not s["enabled"]:
        return False
    body = [{k: r.get(k) for k in _STOCK_COLS} for r in rows]
    try:
        r = _http().post(f"{s['url']}/rest/v1/stock_counts",
                         headers=_headers(s["secret_key"], "resolution=ignore-duplicates,return=minimal"),
                         params={"on_conflict": "count_id"}, json=body, timeout=_TIMEOUT)
        if not r.ok:
            log.warning("Supabase sync_stock_counts failed (%s): %s", r.status_code, r.text[:200])
            return False
        return True
    except requests.RequestException as exc:
        log.warning("Supabase sync_stock_counts unreachable: %s", exc)
        return False


def load_stock_counts(limit: int = 5000) -> list[dict]:
    """All stock counts in time order, used to restore the local store after a fresh checkout."""
    s = settings()
    if not s["enabled"]:
        return []
    try:
        r = _http().get(f"{s['url']}/rest/v1/stock_counts", headers=_headers(s["secret_key"]),
                        params={"select": ",".join(_STOCK_COLS), "order": "id.asc", "limit": str(limit)},
                        timeout=_TIMEOUT)
        if not r.ok:
            return []
        out = []
        for row in r.json():
            row = {k: row.get(k) for k in _STOCK_COLS}
            row["flags"] = list(row.get("flags") or [])
            # PostgREST returns "+00:00" timestamps; keep the ISO form the local store uses
            row["counted_at"] = str(row["counted_at"]).replace("Z", "+00:00")
            out.append(row)
        return out
    except requests.RequestException:
        return []


# ----------------------------------------------------------------------------- saved what-if scenarios
_SCENARIO_COLS = ("scenario_key", "name", "seed", "params", "expedite_budget_inr", "fill_rate",
                  "extra_cost_inr", "run_id", "created_by", "created_by_id", "role", "created_at")


def sync_saved_scenario(row: dict) -> bool:
    s = settings()
    if not row or not s["enabled"]:
        return False
    body = {k: row.get(k) for k in _SCENARIO_COLS}
    try:
        r = _http().post(f"{s['url']}/rest/v1/saved_scenarios",
                         headers=_headers(s["secret_key"], "resolution=merge-duplicates,return=minimal"),
                         params={"on_conflict": "scenario_key"}, json=body, timeout=_TIMEOUT)
        if _table_missing(r):
            return False
        if not r.ok:
            log.warning("Supabase sync_saved_scenario failed (%s): %s", r.status_code, r.text[:200])
            return False
        return True
    except requests.RequestException as exc:
        log.warning("Supabase sync_saved_scenario unreachable: %s", exc)
        return False


def delete_saved_scenario(scenario_key: str) -> bool:
    s = settings()
    if not scenario_key or not s["enabled"]:
        return False
    try:
        r = _http().delete(f"{s['url']}/rest/v1/saved_scenarios",
                           headers=_headers(s["secret_key"], "return=minimal"),
                           params={"scenario_key": f"eq.{scenario_key}"}, timeout=_TIMEOUT)
        return r.ok
    except requests.RequestException:
        return False


def load_saved_scenarios(limit: int = 50) -> list[dict]:
    s = settings()
    if not s["enabled"]:
        return []
    try:
        r = _http().get(f"{s['url']}/rest/v1/saved_scenarios", headers=_headers(s["secret_key"]),
                        params={"select": ",".join(_SCENARIO_COLS), "order": "created_at.desc", "limit": str(limit)},
                        timeout=_TIMEOUT)
        if not r.ok:
            return []
        return [{k: row.get(k) for k in _SCENARIO_COLS} for row in r.json()]
    except requests.RequestException:
        return []
