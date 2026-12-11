"""Logistics agent. Reads lanes and transport costs, plus the shared shortage summary and the Demand
agent's demand-at-risk. Proposes EXPEDITE_SHIPMENT and TRANSFER (REROUTE onto an existing normal lane is
already free to the optimizer, so it is not proposed). It cannot change purchase quantities, so expedites
on supplier lanes depend on a sourcing proposal (checked by CF-4)."""
from __future__ import annotations

from src.agents.base import BaseAgent
from src.tools import logistics_tools


class LogisticsAgent(BaseAgent):
    name = "logistics"
    display = "Logistics Agent"
    prefix = "LG"
    reads = {"lanes", "nodes", "dcs", "plants", "scenario", "H"}

    def tools(self, view, ctx):
        s = ctx.shortage_summary
        short = {p.plant: p.shortfall_units for p in s.plants}
        risk = (ctx.peer_outputs.get("demand_at_risk") or {}).get("by_dc", {})
        sup_exp = {}
        for lane in view.lanes.values():
            if view.nodes[lane["from_id"]]["type"] == "SUPPLIER" and lane["to_id"] in short and lane["mode"] != "NORMAL":
                key = f"{lane['from_id']}->{lane['to_id']}"
                sup_exp[key] = logistics_tools.expedite_cost(view.lanes, lane["from_id"], lane["to_id"], short[lane["to_id"]])
        dc_exp = {f"{p}->{d}": logistics_tools.expedite_cost(view.lanes, p, d, risk.get(d, {}).get("at_risk", 0))
                  for p in view.plants for d in view.dcs}
        transfers = {}
        for a in view.dcs:
            for b in view.dcs:
                if a != b:
                    transfers[f"{a}->{b}"] = logistics_tools.transfer_cost(view.lanes, a, b, risk.get(b, {}).get("at_risk", 0))
        return {"supplier_lane_expedite": sup_exp, "plant_dc_expedite": dc_exp, "dc_transfers": transfers,
                "plant_shortfall": short, "dc_at_risk": {d: v.get("at_risk", 0) for d, v in risk.items()},
                "dc_window_demand": {d: int(v.get("key", 0) + v.get("standard", 0)) for d, v in risk.items()}}

    def candidates(self, view, ctx, tr):
        s = ctx.shortage_summary
        if s.start_day is None:
            return []
        t1, t2 = view.scenario.known_day, s.need_end_day or s.end_day
        days = t2 - t1 + 1
        out = []
        # 1 faster modes on alternate-supplier lanes into short plants (cheapest premium first)
        for key, opts in tr["supplier_lane_expedite"].items():
            for o in sorted(opts, key=lambda o: o["premium_per_unit"]):
                qty = int(min(o["qty"], o["daily_capacity"] * days))
                frm, to = key.split("->")
                out.append({
                    "action": "EXPEDITE_SHIPMENT", "sku": "COMP-1", "from_node": frm, "to_node": to,
                    "lane_id": o["lane_id"], "qty": qty, "start_day": t1, "end_day": t2,
                    "est_cost": round(o["premium_per_unit"] * qty, 2), "est_units_protected": 0,
                    "confidence": self.conf_cfg["base"] - (0.1 if o["mode"] == "AIR" else 0.0),
                    "rationale": (f"{o['mode'].title()} on {o['lane_id']}: lead time {o['lead_time']} days, "
                                  f"{o['days_saved']} days faster, Rs {o['premium_per_unit']:.0f}/coil premium. "
                                  f"Enables alternate coils to reach {to} before its line stops."),
                    "assumptions": ["Only useful together with a sourcing proposal for the same supplier and plant."],
                    "dq_flags": [], "score": 2.0 - o["premium_per_unit"] / 200,
                })
        # 2 transfer into the DC with the most demand at risk, from each other DC
        risk = tr["dc_at_risk"]
        if risk:
            target = max(risk, key=risk.get)
            for key, t in tr["dc_transfers"].items():
                frm, to = key.split("->")
                if to != target or t is None or risk[target] <= 0:
                    continue
                qty = int(min(risk[target], t["daily_capacity"]))
                out.append({
                    "action": "TRANSFER", "sku": "FG", "from_node": frm, "to_node": to, "lane_id": t["lane_id"],
                    "qty": qty, "start_day": t1, "end_day": min(t2, s.end_day + 1),
                    "est_cost": round(t["cost_per_unit"] * qty, 2), "est_units_protected": qty,
                    "confidence": self.conf_cfg["base"],
                    "rationale": (f"Truck up to {qty} fans {frm} to {to} on {t['lane_id']}, {t['lead_time']} days, "
                                  f"Rs {t['cost_per_unit']:.0f}/fan, if {frm} has stock to spare."),
                    "assumptions": ["Quantity is an upper bound; the optimizer sizes it against stock at the source."],
                    "dq_flags": [], "score": 1.8 - t["cost_per_unit"] / 1000,
                })
            # 3 express replenishment into each DC at risk, from whichever plant has fans (one proposal per DC)
            dem = tr.get("dc_window_demand", {})
            for d in sorted(risk, key=lambda d: -risk[d]):
                if risk[d] <= 0:
                    continue
                opts = [(key.split("->")[0], o) for key, ol in tr["plant_dc_expedite"].items()
                        if key.split("->")[1] == d for o in ol]
                if not opts:
                    continue
                p, o = min(opts, key=lambda po: po[1]["premium_per_unit"])
                qty = int(dem.get(d, risk[d]))
                lanes_txt = ", ".join(sorted(x[1]["lane_id"] for x in opts))
                out.append({
                    "action": "EXPEDITE_SHIPMENT", "sku": "FG", "from_node": None, "to_node": d, "lane_id": o["lane_id"],
                    "qty": qty, "start_day": t1, "end_day": t2, "est_cost": round(o["premium_per_unit"] * qty, 2),
                    "est_units_protected": int(risk[d]), "confidence": self.conf_cfg["base"] - 0.05,
                    "rationale": (f"Switch {d} replenishment to express ({lanes_txt}) on days {t1}-{t2}: "
                                  f"{o['days_saved']} day faster from {p} at Rs {o['premium_per_unit']:.1f}/fan premium; "
                                  f"{risk[d]} fans at risk at {d}."),
                    "assumptions": ["Quantity is an upper bound (the DC's demand in the window); the optimizer uses "
                                    "express only on days it prevents a backorder."],
                    "dq_flags": [], "score": 2.2 + risk[d] / 10000,
                })
        return out
