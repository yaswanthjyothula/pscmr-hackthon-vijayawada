"""Number-checker (FM-01, FR-52, AC-10): every number in LLM text must exist in the tool/solver data."""
from __future__ import annotations

import re

_NUM = re.compile(r"(?<![A-Za-z])(\d[\d,]*(?:\.\d+)?)(\s*(?:lakh|lakhs|%))?", re.IGNORECASE)
_ID = re.compile(r"\b(?:[A-Z]{1,3}-?\d+|FG-[AB]|COMP-1|DC\d|SC-\d)\b")


def collect_numbers(obj) -> set[float]:
    """All numeric values in a nested structure, plus numbers inside its strings."""
    out: set[float] = set()

    def walk(o):
        if isinstance(o, bool):
            return
        if isinstance(o, (int, float)):
            out.add(float(o))
        elif isinstance(o, str):
            for n, _ in extract(o):
                out.add(n)
        elif isinstance(o, dict):
            for v in o.values():
                walk(v)
        elif isinstance(o, (list, tuple, set)):
            for v in o:
                walk(v)

    walk(obj)
    return out


def extract(text: str) -> list[tuple[float, str]]:
    """Numbers in text with their unit suffix. Node and SKU ids (S1, DC3, FG-A) are not numbers."""
    clean = _ID.sub(" ", text)
    found = []
    for m in _NUM.finditer(clean):
        raw = m.group(1).replace(",", "")
        try:
            found.append((float(raw), (m.group(2) or "").strip().lower()))
        except ValueError:
            continue
    return found


def _match(n: float, unit: str, allowed: set[float]) -> bool:
    cands = [n]
    if unit.startswith("lakh"):
        cands = [n * 100000]
    elif unit == "%":
        cands = [n, n / 100]
    for c in cands:
        for a in allowed:
            tol = max(1.0, abs(a) * 0.005) if abs(a) >= 1 else 0.005
            if unit.startswith("lakh"):
                tol = max(tol, 0.051 * 100000)  # one decimal place in lakh
            if unit == "%" and abs(a) <= 1:
                tol = 0.0051
            if abs(c - a) <= tol:
                return True
    return False


def check(text: str, allowed: set[float]) -> list[str]:
    """Return the numbers in text that are not supported by the allowed set (empty list = pass)."""
    bad = []
    for n, unit in extract(text):
        if not _match(n, unit, allowed):
            bad.append(f"{n:g}{(' ' + unit) if unit else ''}")
    return bad
