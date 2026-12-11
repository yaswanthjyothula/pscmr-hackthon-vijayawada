"""OpenChAIn HTTP API (FastAPI). Serves the React frontend and exposes the engine.

Run:  uvicorn api.server:app --port 8000
The API only recommends: nothing is written to any external system. Approvals create internal task
records and audit events. The LLM key comes from the LLM_API_KEY environment variable and is never
returned or logged.
Sign-in: when SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are set, every request needs a Supabase session and
the role comes from the database (api/auth.py); otherwise the demo role picker is used.
"""
from __future__ import annotations

import csv
import json
import logging
import os
import threading
import time
import traceback
import uuid
from collections import OrderedDict
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from api import admin_users, auth, state_store, stock, supabase_sync
from src import pipeline
from src.agents.llm_client import LLMClient
from src.config import ROOT, config_hash, load_config
from src.data import quality
from src.data.loader import custom_scenario, load_network, load_scenarios
from src.data.generate_data import ensure_dataset
from src.governance import audit
from src.schemas import Limits, Proposal, ShortageSummary
from src.sim import kpis as kpi_mod
from src.tools.supply_tools import compute_shortage

logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                    format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("openchain.api")

app = FastAPI(title="OpenChAIn API", version="1.0",
              docs_url=None if auth.production() else "/docs", redoc_url=None, openapi_url=None if auth.production() else "/openapi.json")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_methods=["*"], allow_headers=["*"])

ROLES = {
    "SAP admin": 0, "Super admin": 0, "Supply chain head": 1, "Auditor": 1, "Supply chain planner": 2,
    "Execution – Procurement": 3, "Execution – Logistics": 3, "Execution – Warehouse": 3, "Execution – Plant": 3,
    "Viewer": 5,
}
CAN_DECIDE = {"Supply chain planner", "Supply chain head", "Super admin"}
CAN_HEAD_APPROVE = {"Supply chain head", "Super admin"}
CAN_RUN = {"Supply chain planner", "Supply chain head", "Super admin"}
EXEC_ROLES = {"Execution – Procurement", "Execution – Logistics", "Execution – Warehouse", "Execution – Plant"}
READ_TASKS = CAN_DECIDE | EXEC_ROLES
READ_STOCK = READ_TASKS | {"SAP admin"}
READ_AUDIT = CAN_DECIDE | {"Auditor", "SAP admin"}
ADMINS = {"Super admin", "SAP admin"}
MAX_QUEUED_RUNS = 3                                  # runs waiting or solving at once; more get HTTP 429
TEXT_MAX = 500                                       # reasons and notes

auth.startup_check(supabase_sync.enabled())          # production refuses to start without sign-in

_RUNS: "OrderedDict[str, dict]" = OrderedDict()   # run_id -> state (bounded, newest last)
_MAX_RUNS = 12
_LOCK = threading.Lock()
_EXEC = threading.Semaphore(1)                      # one solve at a time keeps runtimes comparable
_TASKS: list[dict] = []
_HYDRATED = False
_RUN_LOCKS: dict[str, threading.Lock] = {}          # one lock per run: no two decisions on a run at once
_OUTBOX = ROOT / "logs" / "audit_outbox.jsonl"     # audit events not yet confirmed by Supabase
_OUTBOX_LOCK = threading.Lock()


# ----------------------------------------------------------------------------- helpers
def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _hydrate_once() -> None:
    """Restore persisted runs and tasks from Supabase on first access when sync is enabled."""
    global _HYDRATED
    if _HYDRATED:
        return
    with _LOCK:
        if _HYDRATED:
            return
        _HYDRATED = True
        if not _RUNS:
            restored = supabase_sync.load_runs(_MAX_RUNS) if supabase_sync.enabled() else []
            for st in restored or state_store.load_recent(_MAX_RUNS):
                _RUNS[st["run_id"]] = st
        if not _TASKS:
            _TASKS.extend((supabase_sync.load_tasks() if supabase_sync.enabled() else []) or state_store.load_tasks())
        # A run that was solving when the server stopped can never finish: say so instead of spinning forever.
        for st in _RUNS.values():
            if st.get("status") == "RUNNING":
                _mark_interrupted(st)


def _mark_interrupted(st: dict) -> None:
    st["status"], st["stage"] = "FAILED", "Interrupted"
    st["error"] = {"message": "The server restarted while this run was in progress. Start the run again."}
    st["finished"] = st.get("finished") or _now()
    _save_run(st)


def _save_run(st: dict, pub: Optional[dict] = None) -> None:
    """Persist a run locally (always) and to Supabase (when configured)."""
    try:
        state_store.save_run(st)
    except OSError:
        log.exception("Could not save state locally")
    supabase_sync.sync_run(st, pub)


def _save_tasks(changed: list[dict]) -> None:
    try:
        state_store.save_tasks(_TASKS)
    except OSError:
        log.exception("Could not save state locally")
    supabase_sync.sync_tasks(changed)


def _run_lock(run_id: str) -> threading.Lock:
    with _LOCK:
        return _RUN_LOCKS.setdefault(run_id, threading.Lock())


def _log_audit(event: str, planner: str, **fields) -> dict:
    rec = audit.append(event, planner, **fields)
    if rec:
        _push_audit(rec)
    return rec


