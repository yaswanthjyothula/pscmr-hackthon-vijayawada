"""Supplier-side deterministic tools: shortage detection and sourcing options (FR-13, FR-14, FR-19)."""
from __future__ import annotations

import math

from src.data.loader import Network
from src.schemas import PlantShortage, ShortageSummary


def _plan_total(net: Network, t: int) -> float:
    return sum(net.demand_plan.get((d, k, c, t), 0.0) for d in net.dcs for k in net.fgs for c in net.classes)


def plant_usage_by_day(net: Network) -> dict[tuple[str, int], float]:
    """Planned coil usage per plant and day: planned usage scaled by the day's demand vs base demand."""
    base = sum(dc["base_demand"] for dc in net.cfg["dcs"])
    return {(p, t): net.plant_usage[p] * _plan_total(net, t) / base for p in net.plants for t in net.days}


def compute_shortage(net: Network) -> ShortageSummary:
    """Project plant coil stock from the disruption start.

    Conservative early-warning projection: on-hand at the start covers usage; shipments in transit
    at the start are not counted. The disrupted supplier's share of supply resumes after the end day
    plus its lead time to each plant.
    """
    sc = net.scenario
    if not sc.disruptions:
        return ShortageSummary(disrupted_supplier=None, start_day=None, end_day=None, lost_supply_units=0,
                               total_shortfall_units=0, plants=[], need_end_day=None)
    d0 = sc.disruptions[0]
    s, start, end = d0.supplier_id, d0.start_day, d0.end_day
    usage = plant_usage_by_day(net)
    lost = 0.0
    for t in range(start, end + 1):
        lost += net.sup_base_cap[s] - net.sup_cap[(s, t)]
    plants: list[PlantShortage] = []
    plant_lost: dict[str, float] = {}
    total = 0.0
    need_end = end
    usual = net.suppliers[s]["is_alternate"] is False
    for p in net.plants:
        lane = next((l for l in net.lanes.values() if l["from_id"] == s and l["to_id"] == p and l["mode"] == "NORMAL"), None)
        if lane is None or not usual:
            continue
        resume = end + 1 + lane["lead_time"]  # first day new supply from s arrives at p
        stock = net.inv[(p, net.comp)]["on_hand"]
        stockout = None
        short = 0.0
        short_days = []
        # normal supply from s covers the plant's usage; during the window it drops by (1 - capacity factor),
        # and between the end day and the first new arrival nothing arrives
        cover_days = 0.0
        remaining = stock
        for t in range(start, min(resume, net.H)):
            factor = net.sup_cap[(s, t)] / net.sup_base_cap[s] if t <= end and net.sup_base_cap[s] else 0.0
            u = usage[(p, t)] * (1 - factor)
            if remaining >= u:
                remaining -= u
                cover_days += 1
            else:
                cover_days += remaining / u if u else 0
                if stockout is None:
                    stockout = t
                short += u - remaining
                short_days.append(t)
                remaining = 0.0
        need_end = max(need_end, resume - 1)
        total += short
        plant_lost[p] = sum(usage[(p, t)] * (1 - (net.sup_cap[(s, t)] / net.sup_base_cap[s] if net.sup_base_cap[s] else 0))
                            for t in range(start, end + 1))
        plants.append(PlantShortage(plant=p, cover_days=round(cover_days, 1), stockout_day=stockout,
                                    shortfall_units=int(math.ceil(short)), short_days=short_days))
    # Can the supplier catch up after it restarts? Spare capacity = its capacity minus planned usage.
    catch_up = sum(max(0.0, net.sup_base_cap[s] - sum(usage[(p, t)] for p in net.plants)) for t in range(end + 1, net.H))
    lost_usage = sum(plant_lost.values())
    replacement = max(0.0, lost_usage - catch_up)
    notes = ["In-transit stock at the start is not counted (conservative).",
             "Usage follows the planned demand profile, including the festival uplift.",
             f"{s} supply resumes after day {end} plus its lead time to each plant."]
    if replacement > 0:
        need_end = net.H - 1
        notes.append(f"{s} has {catch_up:.0f} coils of spare capacity after it restarts, so {replacement:.0f} coils "
                     f"must come from other sources; the need lasts to the horizon end.")
    return ShortageSummary(
        disrupted_supplier=s, start_day=start, end_day=end, lost_supply_units=int(round(lost)),
        total_shortfall_units=int(sum(p.shortfall_units for p in plants)), plants=plants, need_end_day=need_end,
        replacement_need_units=int(round(replacement)),
        replacement_by_plant={p: int(round(v * replacement / lost_usage)) if lost_usage else 0 for p, v in plant_lost.items()},
        catch_up_capacity_units=int(round(catch_up)), assumptions=notes)


def supplier_options(net: Network, shortage: ShortageSummary) -> list[dict]:
    """Alternate supply options per (supplier, plant): window, max quantity, premium, MOQ, reliability."""
    if shortage.disrupted_supplier is None:
        return []
    s0 = shortage.disrupted_supplier
    base_cost = net.suppliers[s0]["unit_cost"]
    known = net.scenario.known_day
    out = []
    for s, sup in net.suppliers.items():
        if s == s0 or not sup["is_alternate"]:
            continue
        for p in net.plants:
            lanes = [l for l in net.lanes.values() if l["from_id"] == s and l["to_id"] == p]
            if not lanes:
                continue
            first = known + sup["activation_days"]
            normal = min((l for l in lanes if l["mode"] == "NORMAL"), key=lambda l: l["lead_time"], default=None)
            fastest = min(lanes, key=lambda l: l["lead_time"])
            # last dispatch that still arrives by the end of the need window
            need_end = shortage.need_end_day or shortage.end_day
            last = min(need_end, net.H - 1) - (normal["lead_time"] if normal else fastest["lead_time"])
            if last < first:
                continue
            days = list(range(first, last + 1))
            cap_total = sum(net.sup_cap[(s, t)] for t in days)
            out.append({
                "supplier": s, "plant": p, "first_dispatch_day": first, "last_dispatch_day": last,
                "max_qty": int(cap_total), "daily_capacity": round(net.sup_cap[(s, first)] if first < net.H else 0, 1),
                "unit_cost": sup["unit_cost"], "premium_per_unit": sup["unit_cost"] - base_cost,
                "moq": sup["moq"], "activation_cost": sup["activation_cost"], "reliability": sup["reliability"],
                "normal_lane": normal["lane_id"] if normal else None,
                "normal_lead_time": normal["lead_time"] if normal else None,
                "first_arrival_normal": first + normal["lead_time"] if normal else None,
                "fastest_lane": fastest["lane_id"], "fastest_lead_time": fastest["lead_time"],
            })
    return out


def check_moq_capacity(option: dict, qty: int) -> dict:
    """Round a requested quantity up to MOQ and down to capacity; report what was changed."""
    q = max(qty, option["moq"]) if qty > 0 else 0
    capped = min(q, option["max_qty"])
    return {"requested": qty, "qty": int(capped), "moq_applied": q > qty, "capacity_capped": capped < q,
            "feasible": capped >= option["moq"] or capped == 0}
