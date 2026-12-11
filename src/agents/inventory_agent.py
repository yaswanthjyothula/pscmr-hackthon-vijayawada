"""Inventory agent. Reads inventory and the Demand agent's forecast (peer output).
Proposes REALLOCATE_STOCK, RELEASE_SAFETY_STOCK and RESCHEDULE_PRODUCTION. It cannot order from suppliers
or read transport costs, so its reallocation cost is left to the Logistics agent's matching transfer."""
from __future__ import annotations

from src.agents.base import BaseAgent
from src.data.quality import warnings_for
from src.tools import inventory_tools


class InventoryAgent(BaseAgent):
    name = "inventory"
    display = "Inventory Agent"
    prefix = "IN"
    reads = {"inv", "dcs", "plants", "fgs", "comp", "plant_cap", "plant_usage", "scenario", "cfg"}

    def tools(self, view, ctx):
        s = ctx.shortage_summary
        fc = ctx.peer_outputs.get("forecast", {})
        on_hand = {d: sum(view.inv[(d, k)]["on_hand"] for k in view.fgs) for d in view.dcs}
        safety = {d: sum(view.inv[(d, k)]["safety_stock"] for k in view.fgs) for d in view.dcs}
        if s.start_day is None or not fc:
            return {"on_hand": on_hand, "safety_stock": safety}
        end = s.need_end_day or s.end_day
        proj = inventory_tools.project_inventory(on_hand, fc, s.start_day, end)
        cover = int(view.cfg["inventory"]["surplus_cover_days"])
        return {"on_hand": on_hand, "safety_stock": safety, "projection_no_replenishment": proj,
                "dc_stockout_day_no_replenishment": inventory_tools.stockout_dates(proj),
                "surplus": inventory_tools.surplus_finder(on_hand, {d: 0.0 for d in view.dcs}, fc, s.start_day, cover),
                "surplus_cover_days": cover,
                "plant_cover_days": {p.plant: p.cover_days for p in s.plants},
                "plant_spare_capacity": {p: round(view.plant_cap[p] - view.plant_usage[p], 1) for p in view.plants}}

    def candidates(self, view, ctx, tr):
        s = ctx.shortage_summary
        if s.start_day is None or "surplus" not in tr:
            return []
        t1, t2 = view.scenario.known_day, s.need_end_day or s.end_day
        risk = ctx.peer_outputs.get("demand_at_risk") or {}
        at_risk = {d: v["at_risk"] for d, v in (risk.get("by_dc") or {}).items()}
        out = []
        donors = sorted(((d, q) for d, q in tr["surplus"].items() if q > 0), key=lambda kv: -kv[1])
        receivers = sorted((d for d in view.dcs if at_risk.get(d, 0) > 0), key=lambda d: -at_risk[d])
        for donor, q in donors:
            for rcv in receivers:
                if rcv == donor:
                    continue
                qty = int(min(q, at_risk[rcv]))
                if qty <= 0:
                    continue
                flags = [f for f in warnings_for(ctx.dq_warnings, nodes={donor, rcv}) if f.startswith(("DQ-04", "DQ-05", "DQ-06"))]
                out.append({
                    "action": "REALLOCATE_STOCK", "sku": "FG", "from_node": donor, "to_node": rcv, "lane_id": None,
                    "qty": qty, "start_day": t1, "end_day": min(t2, s.end_day + 1), "est_cost": 0.0,
                    "est_units_protected": qty, "confidence": self.conf_cfg["base"],
                    "rationale": (f"{donor} holds {q} fans above {tr['surplus_cover_days']} days of its own demand. "
                                  f"Move up to {qty} to {rcv}, which has {at_risk[rcv]} units at risk."),
                    "assumptions": ["Transport cost is priced by the Logistics agent's transfer on the same lane."],
                    "dq_flags": flags, "score": 2.5 + qty / 1000,
                })
                break
        for d in receivers[:2]:
            ss = int(tr["safety_stock"][d])
            if ss <= 0:
                continue
            out.append({
                "action": "RELEASE_SAFETY_STOCK", "sku": "FG", "from_node": None, "to_node": d, "lane_id": None,
                "qty": ss, "start_day": t1, "end_day": t2, "est_cost": 0.0, "est_units_protected": ss,
                "confidence": self.conf_cfg["base"],
                "rationale": f"Allow {d} to draw its {ss}-unit safety stock on days {t1}-{t2} to serve orders during the gap.",
                "assumptions": ["Safety stock is rebuilt once supply recovers."], "dq_flags": [], "score": 1.5,
            })
        for p, spare in tr["plant_spare_capacity"].items():
            cover = tr["plant_cover_days"].get(p)
            if spare > 0 and cover is not None:
                qty = int(spare * max(1, int(cover)))
                out.append({
                    "action": "RESCHEDULE_PRODUCTION", "sku": "FG", "from_node": p, "to_node": p, "lane_id": None,
                    "qty": qty, "start_day": t1, "end_day": t1 + max(1, int(cover)) - 1, "est_cost": 0.0,
                    "est_units_protected": 0, "confidence": self.conf_cfg["base"] - 0.1,
                    "rationale": (f"Run {p} at full capacity ({spare:.0f} extra fans/day) while its {cover}-day coil "
                                  f"cover lasts, building fans ahead of the stockout."),
                    "assumptions": ["Coils on hand are used earlier, not more of them."],
                    "dq_flags": [f for f in warnings_for(ctx.dq_warnings, nodes={p}) if f.startswith("DQ-06")],
                    "score": 0.5,
                })
        return out
