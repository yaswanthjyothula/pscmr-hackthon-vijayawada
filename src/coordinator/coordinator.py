"""Coordinator (FR-25..FR-32, SDD B3): proposals -> conflicts -> MILP options A/B/C -> validate ->
simulate -> explain. The coordinator never invents actions and never marks a plan final."""
from __future__ import annotations

import time
from collections import defaultdict

from src.agents.llm_client import LLMClient
from src.coordinator import conflicts as conflicts_mod
from src.coordinator import explainer, validator
from src.coordinator.milp import Model, normal_plan_values
from src.data.loader import Network
from src.schemas import (Candidate, Conflict, Limits, Plan, PlanOption, Proposal, RejectedProposal,
                         ShortageSummary)
from src.sim import kpis as kpi_mod
from src.sim.simulator import PlanController, SimResult, simulate

LABELS = {"A": "Lowest cost", "B": "Highest service", "C": "Balanced"}


class CoordinatorResult:
    def __init__(self):
        self.conflicts: list[Conflict] = []
        self.candidates: list[Candidate] = []
        self.options: list[PlanOption] = []
        self.sims: dict[str, SimResult] = {}
        self.no_action_sim: SimResult | None = None
        self.no_action_plan: Plan | None = None
        self.pre_rejected: list[RejectedProposal] = []
        self.normal_values: dict = {}
        self.option_rule = "cost"
        self.option_rule_text = ""
        self.runtime_s = 0.0


def _response_spend(plan: Plan, net: Network) -> tuple[float, dict]:
    """Extra spend on response actions vs normal sourcing and normal lanes."""
    base_sup = min(s["unit_cost"] for s in net.suppliers.values() if not s["is_alternate"])
    normal_lane = {}
    for l in net.lanes.values():
        if l["mode"] == "NORMAL":
            normal_lane[(l["from_id"], l["to_id"])] = l["cost_per_unit"]
    usual_inbound = {p: min((l["cost_per_unit"] for l in net.lanes.values() if l["to_id"] == p and l["mode"] == "NORMAL"
                             and not net.suppliers.get(l["from_id"], {"is_alternate": True})["is_alternate"]), default=0.0)
                     for p in net.plants}
    by_lane = defaultdict(float)
    spend = 0.0
    used_alt = set()
    for ln in plan.lines:
        lane = net.lanes.get(ln.lane_id) if ln.lane_id else None
        if lane is None:
            continue
        frm_type = net.nodes[lane["from_id"]]["type"]
        extra = 0.0
        if ln.kind == "PURCHASE":
            sup = net.suppliers[lane["from_id"]]
            if sup["is_alternate"] or lane["mode"] != "NORMAL":
                extra = (sup["unit_cost"] - base_sup) + (lane["cost_per_unit"] - usual_inbound[lane["to_id"]])
                if sup["is_alternate"]:
                    used_alt.add(lane["from_id"])
        elif frm_type == "DC":
            extra = lane["cost_per_unit"]
        elif lane["mode"] != "NORMAL":
            extra = lane["cost_per_unit"] - normal_lane.get((lane["from_id"], lane["to_id"]), 0.0)
        if extra:
            spend += extra * ln.qty
            by_lane[ln.lane_id] += extra * ln.qty
    for s in used_alt:
        spend += net.suppliers[s]["activation_cost"]
        by_lane[f"activation:{s}"] += net.suppliers[s]["activation_cost"]
    return round(spend, 2), dict(by_lane)


def _new_model(net, cands, limits, fixed, known) -> Model:
    return Model(net, mode="openchain", candidates=cands, limits=limits, demand="plan", fixed=fixed, fix_before=known)


