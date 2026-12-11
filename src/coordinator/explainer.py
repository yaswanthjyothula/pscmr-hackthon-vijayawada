"""Explainer (FR-52, SDD B3.9): rationale per option from solver output and proposal fields only.

The LLM may rephrase the summary in at most 120 words. Every number it writes is checked against the
summary; any mismatch falls back to the template, which is built directly from the same numbers.
"""
from __future__ import annotations

import json

from src.agents.llm_client import LLMClient
from src.coordinator import numbers

SYSTEM = ("You explain supply-chain recovery plans to a planner. Use ONLY numbers that appear in SUMMARY, written "
          "exactly as they appear there (the *_text fields are pre-formatted). At most 120 words. Name the top 3 "
          "actions, their cost and the units they protect, the fill rate against target, the recovery day, the "
          "confidence, and any data warnings. Plain language, no markdown.")
SCHEMA = {"type": "object", "properties": {"explanation": {"type": "string"}},
          "required": ["explanation"], "additionalProperties": False}


def inr(v: float) -> str:
    """Indian grouping: 155000 -> 1,55,000."""
    neg = v < 0
    s = f"{abs(int(round(v)))}"
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        s = ",".join(parts + [tail])
    return ("-" if neg else "") + s


def template(summary: dict) -> str:
    acts = summary["top_actions"]
    main = "; ".join(a["text"] for a in acts[:3]) or "no response actions beyond normal operations"
    rej = summary["rejected_summary"] or "none"
    rec = summary["recovery_text"]
    dq = f" Data warnings: {summary['dq_text']}." if summary.get("dq_text") else ""
    return (f"Option {summary['option']} protects {inr(summary['units_protected'])} units at an extra cost of "
            f"Rs {inr(summary['extra_cost'])}. Main actions: {main}. Fill rate {summary['fill_pct']}% "
            f"(target {summary['target_pct']}%), {rec}. Rejected: {rej}. Confidence {summary['confidence_pct']}%.{dq}")


def explain(summary: dict, llm: LLMClient) -> tuple[str, str, list[str]]:
    """Return (text, source, unsupported_numbers)."""
    tmpl = template(summary)
    if not llm.enabled:
        return tmpl, "template", []
    reply = llm.complete_json(SYSTEM, "SUMMARY: " + json.dumps(summary, default=str), SCHEMA)
    if not reply or not isinstance(reply.get("explanation"), str):
        return tmpl, "template", []
    text = reply["explanation"].strip()
    allowed = numbers.collect_numbers(summary)
    bad = numbers.check(text, allowed)
    if bad or len(text.split()) > 140:
        return tmpl, "template", bad
    return text, "llm", []
