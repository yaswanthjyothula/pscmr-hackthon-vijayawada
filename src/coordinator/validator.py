"""Constraint validator (FR-29, SDD B3.8): re-check every hard constraint on the rounded plan.

Tolerance 0.5 units. Stock balances and storage are checked by replaying the plan in the simulator,
which the coordinator also runs; this module checks the plan lines themselves.
"""
from __future__ import annotations

from collections import defaultdict

from src.data.loader import Network
from src.schemas import Plan, Violation


def validate(plan: Plan, net: Network, earliest_alt_day: int | None = None) -> list[Violation]:
    v: list[Violation] = []
    sup_day = defaultdict(float)
    lane_day = defaultdict(float)
    plant_day = defaultdict(float)
    sup_total = defaultdict(float)
    for ln in plan.lines:
        if ln.day < 0 or ln.day >= net.H:
            v.append(Violation(constraint_id="HORIZON", day=ln.day, amount=ln.qty, detail="Line outside the horizon"))
        if ln.kind == "PURCHASE":
            sup_day[(ln.from_node, ln.day)] += ln.qty
            lane_day[(ln.lane_id, ln.day)] += ln.qty
            sup_total[ln.from_node] += ln.qty
            sup = net.suppliers[ln.from_node]
            if sup["is_alternate"] and earliest_alt_day is not None and ln.day < earliest_alt_day + sup["activation_days"]:
                v.append(Violation(constraint_id="ACTIVATION_LEAD_TIME", node=ln.from_node, day=ln.day, amount=ln.qty,
                                   detail=f"{ln.from_node} dispatch before activation completes"))
        elif ln.kind == "SHIP":
            lane_day[(ln.lane_id, ln.day)] += ln.qty
        elif ln.kind == "PRODUCE":
            plant_day[(ln.from_node, ln.day)] += ln.qty
    for (s, t), q in sup_day.items():
        cap = net.sup_cap[(s, t)]
        if q > cap + 0.5:
            v.append(Violation(constraint_id="SUPPLIER_CAPACITY", node=s, day=t, amount=q - cap,
                               detail=f"{s} day {t}: {q:.0f} planned, capacity {cap:.0f}"))
    for (l, t), q in lane_day.items():
        cap = net.lanes[l]["daily_capacity"]
        if q > cap + 0.5:
            v.append(Violation(constraint_id="LANE_CAPACITY", node=l, day=t, amount=q - cap,
                               detail=f"{l} day {t}: {q:.0f} planned, capacity {cap:.0f}"))
    for (p, t), q in plant_day.items():
        cap = net.plant_cap[p]
        if q > cap + 0.5:
            v.append(Violation(constraint_id="PLANT_CAPACITY", node=p, day=t, amount=q - cap,
                               detail=f"{p} day {t}: {q:.0f} planned, capacity {cap:.0f}"))
    for s, q in sup_total.items():
        moq = net.suppliers[s]["moq"]
        if net.suppliers[s]["is_alternate"] and 0 < q < moq - 0.5:
            v.append(Violation(constraint_id="MOQ", node=s, amount=moq - q, detail=f"{s}: {q:.0f} ordered, MOQ {moq}"))
    return v