def _solve_options(net: Network, cands, limits, fixed, known) -> tuple[dict, dict, str]:
    """Options A, B, C (SDD B3.7).

    Spec rule: A = min total cost; B = min backlog then min cost; C = min backlog s.t.
    cost <= cost_A + share x (cost_B - cost_A). Total cost includes backorder penalties, so when the
    lowest-cost plan already minimises backlog (A and B coincide, as on the VoltEdge data where every
    economical response pays for itself), the spec rule gives three identical plans. The planner's real
    trade-off is then added spend, so the same rule is applied on added spend instead:
    A = min total cost with added spend capped at the planner's approval limit,
    C = min backlog s.t. spend <= spend_A + share x (spend_B - spend_A). B is unchanged.
    """
    share = net.cfg["option_c_cost_share"]
    tol = net.cfg["option_b_backlog_tolerance"]
    models, status = {}, {}
    models["B"] = _new_model(net, cands, limits, fixed, known)
    status["B"] = models["B"].solve_min_backlog_then_cost()
    models["A"] = _new_model(net, cands, limits, fixed, known)
    status["A"] = models["A"].solve_min_cost()
    back_a, back_b = models["A"].backlog_value(), models["B"].backlog_value()
    if back_a > back_b * (1 + tol) + 1.0:
        rule = "cost"
        cost_a, cost_b = models["A"].cost_value(), models["B"].cost_value()
        models["C"] = _new_model(net, cands, limits, fixed, known)
        status["C"] = models["C"].solve_min_backlog_then_cost(cost_cap=cost_a + share * (cost_b - cost_a))
        return models, status, rule
    rule = "spend"
    limit = float(net.cfg["approval"]["spend_limit_inr"])
    spend_b = models["B"].spend_value()
    if spend_b <= limit + 1.0:
        models["A"], status["A"] = models["B"], status["B"]
        models["C"], status["C"] = models["B"], status["B"]
        return models, status, "spend-coincide"
    models["A"] = _new_model(net, cands, limits, fixed, known)
    models["A"].add_spend_cap(limit)
    status["A"] = models["A"].solve_min_cost()
    spend_a = models["A"].spend_value()
    models["C"] = _new_model(net, cands, limits, fixed, known)
    models["C"].add_spend_cap(spend_a + share * (spend_b - spend_a))
    status["C"] = models["C"].solve_min_backlog_then_cost()
    return models, status, rule


RULE_TEXT = {
    "cost": "Spec rule: A minimises total cost, B minimises backlog, C balances total cost.",
    "spend": ("The lowest-total-cost plan already minimises backlog here, so options trade added spend for "
              "service: A stays within the planner's approval limit, B is the best-service plan, C uses 60% of "
              "the extra spend between them."),
    "spend-coincide": ("The best-service plan is also the lowest-cost plan and fits within the planner's "
                       "approval limit, so A, B and C are the same plan."),
}