def _push_audit(rec: Optional[dict] = None) -> None:
    """Send audit events to Supabase in order. Anything not confirmed waits in logs/audit_outbox.jsonl and
    is retried before the next event, so the database copy never silently misses an event."""
    if not supabase_sync.enabled():
        return
    with _OUTBOX_LOCK:
        pending = []
        if _OUTBOX.exists():
            pending = [json.loads(l) for l in _OUTBOX.read_text(encoding="utf-8").splitlines() if l.strip()]
        if rec:
            pending.append(rec)
        sent = 0
        for r in pending:
            if not supabase_sync.sync_audit(r):
                break
            sent += 1
        rest = pending[sent:]
        if rest:
            _OUTBOX.parent.mkdir(parents=True, exist_ok=True)
            _OUTBOX.write_text("".join(json.dumps(r, default=str) + "\n" for r in rest), encoding="utf-8")
        elif _OUTBOX.exists():
            _OUTBOX.unlink()


@app.middleware("http")
async def _auth_gate(request: Request, call_next):
    """With Supabase sign-in configured, every /api call except health/meta needs a valid session."""
    request.state.ident = None
    path = request.url.path
    if auth.enabled() and path.startswith("/api/") and path not in auth.PUBLIC_PATHS:
        try:
            request.state.ident = await run_in_threadpool(auth.identify, request.headers.get("authorization"))
        except auth.AuthError as e:
            return JSONResponse({"detail": e.message}, status_code=e.status)
    return await call_next(request)


# ----------------------------------------------------------------------------- rate limits and headers
_RATE: dict[str, list[float]] = {}
_RATE_LOCK = threading.Lock()
RATE_LIMITS = {"run": (6, 60.0), "write": (60, 60.0)}   # requests per window (seconds), per person or address


def _rate_ok(key: str, kind: str) -> bool:
    n, window = RATE_LIMITS[kind]
    now = time.monotonic()
    with _RATE_LOCK:
        hits = [t for t in _RATE.get(f"{kind}:{key}", []) if now - t < window]
        ok = len(hits) < n
        if ok:
            hits.append(now)
        _RATE[f"{kind}:{key}"] = hits
        if len(_RATE) > 5000:
            _RATE.clear()
    return ok


def _csp() -> str:
    sb = auth.settings()["url"]
    connect = ["'self'"] + ([sb, sb.replace("https://", "wss://")] if sb else [])
    return "; ".join([
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://api.fontshare.com https://fonts.googleapis.com",
        "font-src 'self' data: https://cdn.fontshare.com https://api.fontshare.com https://fonts.gstatic.com", "img-src 'self' data: blob:",
        "worker-src 'self' blob:", "connect-src " + " ".join(connect), "frame-ancestors 'none'",
        "base-uri 'self'", "form-action 'self'", "object-src 'none'"])


@app.middleware("http")
async def _hardening(request: Request, call_next):
    """Per-person write limits and browser security headers. Runs outside the sign-in gate."""
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.url.path.startswith("/api/"):
        who = request.headers.get("authorization", "")[-32:] or (request.client.host if request.client else "?")
        kind = "run" if request.url.path == "/api/runs" else "write"
        if not _rate_ok(who, kind):
            return JSONResponse({"detail": "Too many requests; wait a minute and try again"}, status_code=429)
    resp = await call_next(request)
    h = resp.headers
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
    h.setdefault("Content-Security-Policy", _csp())
    if auth.production():
        h.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if request.url.path.startswith("/api/"):
        h.setdefault("Cache-Control", "no-store")
    return resp


def _need(request: Request, allowed: set[str], what: str) -> None:
    """Read access by role. In demo mode (no sign-in) the role picker decides what is shown."""
    ident = getattr(request.state, "ident", None)
    if ident is not None and ident.role not in allowed:
        raise HTTPException(403, f"{ident.role} cannot {what}")


def _as_user(request: Request, req) -> None:
    """Signed-in mode: the verified name and role replace whatever the request body claims."""
    ident = getattr(request.state, "ident", None)
    if ident is not None:
        req.planner = ident.name
        req.role = ident.role


def _require(role: str, allowed: set[str], what: str):
    if role not in ROLES:
        raise HTTPException(400, f"Unknown role {role!r}")
    if role not in allowed:
        raise HTTPException(403, f"{role} cannot {what}")


def _get_run(run_id: str) -> dict:
    _hydrate_once()
    st = _RUNS.get(run_id)
    if st is None and state_store.valid_run_id(run_id):
        # older runs leave memory but not storage
        found = supabase_sync.load_runs(1, run_id=run_id) if supabase_sync.enabled() else []
        st = found[0] if found else state_store.load_run(run_id)
        if st is not None:
            if st.get("status") == "RUNNING":
                _mark_interrupted(st)
            with _LOCK:
                _RUNS[run_id] = st
                _RUNS.move_to_end(run_id, last=False)   # keep it, but evict it first
    if st is None:
        raise HTTPException(404, f"Run {run_id} not found")
    return st


def _kpi(k) -> dict:
    return k.model_dump() if hasattr(k, "model_dump") else dict(k)


def _public(result: dict, state: dict) -> dict:
    """JSON view of a run for the frontend: everything except the in-memory engine objects."""
    net = result["_net"]
    coord = result["_coord"]
    base = result.get("_baselines") or {}
    out = {k: v for k, v in result.items() if not k.startswith("_")}
    no_action = kpi_mod.compute(coord.no_action_sim)
    methods = {"no_action": {"label": "No action", "kpis": _kpi(no_action),
                             "series": pipeline.series(coord.no_action_sim, net)}}
    if base:
        methods["reorder"] = {"label": "Reorder rule", "kpis": _kpi(base["reorder"]["kpis"]),
                              "series": pipeline.series(base["reorder"]["sim"], net)}
        methods["opt_only"] = {"label": "Optimization only", "kpis": _kpi(base["opt_only"]["kpis"]),
                               "series": pipeline.series(base["opt_only"]["sim"], net),
                               "solver": base["opt_only"]["solver"].model_dump()}
    for opt, sim in coord.sims.items():
        methods[f"openchain_{opt}"] = {"label": f"OpenChAIn option {opt}", "series": pipeline.series(sim, net),
                                       "kpis": next(o["kpis"] for o in out["options"] if o["option"] == opt)}
    out["methods"] = methods
    out["days"] = [{"day": t, "label": net.day_label(t)} for t in range(net.H)]
    out["network"] = _network_view(net)
    out["status"] = state["status"]
    out["decision"] = state.get("decision")
    out["revision"] = state.get("revision", 1)
    out["planner"] = state.get("planner")
    out["created"] = state.get("created")
    out["recommended"] = _recommend(out["options"], net)
    return out


