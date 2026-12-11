"""BaseAgent: read the permitted data slice, call tools, let the LLM choose and justify, validate.

Every specialist follows the same loop (SDD B2):
 1 tools compute candidate actions with all numbers (qty, cost, units protected)
 2 the LLM (if available) picks up to N candidates by id and writes a rationale; it cannot change numbers
 3 rationale numbers are checked against the candidate's tool values; mismatches fall back to the template
 4 confidence rules are applied and each proposal is validated against the shared Proposal schema
"""
from __future__ import annotations

import json
import time

from pydantic import ValidationError

from src.agents.llm_client import LLMClient
from src.coordinator import numbers
from src.schemas import ALLOWED_ACTIONS, AgentContext, AgentResult, Proposal

SYSTEM_TMPL = (
    "You are the {agent_name} for a supply-chain recovery system. You never calculate numbers. "
    "Use ONLY the numbers in TOOL_RESULTS and CANDIDATES. Choose up to {n} candidates from CANDIDATES that "
    "best reduce shortage at lowest cost, and justify each in at most 300 characters. Refer to days as "
    "'day N'. Every number you write must appear in that candidate or in TOOL_RESULTS. If data warnings "
    "affect a candidate, say so and lower confidence."
)

SELECTION_SCHEMA = {
    "type": "object",
    "properties": {
        "selected": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "candidate_id": {"type": "string"},
                    "rationale": {"type": "string"},
                    "confidence": {"type": "number"},
                },
                "required": ["candidate_id", "rationale", "confidence"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["selected"],
    "additionalProperties": False,
}


class DataView:
    """Read-only view of the network exposing only the attributes an agent may read (FR-23, NFR-12)."""

    def __init__(self, net, allowed: set[str]):
        object.__setattr__(self, "_net", net)
        object.__setattr__(self, "_allowed", frozenset(allowed))

    def __getattr__(self, name):
        if name not in self._allowed:
            raise PermissionError(f"agent may not read '{name}'")
        return getattr(self._net, name)

    def __setattr__(self, name, value):
        raise PermissionError("agents have read-only data access")


class BaseAgent:
    name: str = "base"
    display: str = "Agent"
    prefix: str = "XX"
    reads: set[str] = set()

    def __init__(self, cfg: dict):
        self.cfg = cfg
        self.conf_cfg = cfg["confidence"]
        self.max_n = int(cfg["agents"]["max_proposals"])

    # --- to implement --------------------------------------------------------
    def tools(self, view: DataView, ctx: AgentContext) -> dict:
        raise NotImplementedError

    def candidates(self, view: DataView, ctx: AgentContext, tr: dict) -> list[dict]:
        """Return candidate proposals (dicts with every Proposal field, plus 'score' for rule ranking)."""
        raise NotImplementedError

    # --- shared loop ----------------------------------------------------------
    def run(self, net, ctx: AgentContext, llm: LLMClient) -> AgentResult:
        t0 = time.perf_counter()
        view = DataView(net, self.reads)
        tr = self.tools(view, ctx)
        cands = self.candidates(view, ctx, tr)
        for i, c in enumerate(cands, start=1):
            c["candidate_id"] = f"{self.prefix}-C{i}"
        corrections: list[str] = []
        used_llm = False
        chosen: list[tuple[dict, str | None, float | None]] = []
        if cands and llm.enabled:
            reply = llm.complete_json(
                SYSTEM_TMPL.format(agent_name=self.display, n=self.max_n),
                self._user_prompt(ctx, tr, cands),
                SELECTION_SCHEMA,
            )
            if reply is not None:
                used_llm = True
                by_id = {c["candidate_id"]: c for c in cands}
                for sel in reply.get("selected", [])[: self.max_n]:
                    c = by_id.get(str(sel.get("candidate_id")))
                    if c is None or any(c is x[0] for x in chosen):
                        corrections.append(f"ignored unknown or repeated candidate {sel.get('candidate_id')}")
                        continue
                    text = str(sel.get("rationale", ""))[:400]
                    allowed = numbers.collect_numbers({k: v for k, v in c.items() if k != "rationale"}) | \
                        numbers.collect_numbers(tr)
                    bad = numbers.check(text, allowed)
                    if bad:
                        corrections.append(f"{c['candidate_id']}: rationale numbers {bad} not in tool output; template used")
                        text = None
                    conf = sel.get("confidence")
                    conf = float(conf) if isinstance(conf, (int, float)) else None
                    chosen.append((c, text, conf))
        if not chosen:
            ranked = sorted(cands, key=lambda c: -c.get("score", 0.0))[: self.max_n]
            chosen = [(c, None, None) for c in ranked]

        proposals: list[Proposal] = []
        rejected: list[str] = []
        for n, (c, text, conf) in enumerate(chosen, start=1):
            data = {k: v for k, v in c.items() if k in Proposal.model_fields}
            data["proposal_id"] = f"{self.prefix}-{n:03d}"
            data["agent"] = self.name
            if text:
                data["rationale"] = text
            data["confidence"] = self._confidence(conf if conf is not None else c["confidence"], c)
            try:
                p = Proposal(**data)
                if p.action not in ALLOWED_ACTIONS[self.name]:
                    raise ValueError(f"action {p.action} not permitted for {self.name}")
                proposals.append(p)
            except (ValidationError, ValueError) as exc:
                rejected.append(f"{data.get('proposal_id')}: {str(exc).splitlines()[0]}")
        return AgentResult(agent=self.name, proposals=proposals, tool_results=tr, used_llm=used_llm,
                           corrections=corrections, rejected_outputs=rejected,
                           runtime_s=round(time.perf_counter() - t0, 3))

    def _confidence(self, value: float, cand: dict) -> float:
        """SDD B2.6: -0.15 per data warning used, -0.10 for an alternate supplier below 0.9 reliability, cap 0.95."""
        c = max(0.0, min(1.0, float(value)))
        c -= self.conf_cfg["dq_penalty"] * len(cand.get("dq_flags", []))
        if cand.get("_reliability") is not None and cand["_reliability"] < self.conf_cfg["reliability_threshold"]:
            c -= self.conf_cfg["low_reliability_penalty"]
        return round(max(0.05, min(self.conf_cfg["cap"], c)), 2)

    def _user_prompt(self, ctx: AgentContext, tr: dict, cands: list[dict]) -> str:
        sc = ctx.scenario
        summary = {"scenario": sc.id, "name": sc.name, "description": sc.description,
                   "shortage": ctx.shortage_summary.model_dump()}
        slim = [{k: v for k, v in c.items() if not k.startswith("_") and k != "score"} for c in cands]
        return (f"SCENARIO: {json.dumps(summary)}\n"
                f"TOOL_RESULTS: {json.dumps(tr, default=str)[:12000]}\n"
                f"DATA_WARNINGS: {json.dumps([w.model_dump() for w in ctx.dq_warnings])}\n"
                f"ALLOWED_ACTIONS: {ALLOWED_ACTIONS[self.name]}\n"
                f"CANDIDATES: {json.dumps(slim, default=str)}")
