"""Demand Intelligence agent. Reads demand (planning view) and service data only.
Proposes PRIORITIZE_DEMAND and DEFER_DEMAND."""
from __future__ import annotations

from src.agents.base import BaseAgent
from src.data.quality import warnings_for
from src.tools import demand_tools


class DemandAgent(BaseAgent):
    name = "demand"
    display = "Demand Intelligence Agent"
    prefix = "DM"
    reads = {"demand_plan", "targets", "penalty", "dcs", "fgs", "classes", "H", "cfg", "scenario"}

    def tools(self, view, ctx):
        s = ctx.shortage_summary
        fc = demand_tools.forecast_demand(view.demand_plan, view.dcs, view.fgs, view.classes, view.H,
                                          view.cfg["demand_noise_sd"])
        risk = None
        if s.start_day is not None:
            risk = demand_tools.demand_at_risk(view.demand_plan, view.dcs, view.fgs, s.start_day,
                                               s.need_end_day or s.end_day, s.total_shortfall_units)
        service = {c: {"fill_rate_target": view.targets[c], "backorder_penalty": view.penalty[c]} for c in view.classes}
        return {"forecast": fc, "demand_at_risk": risk, "customer_ranking": demand_tools.rank_customers(service)}

    def candidates(self, view, ctx, tr):
        risk = tr["demand_at_risk"]
        if not risk or risk["risk_ratio"] <= 0:
            return []
        t1, t2 = risk["window"]
        pen_std = view.penalty["STANDARD"]
        out = []
        for d, w in sorted(risk["by_dc"].items(), key=lambda kv: -kv[1]["key_at_risk"]):
            if w["key_at_risk"] <= 0:
                continue
            flags = [f for f in warnings_for(ctx.dq_warnings, nodes={d}) if f.startswith(("DQ-04", "DQ-05"))]
            target = round(view.targets["KEY"] * 100)
            out.append({
                "action": "PRIORITIZE_DEMAND", "sku": "FG", "from_node": None, "to_node": d, "lane_id": None,
                "qty": int(w["key"]), "start_day": t1, "end_day": t2, "est_cost": 0.0,
                "est_units_protected": int(w["key_at_risk"]), "confidence": self.conf_cfg["base"],
                "rationale": (f"Serve key accounts at {d} first on days {t1}-{t2}: {w['key']} key units in the window, "
                              f"{w['key_at_risk']} at risk. Key accounts carry the higher penalty and a {target}% target."),
                "assumptions": ["Shortfall is spread across DCs in proportion to demand."],
                "dq_flags": flags, "score": 2.0 + w["key_at_risk"] / 1000,
            })
        # defer standard demand where most of it is at risk (the solver decides whether it is needed)
        worst = max(risk["by_dc"].items(), key=lambda kv: kv[1]["at_risk"] - kv[1]["key_at_risk"])
        d, w = worst
        std_risk = w["at_risk"] - w["key_at_risk"]
        if std_risk > 0:
            delay = 2
            cost = demand_tools.defer_cost(std_risk, pen_std, delay)
            flags = [f for f in warnings_for(ctx.dq_warnings, nodes={d}) if f.startswith(("DQ-04", "DQ-05"))]
            out.append({
                "action": "DEFER_DEMAND", "sku": "FG", "from_node": None, "to_node": d, "lane_id": None,
                "qty": int(std_risk), "start_day": t1, "end_day": t2, "est_cost": cost,
                "est_units_protected": 0, "confidence": self.conf_cfg["base"] - 0.05,
                "rationale": (f"Agree a {delay}-day delay for up to {std_risk} standard units at {d} so key orders are "
                              f"filled; penalty about Rs {cost:,.0f}."),
                "assumptions": [f"Standard customers accept a {delay}-day delay at the standard backorder penalty."],
                "dq_flags": flags, "score": 1.0,
            })
        return out