def _recommend(options: list[dict], net) -> str:
    """Planner-facing default: C (balanced) unless it violates a hard constraint; FR-28 tie rules."""
    ok = [o for o in options if not o["violations"]]
    if any(o["option"] == "C" for o in ok):
        return "C"
    return (sorted(ok, key=lambda o: (-o["kpis"]["fill_rate_key"], o["extra_cost_inr"]))[0]["option"]
            if ok else "C")


def _network_view(net) -> dict:
    nodes = [{"id": n, **{k: v for k, v in d.items() if k in ("type", "name", "city", "lat", "lon")}}
             for n, d in net.nodes.items()]
    lanes = [{k: l[k] for k in ("lane_id", "from_id", "to_id", "sku", "mode", "lead_time", "cost_per_unit",
                                "daily_capacity")} for l in net.lanes.values()]
    sup = [{"id": s, **v, "base_capacity": net.sup_base_cap[s],
            "capacity_by_day": [net.sup_cap[(s, t)] for t in range(net.H)]} for s, v in net.suppliers.items()]
    inv = [{"node": n, "sku": k, **v} for (n, k), v in net.inv.items()]
    demand = {d: [round(sum(net.demand_plan.get((d, k, c, t), 0) for k in net.fgs for c in net.classes))
                  for t in range(net.H)] for d in net.dcs}
    return {"nodes": nodes, "lanes": lanes, "suppliers": sup, "inventory": inv, "plant_capacity": net.plant_cap,
            "plant_usage": net.plant_usage, "demand_plan_by_dc": demand}


# ----------------------------------------------------------------------------- models
class CustomDisruption(BaseModel):
    supplier: str = "S1"
    start_day: int = Field(10, ge=1, le=30)
    duration: int = Field(7, ge=1, le=14)
    capacity_factor: float = Field(0.0, ge=0, le=1)
    demand_shock_pct: float = Field(0, ge=-30, le=50)
    s2_capacity_factor: float = Field(1.0, ge=0, le=1)


class RunRequest(BaseModel):
    seed: int = Field(42, ge=0, le=10_000)
    scenario_id: str = "SC-1"
    custom: Optional[CustomDisruption] = None
    llm: bool = True
    limits: Limits = Limits()
    planner: str = "Ananya Rao"
    role: str = "Supply chain planner"
    with_baselines: bool = True
    use_stock_counts: bool = False   # plan from the latest staff stock counts instead of the generated inventory


class DecisionRequest(BaseModel):
    option: Literal["A", "B", "C"]
    decision: Literal["APPROVE", "REJECT"]
    planner: str
    role: str
    reason: Optional[str] = Field(None, max_length=TEXT_MAX)
    note: Optional[str] = Field(None, max_length=TEXT_MAX)


class ModifyRequest(BaseModel):
    option: Literal["A", "B", "C"] = "C"
    planner: str
    role: str
    limits: Limits
    note: Optional[str] = Field(None, max_length=TEXT_MAX)
    llm: bool = True


class HeadDecision(BaseModel):
    decision: Literal["APPROVE", "REJECT"]
    planner: str
    role: str
    reason: Optional[str] = Field(None, max_length=TEXT_MAX)


# ----------------------------------------------------------------------------- meta
@app.get("/api/health")
def health():
    return {"ok": True, "time": _now()}


@app.get("/api/health/ready")
def ready():
    """Readiness for load balancers and monitoring: 503 when something needs attention. No secrets."""
    checks = {"sign_in": auth.enabled() or not auth.production(),
              "database": supabase_sync.tables_ready() if supabase_sync.enabled() else not auth.production(),
              "audit_chain": audit.verify()["ok"]}
    pending = 0
    if _OUTBOX.exists():
        pending = sum(1 for l in _OUTBOX.read_text(encoding="utf-8").splitlines() if l.strip())
    checks["audit_outbox_empty"] = pending == 0
    ok = all(checks.values())
    return JSONResponse({"ok": ok, "environment": auth.environment(), "checks": checks,
                         "audit_events_waiting": pending, "time": _now()}, status_code=200 if ok else 503)


@app.get("/api/meta")
def meta():
    cfg = load_config()
    llm = LLMClient(cfg, enabled=True)
    return {
        "company": cfg["company"], "calendar_start": cfg["calendar_start"], "horizon_days": cfg["horizon_days"],
        "default_seed": cfg["seed"], "config_hash": config_hash(cfg), "roles": ROLES,
        "can_decide": sorted(CAN_DECIDE), "can_head_approve": sorted(CAN_HEAD_APPROVE), "can_run": sorted(CAN_RUN),
        "spend_limit_inr": cfg["approval"]["spend_limit_inr"],
        "service_targets": {k: v["fill_rate_target"] for k, v in cfg["service"].items()},
        "llm_available": llm.enabled, "llm_model": llm.model, "effort_model": cfg["effort_model"],
        "auth": {k: v for k, v in auth.settings().items()}, "environment": auth.environment(),
        "sync": supabase_sync.status(),
        "costs": {k: v["value"] for k, v in cfg["costs"].items()}, "solver": cfg["solver"],
    }