def run(net: Network, proposals: list[Proposal], shortage: ShortageSummary, llm: LLMClient,
        limits: Limits | None = None, revision: int = 1, run_id: str = "run") -> CoordinatorResult:
    t0 = time.perf_counter()
    limits = limits or Limits()
    res = CoordinatorResult()
    known = net.scenario.known_day
    need_end = shortage.need_end_day
    res.conflicts, cands, res.pre_rejected = conflicts_mod.detect(proposals, net, need_end)
    res.candidates = cands
    fixed = normal_plan_values(net) if known > 0 else {}
    res.normal_values = fixed

    # do-nothing reference: normal resources only after the alert (for units protected)
    m0 = Model(net, mode="openchain", candidates=[], limits=limits, demand="plan", fixed=fixed, fix_before=known)
    m0.solve_min_cost()
    res.no_action_plan = m0.to_plan(f"{run_id}-none", "openchain", "-")
    res.no_action_sim = simulate(net, PlanController(res.no_action_plan), "no_action")

    models, statuses, res.option_rule = _solve_options(net, cands, limits, fixed, known)
    res.option_rule_text = RULE_TEXT[res.option_rule]

    by_id = {p.proposal_id: p for p in proposals}
    targets = models["A"].targets
    total_dem = net.total_demand("true")
    for opt in ("A", "B", "C"):
        m = models[opt]
        plan = m.to_plan(f"{run_id}-r{revision}-{opt}", "openchain", opt)
        viol = validator.validate(plan, net, earliest_alt_day=known)
        sim = simulate(net, PlanController(plan), f"openchain_{opt}")
        res.sims[opt] = sim
        k = kpi_mod.compute(sim, m.runtime)
        viol += [v for v in sim.violations if v.constraint_id not in {x.constraint_id for x in viol}]
        spend, spend_by_lane = _response_spend(plan, net)
        protected = max(0, int(round(sim.served_on_time - res.no_action_sim.served_on_time)))
        accepted, rejected, top, weights = _review(net, m, plan, cands, by_id, fixed, known, need_end, spend_by_lane, opt)
        rejected = list(res.pre_rejected) + rejected
        conf = _option_confidence(weights, by_id, net.cfg["confidence"]["cap"])
        dq = sorted({f for pid in accepted for f in by_id[pid].dq_flags})
        info = m.info(statuses[opt])
        summary = {
            "option": opt, "label": LABELS[opt], "units_protected": protected, "extra_cost": round(spend),
            "extra_cost_text": f"Rs {explainer.inr(spend)}",
            "fill_pct": round(k.fill_rate * 100, 1), "target_pct": round(targets["KEY"] * 100),
            "key_fill_pct": round(k.fill_rate_key * 100, 1),
            "recovery_day": (net.scenario.start_day + k.recovery_time) if (k.recovery_time is not None and net.scenario.start_day is not None) else None,
            "recovery_text": ("no disruption to recover from" if net.scenario.start_day is None else
                              f"recovery on day {net.scenario.start_day + k.recovery_time}"
                              if k.recovery_time is not None else "no full recovery within the horizon"),
            "confidence_pct": round(conf * 100), "total_cost": round(k.total_landed_cost),
            "top_actions": top, "rejected_summary": "; ".join(f"{r.proposal_id} ({r.reason.split(':')[0]})" for r in rejected[:4]),
            "dq_text": ", ".join(dq), "backorders": round(k.backorders), "lost_units": k.lost_sales_units,
        }
        text, source, bad = explainer.explain(summary, llm)
        if bad:
            info.note = (info.note + " " if info.note else "") + f"Explanation numbers {bad} not in plan data; template used."
        plan.est_kpis = k.model_dump()
        plan.confidence = conf
        plan.rationale = text
        res.options.append(PlanOption(
            option=opt, label=LABELS[opt], plan=plan, kpis=k, extra_cost_inr=spend, units_protected=protected,
            confidence=conf, rationale=text, rationale_source=source, top_actions=top,
            actions=_actions(plan, net, spend_by_lane, [by_id[p] for p in accepted if p in by_id]),
            accepted_proposals=accepted,
            rejected_proposals=rejected, violations=viol, solver=info, dq_flags=dq,
            needs_head_approval=spend > net.cfg["approval"]["spend_limit_inr"],
        ))
    res.runtime_s = round(time.perf_counter() - t0, 3)
    return res


TEAM = {"PURCHASE": "Procurement", "SHIP": "Logistics", "PRODUCE": "Plant"}
POLICY_TEAM = {"PRIORITIZE_DEMAND": "Sales", "DEFER_DEMAND": "Sales", "RELEASE_SAFETY_STOCK": "Warehouse",
               "RESCHEDULE_PRODUCTION": "Plant"}


