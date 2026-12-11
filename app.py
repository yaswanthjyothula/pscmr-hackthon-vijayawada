"""OpenChAIn Streamlit front end (second UI over the same pipeline as the FastAPI/React app).

Run:  streamlit run app.py
Visual layer only: every number shown here comes from src.pipeline (tools, solver, simulator).
"""
from __future__ import annotations

import time
from html import escape

import plotly.graph_objects as go
import streamlit as st

st.set_page_config(page_title="OpenChAIn · Disruption response", layout="wide", initial_sidebar_state="expanded")

if "dark" not in st.session_state:
    st.session_state["dark"] = False
DARK = st.session_state["dark"]

from src.ui.styles import inject_css  # noqa: E402
from src.ui.theme import add_disruption_band, apply_plotly_theme, method_colors, METHOD_DASH, METHOD_WIDTH, tokens  # noqa: E402

inject_css(DARK)
apply_plotly_theme(DARK)

from src import pipeline  # noqa: E402
from src.data.generate_data import ensure_dataset  # noqa: E402
from src.data.loader import custom_scenario, load_scenarios  # noqa: E402
from src.governance import audit  # noqa: E402
from api import auth as _auth  # noqa: E402  (loads .env; tells production from local demo)

# This planner-only front end has no sign-in: names are typed, not verified. It must never take real
# decisions, so a production instance refuses to start. Real users use the web app, which enforces sign-in.
if _auth.production():
    st.error("This demo front end is disabled in production because it has no sign-in. "
             "Use the OpenChAIn web app, where every decision is tied to a signed-in account.")
    st.stop()
from src.schemas import Limits  # noqa: E402
from src.sim import kpis as kpi_mod  # noqa: E402
from src.ui import components as C  # noqa: E402
from src.ui.layout import page_header, section, wordmark  # noqa: E402

TOK = tokens(DARK)
MC = method_colors(DARK)


# ---------------------------------------------------------------- sidebar
@st.cache_data(show_spinner=False)
def scenario_list(seed: int) -> list[dict]:
    return [s.model_dump() for s in load_scenarios(ensure_dataset(seed))]


with st.sidebar:
    wordmark()
    st.divider()
    seed = st.number_input("Seed", min_value=1, max_value=9999, value=42, step=1,
                           help="Same seed and settings give identical data, plans and KPIs.")
    scens = scenario_list(int(seed))
    ids = [s["id"] for s in scens] + ["CUSTOM"]
    names = {s["id"]: f"{s['id']} · {s['name']}" for s in scens} | {"CUSTOM": "Custom disruption"}
    scen_id = st.selectbox("Scenario", ids, index=ids.index("SC-1") if "SC-1" in ids else 0, format_func=names.get)
    custom = None
    if scen_id == "CUSTOM":
        with st.expander("Custom disruption", expanded=True):
            sup = st.selectbox("Supplier", ["S1", "S2", "S3"])
            start = st.slider("Start day", 1, 30, 10)
            dur = st.slider("Duration (days)", 1, 14, 7)
            shock = st.slider("Demand shock (%)", -30, 50, 0, step=5)
            s2cap = st.slider("S2 capacity (×)", 0.25, 1.0, 1.0, step=0.25)
        custom = dict(supplier=sup, start_day=start, duration=dur, demand_shock_pct=shock, s2_capacity_factor=s2cap)
    budget = st.number_input("Expedite budget cap (₹ lakh, 0 = none)", min_value=0.0, max_value=100.0, value=0.0, step=0.5)
    llm_on = st.toggle("LLM explanations", value=False,
                       help="Off: template explanations. The LLM never computes numbers.")
    planner = st.text_input("Planner name", value="Ananya Rao", max_chars=60)
    run_clicked = st.button("Run analysis", width="stretch", type="primary")
    st.divider()
    st.toggle("Dark mode", key="dark")
    st.markdown('<div class="oc-side-note">Recommendations only. Nothing is written to ERP or any external system.</div>',
                unsafe_allow_html=True)


# ---------------------------------------------------------------- run
def limits_from(b: float) -> Limits:
    return Limits(expedite_budget_inr=b * 1e5 if b else None)