@app.get("/api/scenarios")
def scenarios(seed: int = 42):
    return [s.model_dump() for s in load_scenarios(ensure_dataset(seed))]


@app.get("/api/network")
def network(seed: int = 42, scenario_id: str = "SC-1"):
    """Pre-run view: network, data-quality findings and the projected shortage (no agents yet)."""
    try:
        net = load_network(seed, scenario_id)
    except StopIteration:
        raise HTTPException(404, f"Unknown scenario {scenario_id}")
    issues = quality.check(net)
    shortage = compute_shortage(net)
    return {"seed": seed, "scenario": net.scenario.model_dump(), "data_hash": net.data_hash,
            "config_hash": net.config_hash, "network": _network_view(net),
            "days": [{"day": t, "label": net.day_label(t)} for t in range(net.H)],
            "dq_issues": [i.model_dump() for i in issues], "shortage": shortage.model_dump()}


@app.get("/api/data-sources")
def data_sources(request: Request, seed: int = 42):
    _need(request, ADMINS, "see data sources")
    d = ensure_dataset(seed)
    manifest = json.loads((d / "manifest.json").read_text(encoding="utf-8"))
    files = []
    for name, sha in sorted(manifest.get("files", {}).items()):
        p = d / name
        rows = None
        if p.suffix == ".csv":
            with open(p, encoding="utf-8") as fh:
                rows = sum(1 for _ in fh) - 1
        files.append({"file": name, "sha256": sha, "rows": rows, "bytes": p.stat().st_size if p.exists() else None})
    return {"seed": seed, "data_hash": manifest.get("data_hash"), "files": files, "dir": str(d.relative_to(ROOT))}


# ----------------------------------------------------------------------------- runs
def _execute(run_id: str, req: RunRequest):
    st = _RUNS[run_id]

    def progress(stage: str, pct: float):
        st["stage"], st["progress"] = stage, round(pct, 2)
        supabase_sync.sync_run_progress(run_id, st["stage"], st["progress"])

    with _EXEC:
        try:
            scen = (custom_scenario(req.custom.supplier, req.custom.start_day, req.custom.duration,
                                    req.custom.demand_shock_pct, req.custom.s2_capacity_factor,
                                    req.custom.capacity_factor) if req.custom else req.scenario_id)
            snap = st.get("stock_snapshot")
            res = pipeline.run_full(req.seed, scen, llm_on=req.llm, limits=req.limits, progress=progress,
                                    run_id=run_id, with_baselines=req.with_baselines, stock_snapshot=snap)
            st["result"] = res
            st["status"] = "AWAITING_APPROVAL"
            st["stage"] = "Done"
            st["progress"] = 1.0
            st["finished"] = _now()
            pub = _public(res, st)
            st["public"] = pub
            st["public_rev"] = st.get("revision", 1)
            _save_run(st, pub)
            best = {o["option"]: o for o in res["options"]}
            _log_audit("RUN_COMPLETED", req.planner, role=req.role, run_id=run_id,
                       scenario=res["scenario"]["id"], seed=req.seed, config_hash=res["config_hash"],
                       data_hash=res["data_hash"],
                       kpis={k: {"fill_rate": round(o["kpis"]["fill_rate"], 4),
                                 "extra_cost_inr": o["extra_cost_inr"]} for k, o in best.items()},
                       detail={"llm": res["llm"], "runtime_s": res["runtime_s"],
                               "proposals": len(res["proposals"]), "conflicts": len(res["conflicts"]),
                               "stock_source": res["stock"]["source"],
                               "stock_snapshot_hash": res["stock"].get("hash")})
        except pipeline.BlockingDataError as e:
            st["status"], st["error"] = "BLOCKED", {"message": "Blocking data-quality issues",
                                                    "issues": [i.model_dump() for i in e.issues]}
            st["finished"] = _now()
            _save_run(st)
        except Exception:  # people see a reference; the trace stays in the server log
            ref = uuid.uuid4().hex[:8]
            log.exception("Run %s failed (ref %s)", run_id, ref)
            st["status"], st["error"] = "FAILED", {"message": f"The run failed on the server (reference {ref}). "
                                                              "Try again; if it repeats, give the reference to support."}
            st["finished"] = _now()
            _save_run(st)
        finally:
            if not st.get("finished"):
                st["finished"] = _now()


@app.post("/api/runs")
def start_run(req: RunRequest, request: Request):
    _hydrate_once()
    _as_user(request, req)
    _require(req.role, CAN_RUN, "run the agents")
    with _LOCK:
        busy = sum(1 for r in _RUNS.values() if r.get("status") == "RUNNING")
    if busy >= MAX_QUEUED_RUNS:
        raise HTTPException(429, f"{busy} runs are already in progress; wait for one to finish")
    run_id = f"PL-{uuid.uuid4().hex[:6].upper()}"
    # Counts are frozen when the run starts, so a count entered mid-run cannot change this plan.
    snap = stock.snapshot(hydrate=supabase_sync.load_stock_counts) if req.use_stock_counts else None
    with _LOCK:
        _RUNS[run_id] = {"run_id": run_id, "status": "RUNNING", "stage": "Queued", "progress": 0.0,
                         "created": _now(), "planner": req.planner, "role": req.role, "request": req.model_dump(),
                         "revision": 1, "stock_snapshot": snap}
        while len(_RUNS) > _MAX_RUNS:
            _RUNS.popitem(last=False)
        st = _RUNS[run_id]
    _save_run(st)
    _log_audit("RUN_STARTED", req.planner, role=req.role, run_id=run_id, scenario=req.scenario_id
               if not req.custom else "CUSTOM", seed=req.seed,
               detail={"custom": req.custom.model_dump() if req.custom else None, "llm": req.llm,
                       "limits": req.limits.model_dump(), "stock_source": "counts" if snap else "dataset",
                       "stock_snapshot_hash": snap["hash"] if snap else None})
    threading.Thread(target=_execute, args=(run_id, req), daemon=True).start()
    return {"run_id": run_id}


