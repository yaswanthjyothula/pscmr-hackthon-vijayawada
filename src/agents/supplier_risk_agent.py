"""Supplier Risk agent. Reads suppliers, supplier capacity, supplier-to-plant lead times and the
scenario's disruptions. Proposes ALT_SOURCE and SPLIT_ORDER (EXPEDITE_SUPPLIER is allowed but needs
supplier catch-up data the dataset does not hold, so it is not proposed)."""
from __future__ import annotations

from src.agents.base import BaseAgent
from src.data.quality import warnings_for
from src.tools import supply_tools


class SupplierRiskAgent(BaseAgent):
    name = "supplier_risk"
    display = "Supplier Risk Agent"
    prefix = "SR"
    reads = {"suppliers", "sup_cap", "sup_base_cap", "lanes", "plants", "scenario", "H", "nodes"}

    def tools(self, view, ctx):
        s = ctx.shortage_summary
        opts = supply_tools.supplier_options(view, s)
        return {"shortage": s.model_dump(), "supplier_options": opts}

    def candidates(self, view, ctx, tr):
        s = ctx.shortage_summary
        if not s.plants:
            return []
        # cover the larger of the stockout shortfall and the coils the usual supplier cannot catch up on
        short = {p.plant: max(p.shortfall_units, s.replacement_by_plant.get(p.plant, 0)) for p in s.plants}
        out = []
        used_supplier: set[str] = set()
        # plants with the biggest shortfall first; for each, options ordered by premium
        for plant in sorted(short, key=lambda p: -short[p]):
            if short[plant] <= 0:
                continue
            opts = sorted((o for o in tr["supplier_options"] if o["plant"] == plant),
                          key=lambda o: (o["premium_per_unit"], -o["max_qty"]))
            for o in opts:
                chk = supply_tools.check_moq_capacity(o, short[plant])
                if chk["qty"] <= 0 or not chk["feasible"]:
                    continue
                qty = chk["qty"]
                cost = round(o["premium_per_unit"] * qty + o["activation_cost"], 2)
                action = "SPLIT_ORDER" if o["supplier"] in used_supplier else "ALT_SOURCE"
                used_supplier.add(o["supplier"])
                flags = [f for f in warnings_for(ctx.dq_warnings, nodes={plant}) if f.startswith("DQ-06")]
                arrival = o["first_arrival_normal"]
                text = (f"Book {o['supplier']} for {plant}: up to {qty} coils, {o['daily_capacity']:.0f}/day on days "
                        f"{o['first_dispatch_day']}-{o['last_dispatch_day']}; premium Rs {o['premium_per_unit']:.0f}/coil"
                        + (f" + Rs {o['activation_cost']:,.0f} activation" if o["activation_cost"] else "")
                        + f". First normal-lane arrival day {arrival}.")
                if action == "SPLIT_ORDER":
                    text += f" Splits {o['supplier']} capacity with another plant."
                out.append({
                    "action": action, "sku": "COMP-1", "from_node": o["supplier"], "to_node": plant,
                    "lane_id": o["normal_lane"], "qty": int(qty),
                    "start_day": o["first_dispatch_day"], "end_day": o["last_dispatch_day"],
                    "est_cost": cost, "est_units_protected": int(min(qty, short[plant])),
                    "confidence": self.conf_cfg["base"], "rationale": text[:400],
                    "assumptions": [f"{o['supplier']} reliability {o['reliability']}",
                                    "MOQ rounded up, capacity rounded down"
                                    + (f"; activation takes {view.suppliers[o['supplier']]['activation_days']} days"
                                       if view.suppliers[o['supplier']]['activation_days'] else "")],
                    "dq_flags": flags, "_reliability": o["reliability"],
                    "score": 3.0 - o["premium_per_unit"] / 1000 + (0.5 if action == "ALT_SOURCE" else 0.0),
                })
        return out