if run_clicked:
    if not planner.strip():
        st.sidebar.error("Enter a planner name before running.")
    else:
        holder = st.empty()
        step = {"i": 0}
        order = ["Validating", "Running agents", "Resolving conflicts", "Simulating", "Writing explanations"]

        def progress(name: str, pct: float) -> None:
            for i, key in enumerate(order):
                if name.startswith(key):
                    step["i"] = {0: 0, 1: 1, 2: 2, 3: 4, 4: 5}[i]
            if name.startswith("Resolving"):
                step["i"] = 3
            holder.markdown(C.run_progress(step["i"]), unsafe_allow_html=True)

        try:
            scenario = custom_scenario(**custom) if custom else scen_id
            res = pipeline.run_full(int(seed), scenario, llm_on=llm_on, limits=limits_from(budget), progress=progress,
                                    save=False)
            audit.append("RUN_COMPLETED", planner.strip(), role="Supply chain planner", run_id=res["run_id"],
                         scenario=res["scenario"]["id"], seed=int(seed), config_hash=res["config_hash"],
                         data_hash=res["data_hash"], detail={"ui": "streamlit", "llm": llm_on})
            st.session_state["res"] = res
            st.session_state["status"] = "AWAITING_APPROVAL"
            st.session_state["decision"] = None
            st.session_state["revision"] = 1
            holder.empty()
        except Exception as exc:  # surfaced as a critical banner, never a stack trace
            holder.empty()
            st.session_state["error"] = str(exc)

if st.session_state.get("error"):
    C.render(C.alert_banner("The run could not finish", st.session_state.pop("error"), "critical"))

res: dict | None = st.session_state.get("res")
if res is None:
    page_header("Control tower", "VoltEdge Appliances · ceiling-fan supply chain · 42-day horizon")
    C.render(C.empty_state("No analysis yet", "Choose a scenario in the sidebar and select Run analysis. "
                                              "A run takes about 5 seconds."))
    st.stop()

net = res["_net"]
coord = res["_coord"]
base = res.get("_baselines") or {}
sc = res["scenario"]
dis = sc["disruptions"][0] if sc["disruptions"] else None
short = res["shortage"]
options = res["options"]
rec_opt = next((o["option"] for o in options if o["option"] == "C" and not o["violations"]),
               next((o["option"] for o in options if not o["violations"]), None))


def day_axis(fig: go.Figure, title: str) -> go.Figure:
    fig.update_xaxes(title_text="Day of horizon (day 0 = " + net.day_label(0) + ")", dtick=7)
    fig.update_yaxes(title_text=title)
    if dis:
        add_disruption_band(fig, dis["start_day"], dis["end_day"], f"{dis['supplier_id']} shut", DARK)
    return fig


def series_by_method() -> dict[str, dict]:
    out = {"No action": pipeline.series(coord.no_action_sim, net)}
    if base:
        out["Reorder rule"] = pipeline.series(base["reorder"]["sim"], net)
        out["Optimization only"] = pipeline.series(base["opt_only"]["sim"], net)
    if rec_opt and rec_opt in coord.sims:
        out["OpenChAIn"] = pipeline.series(coord.sims[rec_opt], net)
    return out


def line_chart(metric: str, ytitle: str) -> go.Figure:
    fig = go.Figure()
    for name, s in series_by_method().items():
        fig.add_trace(go.Scatter(x=s["day"], y=s[metric], name=name, mode="lines",
                                 line=dict(color=MC[name], width=METHOD_WIDTH[name], dash=METHOD_DASH[name]),
                                 hovertemplate=f"{name}<br>Day %{{x}}: %{{y:,.0f}} units<extra></extra>"))
    return day_axis(fig, ytitle)


# ---------------------------------------------------------------- header + tabs
status = st.session_state.get("status", "AWAITING_APPROVAL")
page_header(sc["name"], f"Run {res['run_id']} · seed {res['seed']} · {sc['description']}", eyebrow="Disruption response")
C.render(f'<div style="margin:-4px 0 12px 0">{C.status_pill(status)} '
         f'{C.badge("LLM explanations" if res["llm"].get("enabled") else "Template explanations", "neutral")}</div>')

