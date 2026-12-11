"""Reusable UI components. Most return an HTML string; render it with render(). Colours come from the CSS
classes in styles.py (which read theme tokens), never from inline colour values."""
from __future__ import annotations

from html import escape
from typing import Iterable, Optional

import streamlit as st

from src.coordinator.explainer import inr

ACTION_LABEL = {
    "PRIORITIZE_DEMAND": "Prioritise demand", "DEFER_DEMAND": "Defer demand", "ALT_SOURCE": "Alternate source",
    "SPLIT_ORDER": "Split order", "EXPEDITE_SUPPLIER": "Expedite supplier", "REALLOCATE_STOCK": "Reallocate stock",
    "RELEASE_SAFETY_STOCK": "Release safety stock", "RESCHEDULE_PRODUCTION": "Reschedule production",
    "EXPEDITE_SHIPMENT": "Expedite shipment", "REROUTE": "Reroute", "TRANSFER": "Transfer between warehouses",
}
AGENT_LABEL = {"demand": "Demand Intelligence", "supplier_risk": "Supplier Risk", "inventory": "Inventory",
               "logistics": "Logistics", "coordinator": "Coordinator"}
RUN_STEPS = ["Validating data", "Running agents", "Resolving conflicts", "Solving options", "Simulating",
             "Writing explanations"]


def render(html: str) -> None:
    st.markdown(html, unsafe_allow_html=True)


# ---------- number formats (every number carries its unit) ----------
def lakh(v: Optional[float], digits: int = 1, sign: bool = False) -> str:
    if v is None:
        return "–"
    s = "+" if sign and v > 0 else ("−" if v < 0 else "")
    return f"{s}₹{abs(v) / 1e5:.{digits}f} lakh"


def rupees(v: Optional[float]) -> str:
    return "–" if v is None else f"₹{inr(v)}"


def units(v: Optional[float], unit: str = "units") -> str:
    return "–" if v is None else f"{inr(v)} {unit}"


def pct(v: Optional[float], digits: int = 0) -> str:
    return "–" if v is None else f"{v * 100:.{digits}f}%"


def days(a: int, b: int) -> str:
    return f"day {a}" if a == b else f"days {a}–{b}"


# ---------- primitives ----------
def badge(text: str, kind: str = "neutral", dot: bool = False) -> str:
    kind = kind if kind in {"ai", "critical", "warning", "success", "info", "accent", "neutral"} else "neutral"
    label = f"AI · {escape(text)}" if kind == "ai" and text != "AI" else escape(text)
    return f'<span class="oc-badge {kind}">{"<span class=dot></span>" if dot else ""}{label}</span>'


def confidence_bar(value: float) -> str:
    p = max(0.0, min(1.0, value))
    low = p < 0.6
    label = f"Low confidence · {p * 100:.0f}%" if low else f"{p * 100:.0f}% confidence"
    return (f'<div class="oc-conf{" low" if low else ""}" role="meter" aria-valuemin="0" aria-valuemax="100" '
            f'aria-valuenow="{p * 100:.0f}" aria-label="{label}"><div class="track"><div class="fill" '
            f'style="width:{p * 100:.0f}%"></div></div><strong>{label}</strong></div>')


def kpi_tile(label: str, value: str, unit: str = "", status: Optional[tuple[str, str]] = None,
             delta: Optional[str] = None, featured: bool = False) -> str:
    """status = (kind, text) with kind in good / bad / warn / neutral; shown as dot + text, never colour alone.
    featured: the one hero tile per row (ink background, white value, orange label)."""
    st_html = ""
    if status:
        kind, text = status
        st_html = f'<span class="status {kind}"><span class="dot"></span>{escape(text)}</span>'
    return (f'<div class="oc-kpi{" featured" if featured else ""}"><span class="label">{escape(label)}</span>'
            f'<span class="value">{escape(str(value))}<span class="unit">{escape(unit)}</span></span>'
            f'{st_html}{f"<span class=delta>{escape(delta)}</span>" if delta else ""}</div>')


