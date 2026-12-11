"""Physical stock counts entered by warehouse and plant staff (Stock update page and CSV upload).

Counts are append-only: every submission adds rows, and the latest row per (site, product) is the current
position. The local file logs/stock_counts.jsonl is the system of record, so the feature works offline; when
Supabase sync is configured the rows are mirrored to public.stock_counts for persistence and Realtime.

Who may count what (checked here, server-side, never trusted from the browser):
  Execution – Warehouse  -> distribution centres (DC1..DC3)
  Execution – Plant      -> plants (P1, P2)
  Super admin, SAP admin -> every site (corrections)
Everyone signed in can read the counts.

A planner run can use the latest counts instead of the generated inventory. The run then records a snapshot
(rows, count ids and a hash) and its data hash covers the snapshot, so the plan can still be traced and replayed.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from src.config import ROOT
from src.data.generate_data import ensure_dataset

STORE_PATH = ROOT / "logs" / "stock_counts.jsonl"
MASTER_SEED = 42                   # sites and products are the same for every seed; seed 42 is the master data
LARGE_CHANGE_SHARE = 0.5           # flag a count that moves more than 50% ...
LARGE_CHANGE_MIN_UNITS = 200       # ... and at least 200 units from the previous figure
MAX_ROWS_PER_SUBMIT = 200

ALL_SITES_ROLES = {"Super admin", "SAP admin"}
ROLE_NODE_TYPE = {"Execution – Warehouse": "DC", "Execution – Plant": "PLANT"}

_LOCK = threading.Lock()
_ROWS: list[dict] = []
_LOADED_FROM: Optional[Path] = None


class StockError(Exception):
    def __init__(self, status: int, message: str, errors: Optional[list[str]] = None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.errors = errors or []


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ----------------------------------------------------------------------------- master data
def _read_csv(path: Path) -> list[dict]:
    with open(path, encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def master(seed: int = MASTER_SEED) -> dict:
    """Sites, their type and the generated inventory rows (the 'dataset' figures)."""
    d = ensure_dataset(seed)
    nodes = {r["node_id"]: {"type": r["type"], "name": r.get("name") or r["node_id"], "city": r.get("city", "")}
             for r in _read_csv(d / "nodes.csv")}
    items = {}
    for r in _read_csv(d / "inventory.csv"):
        items[(r["node_id"], r["sku"])] = {"on_hand": float(r["on_hand"]), "safety_stock": float(r["safety_stock"]),
                                           "max_storage": float(r["max_storage"])}
    return {"nodes": nodes, "items": items}


def allowed_nodes(role: str, nodes: dict) -> set[str]:
    if role in ALL_SITES_ROLES:
        return {n for n, v in nodes.items() if v["type"] in ("DC", "PLANT")}
    t = ROLE_NODE_TYPE.get(role)
    return {n for n, v in nodes.items() if v["type"] == t} if t else set()


def can_count(role: str) -> bool:
    return role in ALL_SITES_ROLES or role in ROLE_NODE_TYPE


# ----------------------------------------------------------------------------- store
def _ensure_loaded(path: Optional[Path] = None, hydrate=None) -> None:
    """Load the local file once (or again when tests point at another file). If it is empty and a
    hydrate callable is given (Supabase), restore from there."""
    global _LOADED_FROM
    p = path or STORE_PATH
    if _LOADED_FROM == p:
        return
    rows: list[dict] = []
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            if line.strip():
                rows.append(json.loads(line))
    if not rows and hydrate is not None:
        try:
            rows = list(hydrate() or [])
            if rows:
                p.parent.mkdir(parents=True, exist_ok=True)
                with open(p, "w", encoding="utf-8") as fh:
                    for r in rows:
                        fh.write(json.dumps(r, sort_keys=True) + "\n")
        except Exception:  # Supabase unavailable: start empty, the local file stays the record
            rows = []
    _ROWS[:] = rows
    _LOADED_FROM = p


def _append(rows: list[dict], path: Optional[Path] = None) -> None:
    p = path or STORE_PATH
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "a", encoding="utf-8") as fh:
        for r in rows:
            fh.write(json.dumps(r, sort_keys=True) + "\n")
    _ROWS.extend(rows)


def history(limit: int = 200, node_id: Optional[str] = None, path: Optional[Path] = None, hydrate=None) -> list[dict]:
    with _LOCK:
        _ensure_loaded(path, hydrate)
        rows = [r for r in _ROWS if node_id is None or r["node_id"] == node_id]
    return list(reversed(rows))[:limit]


def latest(path: Optional[Path] = None, hydrate=None) -> dict[tuple, dict]:
    with _LOCK:
        _ensure_loaded(path, hydrate)
        out: dict[tuple, dict] = {}
        for r in _ROWS:  # append order is time order
            out[(r["node_id"], r["sku"])] = r
    return out


def _age_days(counted_at: str, now: Optional[datetime] = None) -> int:
    t = datetime.fromisoformat(counted_at)
    return max(0, ((now or _now()) - t).days)


def position(seed: int = MASTER_SEED, path: Optional[Path] = None, hydrate=None) -> list[dict]:
    """Current position per site and product: generated figure, latest count (if any) and its age."""
    m = master(seed)
    last = latest(path, hydrate)
    out = []
    for (n, sku), it in m["items"].items():
        if m["nodes"].get(n, {}).get("type") not in ("DC", "PLANT"):
            continue
        c = last.get((n, sku))
        out.append({
            "node_id": n, "node_name": m["nodes"][n]["name"], "node_type": m["nodes"][n]["type"], "sku": sku,
            "dataset_on_hand": it["on_hand"], "safety_stock": it["safety_stock"], "max_storage": it["max_storage"],
            "count": None if c is None else {**c, "age_days": _age_days(c["counted_at"])},
            "on_hand": c["on_hand"] if c else it["on_hand"],
            "source": "count" if c else "dataset",
        })
    return out


# ----------------------------------------------------------------------------- validation and submit
def _to_units(v, what: str, where: str, errors: list[str]) -> Optional[float]:
    if v is None or (isinstance(v, str) and not v.strip()):
        return 0.0 if what == "blocked" else _err(errors, f"{where}: {what} is required")
    try:
        f = float(v)
    except (TypeError, ValueError):
        return _err(errors, f"{where}: {what} must be a whole number, got {v!r}")
    if f != f or f < 0 or f != int(f):
        return _err(errors, f"{where}: {what} must be a whole number of 0 or more, got {v!r}")
    return float(int(f))


def _err(errors: list[str], msg: str):
    errors.append(msg)
    return None


def validate(entries: list[dict], role: str, seed: int = MASTER_SEED, path: Optional[Path] = None,
             hydrate=None) -> list[dict]:
    """Check every entry; raise StockError listing all problems, or return the normalised entries.
    All-or-nothing: one bad row rejects the whole submission, so a half-applied count never happens."""
    if not can_count(role):
        raise StockError(403, f"{role} cannot enter stock counts")
    if not entries:
        raise StockError(400, "No stock counts to save")
    if len(entries) > MAX_ROWS_PER_SUBMIT:
        raise StockError(400, f"At most {MAX_ROWS_PER_SUBMIT} rows per submission")
    m = master(seed)
    mine = allowed_nodes(role, m["nodes"])
    last = latest(path, hydrate)
    errors: list[str] = []
    seen: set[tuple] = set()
    out = []
    for i, e in enumerate(entries, start=1):
        n = str(e.get("node_id") or "").strip().upper()
        sku = str(e.get("sku") or "").strip().upper()
        where = f"Row {i} ({n or '?'} {sku or '?'})"
        if (n, sku) not in m["items"]:
            errors.append(f"{where}: unknown site or product")
            continue
        if n not in mine:
            errors.append(f"{where}: your role ({role}) cannot update {m['nodes'][n]['name']}")
            continue
        if (n, sku) in seen:
            errors.append(f"{where}: the same site and product appears twice")
            continue
        seen.add((n, sku))
        counted = _to_units(e.get("counted"), "counted", where, errors)
        blocked = _to_units(e.get("blocked"), "blocked", where, errors)
        if counted is None or blocked is None:
            continue
        if blocked > counted:
            errors.append(f"{where}: blocked ({int(blocked)}) cannot exceed counted ({int(counted)})")
            continue
        on_hand = counted - blocked
        cap = m["items"][(n, sku)]["max_storage"]
        if on_hand > cap:
            errors.append(f"{where}: {int(on_hand)} usable units is above the storage limit of {int(cap)}; check the count")
            continue
        prev_row = last.get((n, sku))
        previous = prev_row["on_hand"] if prev_row else m["items"][(n, sku)]["on_hand"]
        flags = []
        change = abs(on_hand - previous)
        if change >= LARGE_CHANGE_MIN_UNITS and change > LARGE_CHANGE_SHARE * max(previous, 1.0):
            flags.append("LARGE_CHANGE")
        note = str(e.get("note") or "").strip()[:200] or None
        out.append({"node_id": n, "sku": sku, "counted": counted, "blocked": blocked, "on_hand": on_hand,
                    "previous": previous, "flags": flags, "note": note})
    if errors:
        raise StockError(422, f"{len(errors)} problem{'s' if len(errors) != 1 else ''} found; nothing was saved",
                         errors)
    return out


def submit(entries: list[dict], role: str, who: str, who_id: Optional[str], source: str,
           seed: int = MASTER_SEED, path: Optional[Path] = None, hydrate=None) -> list[dict]:
    """Validate and append. Returns the stored rows."""
    with _LOCK:
        _ensure_loaded(path, hydrate)
    clean = validate(entries, role, seed, path, hydrate)
    ts = _now().isoformat(timespec="seconds")
    batch = f"SC-{uuid.uuid4().hex[:6].upper()}"
    rows = [{**c, "count_id": f"{batch}-{i}", "batch_id": batch, "counted_at": ts, "counted_by": who,
             "counted_by_id": who_id, "role": role, "source": source} for i, c in enumerate(clean, start=1)]
    with _LOCK:
        _ensure_loaded(path, hydrate)
        _append(rows, path)
    return rows


def parse_csv(text: str) -> list[dict]:
    """CSV with a header row: node_id, sku, counted, and optionally blocked and note."""
    if not text or not text.strip():
        raise StockError(400, "The file is empty")
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    cols = {c.strip().lower() for c in (reader.fieldnames or [])}
    missing = {"node_id", "sku", "counted"} - cols
    if missing:
        raise StockError(422, "Missing column" + ("s" if len(missing) > 1 else "") + ": " + ", ".join(sorted(missing)),
                         ["Expected a header row: node_id,sku,counted,blocked,note (blocked and note optional)"])
    rows = []
    for r in reader:
        r = {(k or "").strip().lower(): (v.strip() if isinstance(v, str) else v) for k, v in r.items()}
        if not any(r.values()):
            continue
        rows.append({"node_id": r.get("node_id"), "sku": r.get("sku"), "counted": r.get("counted"),
                     "blocked": r.get("blocked"), "note": r.get("note")})
    return rows


# ----------------------------------------------------------------------------- snapshot for planner runs
def snapshot(path: Optional[Path] = None, hydrate=None, now: Optional[datetime] = None) -> Optional[dict]:
    """Freeze the latest counts for one run. None when nobody has counted anything yet."""
    last = latest(path, hydrate)
    if not last:
        return None
    rows = []
    for (n, sku), r in sorted(last.items()):
        rows.append({"node_id": n, "sku": sku, "on_hand": r["on_hand"], "count_id": r["count_id"],
                     "counted_at": r["counted_at"], "counted_by": r["counted_by"],
                     "age_days": _age_days(r["counted_at"], now), "flags": list(r.get("flags") or [])})
    canon = json.dumps([{k: r[k] for k in ("node_id", "sku", "on_hand", "count_id", "age_days")} for r in rows],
                       sort_keys=True, separators=(",", ":"))
    return {"taken_at": (now or _now()).isoformat(timespec="seconds"), "rows": rows,
            "hash": hashlib.sha256(canon.encode()).hexdigest()}