t_over, t_agents, t_plans, t_cmp, t_dq, t_audit = st.tabs(
    ["Overview", "Agents", "Plan options", "Compare", "Data quality", "Audit"], key="tab", on_change="rerun")

# ---------------------------------------------------------------- overview
with t_over:
    if dis:
        first = min((p for p in short["plants"] if p["stockout_day"] is not None), key=lambda p: p["stockout_day"], default=None)
        detail = (f"{dis['supplier_id']} at {int(dis['capacity_factor'] * 100)}% capacity on "
                  f"{C.days(dis['start_day'], dis['end_day'])} ({net.day_label(dis['start_day'])} – {net.day_label(dis['end_day'])}). ")
        if first:
            detail += f"First plant stockout: {first['plant']} on day {first['stockout_day']}. "
        detail += f"Projected shortfall {C.units(short['total_shortfall_units'], 'coils')} without action."
        C.render(C.alert_banner(f"Critical supplier disruption: {dis['supplier_id']}", detail, "critical"))
    else:
        C.render(C.alert_banner("No supplier disruption in this scenario", "Normal operations baseline.", "success"))
    if res["dq_issues"]:
        C.render(C.alert_banner(f"{len(res['dq_issues'])} data-quality warnings",
                                "Recommendations that use flagged data carry lower confidence. See the Data quality tab.",
                                "warning"))

    na = kpi_mod.compute(coord.no_action_sim)
    k1, k2, k3, k4 = st.columns(4)
    k1.markdown(C.kpi_tile("Shortfall without action", f"{short['total_shortfall_units']:,}", "coils",
                           ("bad", "At risk") if short["total_shortfall_units"] else ("good", "Covered"), featured=True),
                unsafe_allow_html=True)
    k2.markdown(C.kpi_tile("Fill rate if no action", f"{na.fill_rate * 100:.1f}", "%",
                           ("bad", "Below 92% target") if na.fill_rate < 0.92 else ("good", "On target")), unsafe_allow_html=True)
    k3.markdown(C.kpi_tile("Replacement need", f"{short['replacement_need_units']:,}", "coils", ("neutral", "From S2, S3"),
                           delta=f"P1 {short['replacement_by_plant'].get('P1', 0):,} · P2 {short['replacement_by_plant'].get('P2', 0):,} coils"),
                unsafe_allow_html=True)
    k4.markdown(C.kpi_tile("Run time", f"{res['runtime_s']:.1f}", "s", ("neutral", "Agents + solver + simulation")),
                unsafe_allow_html=True)

    st.write("")
    left, right = st.columns([3, 2])
    with left:
        fig = line_chart("backlog", "Backlog (units)")
        fig.update_layout(title="Backlog over time", height=380)
        st.plotly_chart(fig, width="stretch", theme=None, config={"displayModeBar": False})
    with right:
        rows = [[p["plant"], f"{p['cover_days']:.1f} days", f"Day {p['stockout_day']}" if p["stockout_day"] is not None else "No stockout",
                 C.units(p["shortfall_units"], "coils")] for p in short["plants"]]
        st.markdown("#### Plant exposure")
        C.render(C.table(["Plant", "Coil cover", "Stockout", "Shortfall"], rows, right=[1, 3]))
        st.caption(" ".join(short["assumptions"]))

# ---------------------------------------------------------------- agents
with t_agents:
    st.markdown("#### Agent proposals")
    st.caption("Agents only propose. The coordinator turns proposals into candidate actions; the solver sizes them.")
    for ag in res["agents"]:
        props = ag["proposals"]
        st.markdown(f"##### {C.AGENT_LABEL.get(ag['agent'], ag['agent'])} · {len(props)} proposals")
        if not props:
            C.render(C.empty_state("No proposals", "This agent saw nothing to act on."))
            continue
        cols = st.columns(3)
        for i, p in enumerate(props):
            cols[i % 3].markdown(C.agent_card(p), unsafe_allow_html=True)
    st.markdown("#### Conflicts resolved")
    if res["conflicts"]:
        C.render(C.table(["ID", "Rule", "Proposals", "Resolution"],
                         [[c["conflict_id"], f"{c['rule']} · {c['title']}", ", ".join(c["proposal_ids"]), c["resolution"]]
                          for c in res["conflicts"]]))
    else:
        C.render(C.empty_state("No conflicts", "Proposals did not overlap."))