def alert_banner(title: str, detail: str = "", kind: str = "critical", tag: Optional[str] = None) -> str:
    """Every banner carries a text label (tag) so status never relies on colour alone."""
    icon = {"critical": "!", "warning": "!", "success": "✓", "info": "i", "ai": "AI"}.get(kind, "i")
    tag = tag or {"critical": "Critical", "warning": "Data warning", "success": "Passed", "info": "Info", "ai": "AI"}.get(kind, "Info")
    return (f'<div class="oc-banner {kind}" role="{"alert" if kind == "critical" else "status"}">'
            f'<span class="icon" aria-hidden="true">{icon}</span><div><div class="lbl">{tag}</div><div class="t">{escape(title)}</div>'
            f'{f"<div class=d>{escape(detail)}</div>" if detail else ""}</div></div>')


def data_warning(text: str) -> str:
    return f'<span class="oc-chip"><b>Data warning:</b> {escape(text)}</span>'


def status_pill(status: str) -> str:
    m = {"DRAFT": ("Draft", "neutral"), "AWAITING_APPROVAL": ("Awaiting approval", "warning"),
         "AWAITING_HEAD": ("Awaiting head approval", "warning"), "APPROVED": ("Approved", "success"),
         "REJECTED": ("Rejected", "critical"), "MODIFIED": ("Modified", "info")}
    label, kind = m.get(status.upper(), (status.title(), "neutral"))
    return badge(label, kind, dot=True)


def empty_state(title: str, text: str = "") -> str:
    return f'<div class="oc-empty"><div class="t">{escape(title)}</div>{escape(text)}</div>'


def run_progress(step_index: int) -> str:
    items = []
    for i, s in enumerate(RUN_STEPS):
        if i < step_index:
            items.append(f'<li class="done">✓ {s}</li>')
        elif i == step_index:
            items.append(f'<li class="cur" aria-current="step">● {s}</li>')
        else:
            items.append(f'<li class="next">○ {s}</li>')
    return f'<ol class="oc-steps" aria-label="Run progress">{"".join(items)}</ol>'


def table(headers: list[str], rows: Iterable[list[str]], right: Iterable[int] = (), best: Optional[dict] = None,
          raw: bool = False) -> str:
    """Plain HTML table (st.dataframe draws on a canvas that CSS cannot theme). best = {(row, col): True}."""
    right = set(right)
    best = best or {}
    th = "".join(f'<th scope="col" class="{"r" if i in right else ""}">{escape(h)}</th>' for i, h in enumerate(headers))
    body = []
    for ri, r in enumerate(rows):
        tds = []
        for ci, c in enumerate(r):
            cls = " ".join(x for x in ("r" if ci in right else "", "best" if best.get((ri, ci)) else "") if x)
            tds.append(f'<td class="{cls}">{c if raw else escape(str(c))}</td>')
        body.append(f"<tr>{''.join(tds)}</tr>")
    return f'<div class="oc-table-wrap"><table class="oc-table"><thead><tr>{th}</tr></thead><tbody>{"".join(body)}</tbody></table></div>'


# ---------- composite cards ----------
def agent_card(p: dict) -> str:
    agent = AGENT_LABEL.get(p["agent"], p["agent"])
    route = " → ".join(escape(n) for n in (p.get("from_node"), p.get("to_node")) if n) or "network-wide"
    flags = "".join(data_warning(f) for f in p.get("dq_flags", []))
    assumptions = "; ".join(p.get("assumptions", []))
    return f"""<div class="oc-card ai">
  <div class="hd"><h4>{escape(agent)}</h4>{badge("AI", "ai")}</div>
  <div><strong>{escape(ACTION_LABEL.get(p["action"], p["action"]))}</strong>
    <div class="sub"><span class="oc-mono">{escape(p["proposal_id"])}</span> · {escape(p["sku"])} · {route}</div></div>
  <dl class="oc-facts">
    <div><dt>Quantity</dt><dd>{units(p["qty"])}</dd></div>
    <div><dt>When</dt><dd>{days(p["start_day"], p["end_day"]).capitalize()}</dd></div>
    <div><dt>Est. cost</dt><dd>{rupees(p["est_cost"]) if p["est_cost"] else "₹0"}</dd></div>
    <div><dt>Units protected</dt><dd>{units(p["est_units_protected"])}</dd></div>
  </dl>
  {confidence_bar(p["confidence"])}
  <div class="rat">{escape(p["rationale"])}</div>
  {f'<div class="cap">Assumes: {escape(assumptions)}</div>' if assumptions else ""}
  {f"<div>{flags}</div>" if flags else ""}
</div>"""


