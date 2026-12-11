"""Local persistence for run state and execution tasks, so a restart never loses them.

Runs:  runs/<run_id>/state.json (status, decision, request and the run's public view)
Tasks: logs/tasks.json
Writes are atomic (temp file + rename). Supabase, when configured, is the shared copy; this is the copy
that always exists, including offline demos.
"""
from __future__ import annotations

import json
import os
import re
import tempfile
import threading
from pathlib import Path
from typing import Optional

from src.config import ROOT

RUNS_DIR = ROOT / "runs"
TASKS_PATH = ROOT / "logs" / "tasks.json"
RUN_ID = re.compile(r"^PL-[0-9A-F]{6}$")
STATE_KEYS = ("run_id", "status", "stage", "progress", "created", "finished", "planner", "role", "request",
              "revision", "decision", "error")
_lock = threading.Lock()


def _atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def valid_run_id(run_id: str) -> bool:
    return bool(RUN_ID.match(run_id or ""))


def save_run(st: dict, runs_dir: Optional[Path] = None) -> None:
    runs_dir = runs_dir or RUNS_DIR
    if not valid_run_id(st.get("run_id", "")):
        return
    data = {k: st.get(k) for k in STATE_KEYS}
    if st.get("public") is not None:
        data["public"] = st["public"]
    elif st.get("summary_options") or st.get("summary_scenario"):
        data["summary_options"], data["summary_scenario"] = st.get("summary_options"), st.get("summary_scenario")
    with _lock:
        _atomic_write(runs_dir / st["run_id"] / "state.json", json.dumps(data, default=str))


def _restore(data: dict) -> dict:
    st = {k: data.get(k) for k in STATE_KEYS}
    st["revision"] = int(st.get("revision") or 1)
    pub = data.get("public")
    if pub:
        st["public"], st["public_rev"], st["result"] = pub, st["revision"], pub
    elif data.get("summary_options") or data.get("summary_scenario"):
        st["summary_options"], st["summary_scenario"] = data.get("summary_options"), data.get("summary_scenario")
    return st


def load_run(run_id: str, runs_dir: Optional[Path] = None) -> Optional[dict]:
    runs_dir = runs_dir or RUNS_DIR
    if not valid_run_id(run_id):
        return None
    p = runs_dir / run_id / "state.json"
    if not p.exists():
        return None
    try:
        return _restore(json.loads(p.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return None


def load_recent(limit: int, runs_dir: Optional[Path] = None) -> list[dict]:
    """Newest `limit` runs, returned oldest first (the order the server keeps them in)."""
    runs_dir = runs_dir or RUNS_DIR
    if not runs_dir.exists():
        return []
    states = []
    for p in runs_dir.glob("PL-*/state.json"):
        st = load_run(p.parent.name, runs_dir)
        if st:
            states.append(st)
    states.sort(key=lambda s: s.get("created") or "")
    return states[-limit:]


def save_tasks(tasks: list[dict], path: Optional[Path] = None) -> None:
    path = path or TASKS_PATH
    with _lock:
        _atomic_write(path, json.dumps(tasks, default=str, indent=1))


def load_tasks(path: Optional[Path] = None) -> list[dict]:
    path = path or TASKS_PATH
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