# ---------------------------------------------------------------- plan options
with t_plans:
    st.caption(res.get("option_rule_text", ""))
    na_cost = kpi_mod.compute(coord.no_action_sim).total_landed_cost
    cols = st.columns(len(options))
    decided = status in {"APPROVED", "REJECTED", "AWAITING_HEAD"}
    for col, o in zip(cols, options):
        with col:
            C.render(C.plan_option_card(o, recommended=o["option"] == rec_opt,
                                        disruption_start=dis["start_day"] if dis else None))
            if o["violations"]:
                C.render(C.alert_banner("Cannot be approved", "; ".join(v if isinstance(v, str) else str(v) for v in o["violations"])[:300], "critical"))
            act = C.approval_bar(o["option"], disabled=decided or bool(o["violations"]),
                                 approve_label="Send to head" if o["needs_head_approval"] else "Approve")
            if act:
                st.session_state["pending"] = (act, o["option"])

    pend = st.session_state.get("pending")
    if pend and not decided:
        act, oid = pend
        opt = next(o for o in options if o["option"] == oid)
        with st.form("decision-form"):
            st.markdown(f"#### {act.title()} option {oid}")
            if act == "approve":
                st.write("Approving creates execution tasks for procurement, logistics, warehouse and plant teams. "
                         "Nothing is sent to ERP." if not opt["needs_head_approval"] else
                         f"Extra cost {C.lakh(opt['extra_cost_inr'])} is above the planner limit, so the plan goes to the "
                         "supply chain head before any task is created.")
                note = st.text_input("Note (optional)")
            elif act == "reject":
                note = st.text_input("Reason (required)")
            else:
                new_b = st.number_input("New expedite budget cap (₹ lakh)", 0.0, 100.0, float(budget), 0.5)
                excl = st.multiselect("Exclude suppliers", ["S2", "S3"])
                note = st.text_input("Note (optional)")
            c1, c2 = st.columns(2)
            with c1.container(key=f"btn-confirm-{act}"):
                ok = st.form_submit_button("Confirm", width="stretch")
            with c2.container(key="btn-modify-cancel"):
                cancel = st.form_submit_button("Cancel", width="stretch")
        if cancel:
            st.session_state.pop("pending", None)
            st.rerun()
        if ok:
            if act == "reject" and not note.strip():
                C.render(C.alert_banner("A reason is required to reject a plan", "", "critical"))
            else:
                common = dict(role="Supply chain planner", run_id=res["run_id"], scenario=sc["id"], seed=res["seed"],
                              option_id=oid, config_hash=res["config_hash"], data_hash=res["data_hash"])
                if act == "modify":
                    rev = st.session_state.get("revision", 1) + 1
                    lim = Limits(expedite_budget_inr=new_b * 1e5 if new_b else None, excluded_suppliers=excl)
                    st.session_state["res"] = pipeline.rerun_coordinator(res, lim, rev, llm_on=llm_on)
                    st.session_state["revision"] = rev
                    audit.append("PLAN_MODIFIED", planner, decision="MODIFY", reason=note, **common,
                                 detail={"revision": rev, "limits": lim.model_dump(), "ui": "streamlit"})
                else:
                    if act == "reject":
                        new_status, event = "REJECTED", "PLAN_REJECTED"
                    elif opt["needs_head_approval"]:
                        new_status, event = "AWAITING_HEAD", "PLAN_SENT_FOR_HEAD_APPROVAL"
                    else:
                        new_status, event = "APPROVED", "PLAN_APPROVED"
                    audit.append(event, planner, decision=act.upper(), reason=note, **common,
                                 kpis={"fill_rate": opt["kpis"]["fill_rate"], "backorders": opt["kpis"]["backorders"],
                                       "extra_cost_inr": opt["extra_cost_inr"], "confidence": opt["confidence"]},
                                 detail={"plan_id": opt["plan"]["plan_id"], "ui": "streamlit"})
                    st.session_state["status"] = new_status
                    st.session_state["decision"] = (act, oid, note)
                st.session_state.pop("pending", None)
                st.rerun()
    if st.session_state.get("decision"):
        act, oid, note = st.session_state["decision"]
        kind = {"APPROVED": "success", "REJECTED": "critical", "AWAITING_HEAD": "warning"}.get(status, "info")
        C.render(C.alert_banner(f"Option {oid}: {status.replace('_', ' ').capitalize()}",
                                f"by {planner}{' · ' + note if note else ''}. Logged to the audit trail.", kind,
                                {"APPROVED": "Approved", "REJECTED": "Rejected", "AWAITING_HEAD": "Awaiting approval"}.get(status)))

    st.write("")
    t = tokens(DARK)
    fig = go.Figure()
    for o in options:
        is_rec = o["option"] == rec_opt
        fig.add_trace(go.Scatter(
            x=[o["extra_cost_inr"] / 1e5], y=[o["kpis"]["fill_rate"] * 100], mode="markers+text",
            name=f"Option {o['option']}" + (" (Recommended)" if is_rec else ""),
            text=[f"{o['option']}" + (" · Recommended" if is_rec else "")], textposition="top center",
            textfont=dict(color=t["text"]),
            marker=dict(size=20 if is_rec else 13, color=MC["OpenChAIn"], line=dict(width=2, color=t["surface"])),
            hovertemplate=f"Option {o['option']}<br>Extra cost ₹%{{x:.1f}} lakh<br>Fill rate %{{y:.1f}}%<extra></extra>"))
    xs = [o["extra_cost_inr"] / 1e5 for o in options]
    pad = max(1.0, (max(xs) - min(xs)) * 0.12)
    fig.update_layout(title="Service vs extra cost", height=360, showlegend=False)
    fig.update_xaxes(range=[min(xs) - pad, max(xs) + pad])
    ys = [o["kpis"]["fill_rate"] * 100 for o in options] + ([base[k]["kpis"].fill_rate * 100 for k in ("opt_only", "reorder")] if base else [])
    fig.update_yaxes(range=[max(0, min(ys) - 6), min(104, max(ys) + 6)])
    fig.update_xaxes(title_text="Extra cost vs no action (₹ lakh)")
    fig.update_yaxes(title_text="Fill rate (%)")
    if base:
        for name, key in (("Optimization only", "opt_only"), ("Reorder rule", "reorder")):
            fr = base[key]["kpis"].fill_rate * 100
            fig.add_hline(y=fr, line=dict(color=MC[name], dash="dash" if name == "Reorder rule" else "dot", width=2),
                          annotation_text=f"{name} {fr:.1f}%", annotation_position="bottom right",
                          annotation_font=dict(color=t["text_2"]))
    st.plotly_chart(fig, width="stretch", theme=None, config={"displayModeBar": False})