@app.get("/api/runs")
def list_runs():
    _hydrate_once()
    out = []
    for st in reversed(_RUNS.values()):
        row = {k: st.get(k) for k in ("run_id", "status", "stage", "progress", "created", "planner", "revision")}
        res = st.get("result")
        if res:
            row["scenario"] = res["scenario"]
            row["options"] = [{"option": o["option"], "label": o["label"], "extra_cost_inr": o["extra_cost_inr"],
                               "fill_rate": o["kpis"]["fill_rate"], "confidence": o["confidence"],
                               "needs_head_approval": o["needs_head_approval"]} for o in res["options"]]
        elif st.get("summary_options") or st.get("summary_scenario"):
            row["scenario"] = st.get("summary_scenario")
            row["options"] = st.get("summary_options")
        row["decision"] = st.get("decision")
        out.append(row)
    return out


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    st = _get_run(run_id)
    if st["status"] in ("RUNNING",) or "result" not in st:
        return {k: st.get(k) for k in ("run_id", "status", "stage", "progress", "created", "error", "request")}
    if "public" not in st or st.get("public_rev") != st.get("revision"):
        st["public"] = _public(st["result"], st)
        st["public_rev"] = st.get("revision")
    pub = st["public"]
    pub["status"], pub["decision"] = st["status"], st.get("decision")
    pub["revision"] = st.get("revision", 1)
    return pub


@app.post("/api/runs/{run_id}/decision")
def decide(run_id: str, req: DecisionRequest, request: Request):
    with _run_lock(run_id):
        return _decide(run_id, req, request)


def _decide(run_id: str, req: DecisionRequest, request: Request):
    _as_user(request, req)
    _require(req.role, CAN_DECIDE, "approve or reject plans")
    st = _get_run(run_id)
    if st["status"] not in ("AWAITING_APPROVAL",):
        raise HTTPException(409, f"Run is {st['status']}; no decision can be taken")
    res = st["result"]
    opt = next(o for o in res["options"] if o["option"] == req.option)
    if req.decision == "REJECT":
        if not req.reason:
            raise HTTPException(422, "A reason is required to reject a plan")
        st["status"] = "REJECTED"
        event = "PLAN_REJECTED"
    else:
        if opt["violations"]:
            raise HTTPException(409, "This option has constraint violations and cannot be approved")
        needs_head = opt["needs_head_approval"] and req.role not in CAN_HEAD_APPROVE
        st["status"] = "AWAITING_HEAD" if needs_head else "APPROVED"
        event = "PLAN_SENT_FOR_HEAD_APPROVAL" if needs_head else "PLAN_APPROVED"
    st["decision"] = {"option": req.option, "decision": req.decision, "by": req.planner, "role": req.role,
                      "reason": req.reason, "note": req.note, "at": _now(), "status": st["status"]}
    if st.get("public"):
        st["public"]["status"], st["public"]["decision"] = st["status"], st["decision"]
    rec = _log_audit(event, req.planner, role=req.role, run_id=run_id, scenario=res["scenario"]["id"],
                     seed=res["seed"], option_id=req.option, decision=req.decision, reason=req.reason or req.note,
                     config_hash=res["config_hash"], data_hash=res["data_hash"],
                     kpis={"fill_rate": opt["kpis"]["fill_rate"], "backorders": opt["kpis"]["backorders"],
                           "extra_cost_inr": opt["extra_cost_inr"], "confidence": opt["confidence"]},
                     detail={"revision": st.get("revision", 1), "plan_id": opt["plan"]["plan_id"]})
    if st["status"] == "APPROVED":
        new_tasks = _create_tasks(run_id, res, opt, req.planner)
        _save_tasks(new_tasks)
    _save_run(st, st.get("public"))
    return {"status": st["status"], "audit": rec, "tasks": [t for t in _TASKS if t["run_id"] == run_id]}


@app.post("/api/runs/{run_id}/head-decision")
def head_decide(run_id: str, req: HeadDecision, request: Request):
    with _run_lock(run_id):
        return _head_decide(run_id, req, request)


def _head_decide(run_id: str, req: HeadDecision, request: Request):
    _as_user(request, req)
    _require(req.role, CAN_HEAD_APPROVE, "give head approval")
    st = _get_run(run_id)
    if st["status"] != "AWAITING_HEAD":
        raise HTTPException(409, f"Run is {st['status']}, not awaiting head approval")
    if req.decision == "REJECT" and not req.reason:
        raise HTTPException(422, "A reason is required to reject a plan")
    res = st["result"]
    d = st["decision"]
    opt = next(o for o in res["options"] if o["option"] == d["option"])
    st["status"] = "APPROVED" if req.decision == "APPROVE" else "REJECTED"
    d.update({"head_by": req.planner, "head_at": _now(), "head_reason": req.reason, "status": st["status"]})
    if st.get("public"):
        st["public"]["status"], st["public"]["decision"] = st["status"], st["decision"]
    rec = _log_audit("PLAN_APPROVED_BY_HEAD" if req.decision == "APPROVE" else "PLAN_REJECTED_BY_HEAD",
                     req.planner, role=req.role, run_id=run_id, scenario=res["scenario"]["id"], seed=res["seed"],
                     option_id=d["option"], decision=req.decision, reason=req.reason,
                     config_hash=res["config_hash"], data_hash=res["data_hash"],
                     kpis={"extra_cost_inr": opt["extra_cost_inr"], "fill_rate": opt["kpis"]["fill_rate"]})
    if st["status"] == "APPROVED":
        new_tasks = _create_tasks(run_id, res, opt, req.planner)
        _save_tasks(new_tasks)
    _save_run(st, st.get("public"))
    return {"status": st["status"], "audit": rec}