def plan_option_card(o: dict, recommended: bool = False, disruption_start: Optional[int] = None,
                     no_action_cost: Optional[float] = None) -> str:
    k = o["kpis"]
    if k.get("recovery_time") is not None and disruption_start is not None:
        rec = f"Day {disruption_start + k['recovery_time']}"
    elif disruption_start is None:
        rec = "No disruption"
    else:
        rec = "Not within 42 days"
    stale = [f for f in o.get("dq_flags", []) if f.startswith("DQ-06")]
    chips = "".join(data_warning(f"relies on stale inventory ({f.split(':')[-1]})") for f in stale)
    other = [f for f in o.get("dq_flags", []) if not f.startswith("DQ-06")]
    chips += "".join(data_warning(f) for f in other)
    head = badge("Above planner limit · needs head", "warning") if o.get("needs_head_approval") else ""
    viol = badge(f"{len(o['violations'])} constraint violations", "critical") if o.get("violations") else ""
    return f"""<div class="oc-card{" rec" if recommended else ""}">
  <div class="hd"><h4>Option {o["option"]} · {escape(o["label"])}</h4>
    <span>{badge("Recommended", "accent") if recommended else ""} {badge("AI", "ai")}</span></div>
  <dl class="oc-facts">
    <div><dt>Extra cost vs no action</dt><dd class="big">{lakh(o["extra_cost_inr"], 1, True)}</dd></div>
    <div><dt>Fill rate</dt><dd class="big">{pct(k["fill_rate"], 1)}</dd></div>
    <div><dt>Total landed cost</dt><dd>{lakh(k["total_landed_cost"])}</dd></div>
    <div><dt>Backorders</dt><dd>{units(k["backorders"], "unit-days")}</dd></div>
    <div><dt>Key-account fill</dt><dd>{pct(k["fill_rate_key"], 1)}</dd></div>
    <div><dt>Recovery</dt><dd>{rec}</dd></div>
  </dl>
  {confidence_bar(o["confidence"])}
  <details class="oc-rat"><summary><span class="rat clamp">{escape(o["rationale"])}</span><span class="more"><span class="o">Read full rationale</span><span class="c">Show less</span></span></summary></details>
  <div class="cap">{"Written by the LLM; every number checked against solver output" if o.get("rationale_source") == "llm" else "Template explanation built from solver output"}</div>
  {f"<div>{head} {viol}</div>" if head or viol else ""}
  {f"<div>{chips}</div>" if chips else ""}
</div>"""


def approval_bar(option_id: str, disabled: bool = False, approve_label: str = "Approve") -> Optional[str]:
    """Approve (ink solid, navy hover), Modify (white, ink border), Reject (white, orange border and text).
    Styled through the keyed containers st-key-btn-*; returns the clicked action or None."""
    c1, c2, c3 = st.columns([1.5, 1, 1], gap="small")
    clicked = None
    with c1.container(key=f"btn-approve-{option_id}"):
        if st.button(approve_label, key=f"approve-{option_id}", disabled=disabled, width="stretch"):
            clicked = "approve"
    with c2.container(key=f"btn-modify-{option_id}"):
        if st.button("Modify", key=f"modify-{option_id}", disabled=disabled, width="stretch"):
            clicked = "modify"
    with c3.container(key=f"btn-reject-{option_id}"):
        if st.button("Reject", key=f"reject-{option_id}", disabled=disabled, width="stretch"):
            clicked = "reject"
    return clicked