def _actions(plan: Plan, net: Network, spend_by_lane: dict, policies: list[Proposal]) -> list[dict]:
    """Executable task list for the option: every response-resource movement, grouped by lane, plus
    the policy proposals the plan relies on. Normal replenishment is not listed (it is business as usual)."""
    groups: dict[str, dict] = {}
    for ln in plan.lines:
        lane = net.lanes.get(ln.lane_id) if ln.lane_id else None
        if lane is None or net.is_normal_lane(lane):
            continue
        g = groups.setdefault(ln.lane_id, {"lane_id": ln.lane_id, "kind": ln.kind, "from": lane["from_id"],
                                           "to": lane["to_id"], "mode": lane["mode"], "qty": 0, "days": []})
        g["qty"] += ln.qty
        g["days"].append(ln.day)
    out = []
    for lid, g in groups.items():
        unit = "coils" if g["kind"] == "PURCHASE" else "fans"
        mode = {"NORMAL": "truck", "EXPRESS": "express truck", "AIR": "air freight"}[g["mode"]]
        if g["kind"] == "PURCHASE":
            what = f"Buy {g['qty']:,} {unit} from {net.name(g['from'])} for {net.name(g['to'])} ({mode})"
            team = "Procurement"
        else:
            what = f"Ship {g['qty']:,} {unit} {net.name(g['from'])} to {net.name(g['to'])} ({mode})"
            team = "Logistics"
        cost = spend_by_lane.get(lid, 0.0)
        sup = net.suppliers.get(g["from"])
        out.append({"what": what, "team": team, "start_day": min(g["days"]), "end_day": max(g["days"]),
                    "qty": g["qty"], "cost": round(cost, 2), "lane_id": lid, "kind": g["kind"], "mode": g["mode"]})
    for s, sup in net.suppliers.items():
        act = spend_by_lane.get(f"activation:{s}", 0.0)
        if act:
            first = min(a["start_day"] for a in out if a["lane_id"] and net.lanes[a["lane_id"]]["from_id"] == s)
            out.append({"what": f"Activate {net.name(s)} as alternate supplier "
                                f"(MOQ {sup['moq']:,} coils, {sup['activation_days']}-day setup)",
                        "team": "Procurement", "start_day": max(0, first - sup["activation_days"]),
                        "end_day": max(0, first - 1), "qty": 0, "cost": act, "lane_id": None, "kind": "ACTIVATE"})
    for p in policies:
        if p.action in POLICY_TEAM:
            out.append({"what": p.rationale.split(". ")[0].rstrip(".") if p.action != "PRIORITIZE_DEMAND"
                        else f"Serve key accounts first at {net.name(p.to_node)}",
                        "team": POLICY_TEAM[p.action], "start_day": p.start_day, "end_day": p.end_day,
                        "qty": p.qty, "cost": 0.0, "lane_id": None, "kind": p.action, "proposal_id": p.proposal_id})
    out.sort(key=lambda a: (a["start_day"], -a["cost"]))
    return out


def _option_confidence(weights: dict[str, float], by_id: dict[str, Proposal], cap: float) -> float:
    """Quantity-weighted mean confidence of the proposals the option uses (SDD B2.6)."""
    tot = sum(weights.values())
    if tot <= 0:
        return cap
    return round(sum(by_id[pid].confidence * w for pid, w in weights.items()) / tot, 2)