def _rehydrate_for_modify(st: dict) -> dict:
    """Rebuild internal engine handles when a run was restored from Supabase after a restart."""
    res = st["result"]
    if "_net" in res and "_proposals" in res and "_shortage" in res:
        return res
    req = st.get("request") or {}
    custom = req.get("custom")
    scen = (custom_scenario(custom["supplier"], custom["start_day"], custom["duration"],
                            custom["demand_shock_pct"], custom["s2_capacity_factor"],
                            custom["capacity_factor"])
            if custom else res["scenario"]["id"])
    net = load_network(res["seed"], scen)
    quality.check(net)
    rebuilt = dict(res)
    rebuilt["_net"] = net
    rebuilt["_proposals"] = [Proposal(**p) for p in res["proposals"]]
    rebuilt["_shortage"] = ShortageSummary(**res["shortage"])
    if "reorder" in res.get("methods", {}):
        rebuilt["_baselines"] = pipeline.run_baselines(net)
    return rebuilt


@app.post("/api/runs/{run_id}/modify")
def modify(run_id: str, req: ModifyRequest, request: Request):
    with _run_lock(run_id):
        return _modify(run_id, req, request)


def _modify(run_id: str, req: ModifyRequest, request: Request):
    _as_user(request, req)
    """FR-42: change limits and re-run the coordinator only (agents keep their proposals)."""
    _require(req.role, CAN_DECIDE, "modify plans")
    st = _get_run(run_id)
    if st["status"] not in ("AWAITING_APPROVAL", "REJECTED"):
        raise HTTPException(409, f"Run is {st['status']}; it cannot be modified")
    with _EXEC:
        rev = st.get("revision", 1) + 1
        t0 = time.perf_counter()
        prev = _rehydrate_for_modify(st)
        new = pipeline.rerun_coordinator(prev, req.limits, rev, llm_on=req.llm)
        st["result"], st["revision"], st["status"], st["decision"] = new, rev, "AWAITING_APPROVAL", None
        pub = _public(new, st)
        st["public"] = pub
        st["public_rev"] = rev
    res = st["result"]
    _log_audit("PLAN_MODIFIED", req.planner, role=req.role, run_id=run_id, scenario=res["scenario"]["id"],
               seed=res["seed"], option_id=req.option, decision="MODIFY", reason=req.note,
               config_hash=res["config_hash"], data_hash=res["data_hash"],
               detail={"revision": rev, "limits": req.limits.model_dump(),
                       "runtime_s": round(time.perf_counter() - t0, 2)})
    _save_run(st, pub)
    return {"revision": rev}


def _create_tasks(run_id: str, res: dict, opt: dict, by: str) -> list[dict]:
    """Internal execution tasks for the teams. Nothing is sent to ERP or any external system."""
    created = []
    for i, a in enumerate(opt["actions"], start=1):
        task = {"task_id": f"{run_id}-T{i:02d}", "run_id": run_id, "option": opt["option"],
                "team": a["team"], "what": a["what"], "start_day": a["start_day"], "end_day": a["end_day"],
                "qty": a["qty"], "cost": a["cost"], "status": "OPEN", "created": _now(), "created_by": by}
        _TASKS.append(task)
        created.append(task)
    return created


class TaskUpdate(BaseModel):
    status: Literal["OPEN", "IN_PROGRESS", "DONE", "BLOCKED"]
    planner: str
    role: str
    note: Optional[str] = Field(None, max_length=TEXT_MAX)


@app.get("/api/tasks")
def tasks(request: Request, run_id: Optional[str] = None):
    _need(request, READ_TASKS, "see execution tasks")
    _hydrate_once()
    return [t for t in _TASKS if run_id is None or t["run_id"] == run_id]


@app.post("/api/tasks/{task_id}")
def update_task(task_id: str, req: TaskUpdate, request: Request):
    _hydrate_once()
    _as_user(request, req)
    if req.role not in ROLES:
        raise HTTPException(400, f"Unknown role {req.role!r}")
    t = next((t for t in _TASKS if t["task_id"] == task_id), None)
    if t is None:
        raise HTTPException(404, "Task not found")
    own_team = req.role in EXEC_ROLES and req.role.split(" – ", 1)[1] == t["team"]
    if not (req.role in CAN_DECIDE or own_team):
        raise HTTPException(403, f"{req.role} cannot update {t['team']} tasks")
    if req.status == "BLOCKED" and not (req.note or "").strip():
        raise HTTPException(422, "Say what is blocking the task")
    t["status"] = req.status
    t["updated"] = _now()
    t["updated_by"] = req.planner
    if req.note is not None:
        t["note"] = req.note
    _log_audit("TASK_UPDATED", req.planner, role=req.role, run_id=t["run_id"], reason=req.note,
               detail={"task_id": task_id, "status": req.status})
    _save_tasks([t])
    return t


# ----------------------------------------------------------------------------- stock counts
class StockEntry(BaseModel):
    node_id: str
    sku: str
    counted: float
    blocked: float = 0
    note: Optional[str] = Field(None, max_length=200)


class StockSubmit(BaseModel):
    entries: list[StockEntry]
    planner: str = ""
    role: str = ""