# ---------------------------------------------------------------- compare
with t_cmp:
    rows_k = {}
    if base:
        rows_k["Reorder rule"] = base["reorder"]["kpis"]
        rows_k["Optimization only"] = base["opt_only"]["kpis"]
    oc = next((o for o in options if o["option"] == rec_opt), None)
    metrics = [("Fill rate", "fill_rate", lambda v: C.pct(v, 1), max),
               ("Key-account fill", "fill_rate_key", lambda v: C.pct(v, 1), max),
               ("Backorders", "backorders", lambda v: C.units(v, "unit-days"), min),
               ("Total landed cost", "total_landed_cost", lambda v: C.lakh(v), min),
               ("Lost sales", "lost_sales_units", lambda v: C.units(v), min),
               ("Inventory days", "inventory_days", lambda v: f"{v:.1f} days", None),
               ("Constraint violations", "constraint_violations", lambda v: f"{v:.0f}", min),
               ("Runtime", "runtime_s", lambda v: f"{v:.2f} s", None)]
    cols_names = list(rows_k) + ([f"OpenChAIn option {rec_opt}"] if oc else [])
    vals = {n: (k.model_dump() if hasattr(k, "model_dump") else vars(k)) for n, k in rows_k.items()}
    if oc:
        vals[f"OpenChAIn option {rec_opt}"] = oc["kpis"]
    body, best = [], {}
    for ri, (label, key, fmt, pick) in enumerate(metrics):
        nums = [vals[n][key] for n in cols_names]
        body.append([label] + [fmt(v) for v in nums])
        if pick and len(set(nums)) > 1:
            b = pick(nums)
            for ci, v in enumerate(nums):
                if v == b:
                    best[(ri, ci + 1)] = True
    st.markdown("#### KPI comparison · this run")
    C.render(C.table(["KPI"] + cols_names, body, right=range(1, len(cols_names) + 1), best=best))
    st.caption("Best value per row in bold green. Recovery time and 20-seed results are in README / results/summary.json.")
    st.write("")
    a, b = st.columns(2)
    with a:
        fig = line_chart("dc_inventory", "Warehouse stock (units)")
        fig.update_layout(title="Warehouse inventory over time", height=360)
        st.plotly_chart(fig, width="stretch", theme=None, config={"displayModeBar": False})
    with b:
        groups = ["purchase", "production", "transport", "expedite", "activation", "holding", "backorder_penalty", "lost_sales"]
        fig = go.Figure()
        for n in cols_names:
            cb = vals[n]["cost_breakdown"]
            label = "OpenChAIn" if n.startswith("OpenChAIn") else n
            fig.add_trace(go.Bar(name=n, y=[g.replace("_", " ").capitalize() for g in groups], x=[cb.get(g, 0) / 1e5 for g in groups],
                                 orientation="h", marker=dict(color=MC[label], line=dict(width=0)),
                                 hovertemplate=f"{n}<br>%{{y}}: ₹%{{x:.1f}} lakh<extra></extra>"))
        fig.update_layout(title="Cost breakdown (₹ lakh)", barmode="group", height=360, bargap=0.25)
        fig.update_xaxes(title_text="₹ lakh")
        fig.update_yaxes(autorange="reversed", showgrid=False)
        st.plotly_chart(fig, width="stretch", theme=None, config={"displayModeBar": False})