def _review(net, m: Model, plan: Plan, cands: list[Candidate], by_id, fixed, known, need_end, spend_by_lane, opt):
    """Which proposals the option uses (with quantities) and why the others were not used."""
    accepted: list[str] = []
    rejected: list[RejectedProposal] = []
    weights: dict[str, float] = {}
    top: list[dict] = []
    lines_by_lane = defaultdict(list)
    for ln in plan.lines:
        if ln.lane_id:
            lines_by_lane[ln.lane_id].append(ln)
    for c in cands:
        if c.kind == "POLICY":
            continue
        used = sum(ln.qty for l in c.lane_ids for ln in lines_by_lane.get(l, []) if c.start_day <= ln.day <= c.end_day)
        cost = sum(v for k, v in spend_by_lane.items() if k in c.lane_ids)
        if c.supplier and f"activation:{c.supplier}" in spend_by_lane and used > 0:
            # attribute activation to the first candidate of that supplier that is used
            if not any(t.get("supplier") == c.supplier for t in top):
                cost += spend_by_lane[f"activation:{c.supplier}"]
        if used > 0:
            for pid in c.proposal_ids:
                if pid in by_id:
                    accepted.append(pid)
                    weights[pid] = weights.get(pid, 0.0) + used / max(1, len(c.proposal_ids))
            modes = sorted({net.lanes[l]["mode"].lower() for l in c.lane_ids
                            if any(c.start_day <= ln.day <= c.end_day for ln in lines_by_lane.get(l, []))})
            frm = c.from_node or "/".join(sorted({net.lanes[l]["from_id"] for l in c.lane_ids if lines_by_lane.get(l)}))
            if c.kind == "SUPPLY":
                text = f"{c.supplier} to {c.to_node} {explainer.inr(used)} coils ({'/'.join(modes)}), Rs {explainer.inr(cost)}"
            else:
                text = f"{frm} to {c.to_node} {explainer.inr(used)} fans ({'/'.join(modes)}), Rs {explainer.inr(cost)}"
            top.append({"candidate_id": c.candidate_id, "kind": c.kind, "supplier": c.supplier, "from": c.from_node,
                        "to": c.to_node, "qty": int(used), "cost": round(cost), "proposal_ids": c.proposal_ids,
                        "units_protected": int(used), "text": text})
        else:
            for pid in c.proposal_ids:
                if pid in by_id:
                    rejected.append(RejectedProposal(
                        proposal_id=pid, reason=f"Not used by option {opt}: the solver found a cheaper or sufficient "
                                                f"combination without it under this objective"))
    # policy proposals are checked against what the solver's plan actually does
    window_b = defaultdict(float)
    for (d, k, cl, t), v in m.B.items():
        if cl == "STANDARD":
            window_b[(d, t)] += v.value() or 0.0
    for c in cands:
        if c.kind != "POLICY":
            continue
        p = by_id[c.proposal_ids[0]]
        ok, why = False, ""
        rng = range(p.start_day, p.end_day + 1)
        if p.action == "PRIORITIZE_DEMAND":
            ok, why = True, ""
        elif p.action == "DEFER_DEMAND":
            ok = sum(window_b[(p.to_node, t)] for t in rng) > 0.5
            why = f"no standard backlog planned at {p.to_node} in the window"
        elif p.action == "RELEASE_SAFETY_STOCK":
            ss = sum(net.inv[(p.to_node, k)]["safety_stock"] for k in net.fgs)
            low = min(sum(m.If[(p.to_node, k, t)].value() or 0.0 for k in net.fgs) for t in rng)
            ok = low < ss - 0.5
            why = f"{p.to_node} stays above its safety stock in this option"
        elif p.action == "RESCHEDULE_PRODUCTION":
            planned = sum(ln.qty for ln in plan.lines if ln.kind == "PRODUCE" and ln.from_node == p.from_node and ln.day in rng)
            normal = sum(v for k, v in fixed.items() if k[0] == "m" and k[1] == p.from_node and k[3] in rng)
            ok = planned > normal + 0.5 if fixed else planned > 0
            why = f"no production pulled forward at {p.from_node}"
        elif p.action == "REROUTE":
            ok = any(ln.day in rng for ln in lines_by_lane.get(p.lane_id, []))
            why = f"{p.lane_id} not used in the window"
        else:
            why = "not supported by the data"
        if ok:
            accepted.append(p.proposal_id)
            if p.qty:
                weights[p.proposal_id] = weights.get(p.proposal_id, 0.0) + min(p.qty, 1000)
        else:
            rejected.append(RejectedProposal(proposal_id=p.proposal_id, reason=f"Not needed in option {opt}: {why}"))
    top.sort(key=lambda t: -t["qty"])
    return accepted, rejected, top, weights
