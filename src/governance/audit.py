"""Append-only audit log (FR-43..FR-46, governance G-01..G-06).

One JSON object per line in logs/audit_log.jsonl. Events are only ever appended; there is no update or
delete function. Each event carries the config and data hashes so any decision can be replayed. Each line
also carries the SHA-256 of the previous line, so editing or removing a past line breaks the chain and
`verify()` reports where.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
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


def append(event: str, planner: str, path: Path = LOG_PATH, **fields) -> dict:
    ev = AuditEvent(ts=datetime.now(timezone.utc).isoformat(timespec="seconds"), planner=planner, event=event, **fields)
    with _LOCK:
        path.parent.mkdir(parents=True, exist_ok=True)
        rec = ev.model_dump()
        rec["prev_hash"] = _last_hash(path)
        line = json.dumps(rec, sort_keys=True, default=str)
        with open(path, "a", encoding="utf-8", newline="\n") as fh:
            fh.write(line + "\n")
    return rec


def read(path: Path = LOG_PATH, run_id: str | None = None) -> list[dict]:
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


def verify(path: Path = LOG_PATH) -> dict:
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


def to_csv(rows: list[dict]) -> str:
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=FIELDS + ["kpis", "detail"], extrasaction="ignore", lineterminator="\n")
    w.writeheader()
    for r in rows:
        w.writerow({**r, "kpis": json.dumps(r.get("kpis", {})), "detail": json.dumps(r.get("detail", {}))})
    return buf.getvalue()
