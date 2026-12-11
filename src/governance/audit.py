"""Append-only audit log (FR-43..FR-46, governance G-01..G-06).

One JSON object per line in logs/audit_log.jsonl. Events are only ever appended; there is no update or
delete function. Each event carries the config and data hashes so any decision can be replayed. Each line
also carries the SHA-256 of the previous line, so editing or removing a past line breaks the chain and
`verify()` reports where.
"""
from __future__ import annotations

import contextlib
import csv
import hashlib
import io
import json
import os
import threading
from datetime import datetime, timezone
from pathlib import Path

from src.config import ROOT
from src.schemas import AuditEvent

LOG_PATH = ROOT / "logs" / "audit_log.jsonl"
_LOCK = threading.Lock()
FIELDS = ["ts", "planner", "role", "event", "run_id", "scenario", "seed", "option_id", "decision", "reason",
          "config_hash", "data_hash", "prev_hash"]


def _last_hash(path: Path) -> str:
    if not path.exists() or path.stat().st_size == 0:
        return "0" * 64
    with open(path, "rb") as fh:
        lines = fh.read().splitlines()
    return hashlib.sha256(lines[-1]).hexdigest() if lines else "0" * 64


def append(event: str, planner: str, path: Path | None = None, **fields) -> dict:
    path = path or LOG_PATH
    ev = AuditEvent(ts=datetime.now(timezone.utc).isoformat(timespec="seconds"), planner=planner, event=event, **fields)
    with _LOCK:
        path.parent.mkdir(parents=True, exist_ok=True)
        with _file_lock(path):   # also excludes other processes (second worker, Streamlit, scripts)
            rec = ev.model_dump()
            rec["prev_hash"] = _last_hash(path)
            line = json.dumps(rec, sort_keys=True, default=str)
            with open(path, "a", encoding="utf-8", newline="\n") as fh:
                fh.write(line + "\n")
                fh.flush()
                os.fsync(fh.fileno())
    return rec


@contextlib.contextmanager
def _file_lock(path: Path):
    """Exclusive lock on <log>.lock held while reading the last hash and appending, across processes."""
    lock_path = path.with_name(path.name + ".lock")
    fh = open(lock_path, "a+b")
    try:
        if os.name == "nt":
            import msvcrt
            fh.seek(0)
            while True:
                try:
                    msvcrt.locking(fh.fileno(), msvcrt.LK_LOCK, 1)
                    break
                except OSError:   # LK_LOCK gives up after ~10 s; keep waiting
                    continue
        else:
            import fcntl
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX)
        yield
    finally:
        try:
            if os.name == "nt":
                import msvcrt
                fh.seek(0)
                msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
        finally:
            fh.close()


def read(path: Path | None = None, run_id: str | None = None) -> list[dict]:
    path = path or LOG_PATH
    if not path.exists():
        return []
    out = []
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line:
                rec = json.loads(line)
                if run_id is None or rec.get("run_id") == run_id:
                    out.append(rec)
    return out


def verify(path: Path | None = None) -> dict:
    path = path or LOG_PATH
    """Check the hash chain. Returns {'ok': bool, 'events': n, 'broken_at': line number or None}."""
    if not path.exists():
        return {"ok": True, "events": 0, "broken_at": None}
    prev = "0" * 64
    with open(path, "rb") as fh:
        lines = [l for l in fh.read().splitlines() if l.strip()]
    for i, raw in enumerate(lines, start=1):
        rec = json.loads(raw)
        if rec.get("prev_hash") != prev:
            return {"ok": False, "events": len(lines), "broken_at": i}
        prev = hashlib.sha256(raw).hexdigest()
    return {"ok": True, "events": len(lines), "broken_at": None}


def _cell(v):
    """Spreadsheet-safe cell: text starting with = + - @ (or a tab/CR) is prefixed with ' so Excel and
    Sheets show it as text instead of running it as a formula (CSV injection)."""
    if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + v
    return v


def to_csv(rows: list[dict]) -> str:
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=FIELDS + ["kpis", "detail"], extrasaction="ignore", lineterminator="\n")
    w.writeheader()
    for r in rows:
        row = {**r, "kpis": json.dumps(r.get("kpis", {})), "detail": json.dumps(r.get("detail", {}))}
        w.writerow({k: _cell(v) for k, v in row.items()})
    return buf.getvalue()