class StockCsv(BaseModel):
    csv: str = Field(..., max_length=200_000)
    planner: str = ""
    role: str = ""


def _ident_id(request: Request) -> Optional[str]:
    ident = getattr(request.state, "ident", None)
    return ident.user_id if ident is not None else None


def _save_counts(entries: list[dict], req, request: Request, source: str) -> dict:
    _as_user(request, req)
    if req.role not in ROLES:
        raise HTTPException(400, f"Unknown role {req.role!r}")
    try:
        rows = stock.submit(entries, req.role, req.planner or req.role, _ident_id(request), source,
                            hydrate=supabase_sync.load_stock_counts)
    except stock.StockError as e:
        raise HTTPException(e.status, {"message": e.message, "errors": e.errors})
    supabase_sync.sync_stock_counts(rows)
    _log_audit("STOCK_COUNTED", req.planner or req.role, role=req.role, reason=rows[0]["batch_id"],
               detail={"source": source, "rows": [{k: r[k] for k in ("node_id", "sku", "previous", "on_hand",
                                                                     "counted", "blocked", "flags")} for r in rows]})
    return {"batch_id": rows[0]["batch_id"], "saved": len(rows), "rows": rows,
            "flagged": sum(1 for r in rows if r["flags"])}


@app.get("/api/stock")
def stock_position(request: Request):
    _need(request, READ_STOCK, "see stock counts")
    ident = getattr(request.state, "ident", None)
    role = ident.role if ident else None
    m = stock.master()
    return {"rows": stock.position(hydrate=supabase_sync.load_stock_counts),
            "stale_after_days": int(load_config()["data_quality"]["stale_after_days"]),
            "my_nodes": sorted(stock.allowed_nodes(role, m["nodes"])) if role else None}


@app.get("/api/stock/history")
def stock_history(request: Request, limit: int = Query(100, ge=1, le=1000), node_id: Optional[str] = None):
    _need(request, READ_STOCK, "see stock counts")
    return stock.history(limit=limit, node_id=node_id, hydrate=supabase_sync.load_stock_counts)


@app.post("/api/stock")
def stock_submit(req: StockSubmit, request: Request):
    return _save_counts([e.model_dump() for e in req.entries], req, request, "form")


@app.post("/api/stock/csv")
def stock_upload(req: StockCsv, request: Request):
    try:
        entries = stock.parse_csv(req.csv)
    except stock.StockError as e:
        raise HTTPException(e.status, {"message": e.message, "errors": e.errors})
    return _save_counts(entries, req, request, "csv")


# ----------------------------------------------------------------------------- saved what-if scenarios
_WHATIF_PATH = ROOT / "logs" / "whatif_scenarios.json"
_WHATIF_LOCK = threading.Lock()
_READ_WHATIF = CAN_RUN | {"Auditor"}


class SavedScenarioIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    seed: int = Field(42, ge=0, le=10_000)
    params: CustomDisruption
    expedite_budget_inr: Optional[float] = Field(None, ge=0)
    fill_rate: Optional[float] = Field(None, ge=0, le=1)
    extra_cost_inr: Optional[float] = None
    run_id: Optional[str] = None
    planner: str = "Ananya Rao"
    role: str = "Supply chain planner"