# ---------------------------------------------------------------- data quality
with t_dq:
    issues = res["dq_issues"]
    if not issues:
        C.render(C.alert_banner("All data checks passed", "No missing, stale or outlier values found.", "success"))
    else:
        sev = {"ERROR": "critical", "WARNING": "warning", "INFO": "info"}
        C.render(C.table(["Severity", "Rule", "Where", "Finding", "Handling"],
                         [[C.badge(i["severity"].title(), sev.get(i["severity"], "neutral")),
                           f'<span class="oc-mono">{escape(i["rule"])}</span>',
                           escape(f"{i['file']}{' · ' + i['node_id'] if i.get('node_id') else ''}"),
                           escape(i["message"]), escape(i["handling"])] for i in issues], raw=True))
        st.caption("Each warning used by an agent lowers that proposal's confidence by 0.15.")

# ---------------------------------------------------------------- audit
with t_audit:
    rows = audit.read(run_id=res["run_id"])
    chain = audit.verify()
    C.render(C.alert_banner("Audit chain verified" if chain["ok"] else "Audit chain broken",
                            f"{chain['events']} events in the append-only log" +
                            ("" if chain["ok"] else f"; first break at line {chain['broken_at']}"),
                            "success" if chain["ok"] else "critical"))
    if rows:
        C.render(C.table(["Time (UTC)", "Event", "Planner", "Option", "Decision", "Reason"],
                         [[r["ts"].replace("T", " ")[:19], r["event"].replace("_", " ").title(), r["planner"],
                           r.get("option_id") or "–", r.get("decision") or "–", r.get("reason") or "–"] for r in reversed(rows)]))
        st.download_button("Download audit CSV", audit.to_csv(rows), file_name=f"audit_{res['run_id']}.csv",
                           mime="text/csv")
    else:
        C.render(C.empty_state("No audit events for this run yet"))