def _load_whatif_local() -> list[dict]:
    if not _WHATIF_PATH.exists():
        return []
    try:
        return json.loads(_WHATIF_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def _save_whatif_local(rows: list[dict]) -> None:
    _WHATIF_PATH.parent.mkdir(parents=True, exist_ok=True)
    _WHATIF_PATH.write_text(json.dumps(rows, indent=1), encoding="utf-8")


@app.get("/api/what-if/scenarios")
def list_whatif_scenarios(request: Request):
    _need(request, _READ_WHATIF, "view saved scenarios")
    with _WHATIF_LOCK:
        rows = _load_whatif_local()
        if not rows and supabase_sync.enabled():
            rows = supabase_sync.load_saved_scenarios()
            if rows:
                _save_whatif_local(rows)
        return rows


@app.post("/api/what-if/scenarios")
def save_whatif_scenario(req: SavedScenarioIn, request: Request):
    _as_user(request, req)
    _require(req.role, CAN_RUN, "save what-if scenarios")
    row = {
        "scenario_key": f"WI-{uuid.uuid4().hex[:8].upper()}",
        "name": req.name.strip(),
        "seed": req.seed,
        "params": req.params.model_dump(),
        "expedite_budget_inr": req.expedite_budget_inr,
        "fill_rate": req.fill_rate,
        "extra_cost_inr": req.extra_cost_inr,
        "run_id": req.run_id if req.run_id and req.run_id in _RUNS else None,
        "created_by": req.planner,
        "created_by_id": _ident_id(request),
        "role": req.role,
        "created_at": _now(),
    }
    with _WHATIF_LOCK:
        rows = [row, *_load_whatif_local()][:50]
        _save_whatif_local(rows)
    supabase_sync.sync_saved_scenario(row)
    _log_audit("WHATIF_SAVED", req.planner, role=req.role, run_id=row["run_id"],
               scenario="CUSTOM", seed=req.seed, detail={"scenario_key": row["scenario_key"], "name": row["name"]})
    return row


@app.delete("/api/what-if/scenarios/{scenario_key}")
def delete_whatif_scenario(scenario_key: str, request: Request):
    ident = getattr(request.state, "ident", None)
    if ident is not None:
        _require(ident.role, CAN_RUN, "delete what-if scenarios")
        who, role = ident.name, ident.role
    else:
        who, role = "Demo", "Supply chain planner"
    with _WHATIF_LOCK:
        rows = _load_whatif_local()
        kept = [r for r in rows if r.get("scenario_key") != scenario_key]
        if len(kept) == len(rows):
            raise HTTPException(404, "Saved scenario not found")
        _save_whatif_local(kept)
    supabase_sync.delete_saved_scenario(scenario_key)
    _log_audit("WHATIF_DELETED", who, role=role, detail={"scenario_key": scenario_key})
    return {"ok": True}


# ----------------------------------------------------------------------------- user administration
class InviteRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    full_name: str = Field(..., min_length=1, max_length=80)
    role: str


class RoleChange(BaseModel):
    role: str


class ActiveChange(BaseModel):
    active: bool


def _admin(request: Request):
    """Only signed-in, active SAP admins and Super admins manage users (never in demo mode)."""
    ident = getattr(request.state, "ident", None)
    if ident is None:
        raise HTTPException(400, "User administration needs sign-in to be enabled")
    if ident.role not in ADMINS:
        raise HTTPException(403, f"{ident.role} cannot manage users")
    return ident


def _admin_call(fn, *args):
    try:
        return fn(*args)
    except admin_users.AdminError as e:
        raise HTTPException(e.status, e.message)


@app.get("/api/admin/users")
def admin_list_users(request: Request):
    _admin(request)
    return _admin_call(admin_users.list_users)


@app.post("/api/admin/users/invite")
def admin_invite(req: InviteRequest, request: Request):
    ident = _admin(request)
    if req.role not in ROLES:
        raise HTTPException(422, f"Unknown role {req.role!r}")
    redirect = str(request.base_url).rstrip("/") + "/reset-password"
    row = _admin_call(admin_users.invite, req.email.strip().lower(), req.full_name.strip(), req.role, redirect)
    _log_audit("USER_INVITED", ident.name, role=ident.role,
               detail={"user_id": row["id"], "email": row["email"], "assigned_role": req.role})
    return row


@app.post("/api/admin/users/{user_id}/role")
def admin_set_role(user_id: str, req: RoleChange, request: Request):
    ident = _admin(request)
    if req.role not in ROLES:
        raise HTTPException(422, f"Unknown role {req.role!r}")
    if user_id == ident.user_id:
        raise HTTPException(403, "You cannot change your own role")
    row = _admin_call(admin_users.set_role, user_id, req.role)
    auth.clear_cache()
    _log_audit("ROLE_CHANGED", ident.name, role=ident.role,
               detail={"user_id": user_id, "email": row.get("email"), "new_role": req.role})
    return row


@app.post("/api/admin/users/{user_id}/active")
def admin_set_active(user_id: str, req: ActiveChange, request: Request):
    ident = _admin(request)
    if user_id == ident.user_id:
        raise HTTPException(403, "You cannot deactivate yourself")
    row = _admin_call(admin_users.set_active, user_id, req.active)
    auth.clear_cache()
    _log_audit("USER_REACTIVATED" if req.active else "USER_DEACTIVATED", ident.name, role=ident.role,
               detail={"user_id": user_id, "email": row.get("email")})
    return row


# ----------------------------------------------------------------------------- session
@app.get("/api/me")
def me(request: Request):
    ident = request.state.ident
    if ident is None:
        return {"auth": False}
    return {"auth": True, "user_id": ident.user_id, "email": ident.email, "name": ident.name, "role": ident.role}


@app.post("/api/session")
def session_started(request: Request):
    """Called once after sign-in so every sign-in is in the audit log."""
    ident = request.state.ident
    if ident is None:
        raise HTTPException(400, "Sign-in is not enabled on this server")
    _log_audit("SIGNED_IN", ident.name, role=ident.role, detail={"user_id": ident.user_id})
    return {"ok": True}


# ----------------------------------------------------------------------------- audit
@app.get("/api/audit")
def audit_log(request: Request, run_id: Optional[str] = None, limit: int = Query(500, ge=1, le=5000)):
    _need(request, READ_AUDIT, "read the audit log")
    rows = audit.read(run_id=run_id)
    if not rows and supabase_sync.enabled():
        sb_rows = supabase_sync.load_audit(run_id=run_id, limit=limit)
        if sb_rows:
            return {"events": sb_rows, "chain": {"ok": True, "events": len(sb_rows), "broken_at": None}}
    return {"events": list(reversed(rows))[:limit], "chain": audit.verify()}


@app.get("/api/audit.csv", response_class=PlainTextResponse)
def audit_csv(request: Request, run_id: Optional[str] = None):
    _need(request, READ_AUDIT, "export the audit log")
    return PlainTextResponse(audit.to_csv(audit.read(run_id=run_id)), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=audit_log.csv"})


# ----------------------------------------------------------------------------- evaluation
@app.get("/api/evaluation")
def evaluation():
    d = ROOT / "results"
    summ = d / "summary.json"
    if not summ.exists():
        return {"available": False, "hint": "Run: python evaluate.py --seeds 20"}
    return {"available": True, **json.loads(summ.read_text(encoding="utf-8"))}


# ----------------------------------------------------------------------------- frontend
_DIST = ROOT / "web" / "dist"
_LANDING = ROOT / "landing" / "dist"
if (_LANDING / "index.html").exists():
    # 3D landing page (built with base /landing/) is the site root; the React app serves everything else.
    app.mount("/landing", StaticFiles(directory=_LANDING), name="landing")

    @app.get("/", include_in_schema=False)
    def landing_page():
        return FileResponse(_LANDING / "index.html")

if _DIST.exists():
    app.mount("/assets", StaticFiles(directory=_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = _DIST / path
        if path and f.is_file() and _DIST in f.resolve().parents:
            return FileResponse(f)
        return FileResponse(_DIST / "index.html")
