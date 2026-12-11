"""Daily simulator, identical for every method (FR-38..FR-40, SDD B5.5).

Each day, in this exact order:
 1 receive arrivals  2 supplier dispatch (capped)  3 produce  4 ship (capped)
 5 serve demand (per SKU: KEY oldest-first, then STANDARD oldest-first)  6 update backlog
 7 storage check  8 accrue costs  9 log.
Remaining backlog at the end of the horizon is charged as lost sales.

A controller supplies the day's PlanLines. PlanController replays a fixed plan; the reorder
baseline is a controller that decides each day from the observed state.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from typing import Protocol

from src.data.loader import Network
from src.schemas import Plan, PlanLine, Violation


@dataclass
class SimState:
    t: int = 0
    comp: dict = field(default_factory=dict)                 # plant -> coils on hand
    fg: dict = field(default_factory=dict)                   # (node, sku) -> FG on hand
    transit: list = field(default_factory=list)              # [arrive_day, kind, to, sku, qty, lane_id, from]
    backlog: dict = field(default_factory=lambda: defaultdict(list))  # (dc, sku, cls) -> [[qty, due_day], ...]
    activated: set = field(default_factory=set)
    dispatched: dict = field(default_factory=lambda: defaultdict(float))  # supplier -> total coils

    def in_transit_to(self, node: str, kind: str, sku: str | None = None) -> float:
        return sum(x[4] for x in self.transit if x[2] == node and x[1] == kind and (sku is None or x[3] == sku))

    def backlog_qty(self, dc: str, sku: str | None = None) -> float:
        return sum(e[0] for (d, k, c), lst in self.backlog.items() if d == dc and (sku is None or k == sku) for e in lst)


class Controller(Protocol):
    counts_plan_violations: bool

    def decide(self, t: int, state: SimState, net: Network) -> list[PlanLine]: ...

    def feedback(self, t: int, executed: list[tuple[PlanLine, float]], state: SimState, net: Network) -> None: ...


class PlanController:
    counts_plan_violations = True

    def __init__(self, plan: Plan):
        self.by_day: dict[int, list[PlanLine]] = defaultdict(list)
        for ln in plan.lines:
            self.by_day[ln.day].append(ln)

    def decide(self, t, state, net):
        return self.by_day.get(t, [])

    def feedback(self, t, executed, state, net):
        return None


@dataclass
class SimResult:
    method: str
    log: list[dict]
    cost: dict[str, float]
    violations: list[Violation]
    demand_total: float
    served_on_time: float
    served_on_time_by_class: dict[str, float]
    demand_by_class: dict[str, float]
    lost_units: float
    actions: dict[tuple, float]                # executed quantities per action key (stability KPI)
    disruption_start: int | None


def _alloc(requested: list[float], cap: float) -> list[float]:
    """Scale requests down to cap, proportionally, in whole units."""
    tot = sum(requested)
    if tot <= cap + 1e-9:
        return list(requested)
    if cap <= 0:
        return [0.0] * len(requested)
    out = [float(int(r * cap / tot)) for r in requested]
    rem = int(cap) - int(sum(out))
    for i in sorted(range(len(requested)), key=lambda i: -requested[i]):
        if rem <= 0:
            break
        if out[i] < requested[i]:
            out[i] += 1
            rem -= 1
    return out


def simulate(net: Network, controller: Controller, method: str) -> SimResult:
    c = net.costs
    st = SimState()
    for p in net.plants:
        st.comp[p] = net.inv[(p, net.comp)]["on_hand"]
        for k in net.fgs:
            st.fg[(p, k)] = net.inv.get((p, k), {"on_hand": 0})["on_hand"]
    for d in net.dcs:
        for k in net.fgs:
            st.fg[(d, k)] = net.inv[(d, k)]["on_hand"]

    cost = defaultdict(float)
    viol: list[Violation] = []
    log: list[dict] = []
    actions: dict[tuple, float] = defaultdict(float)
    served_on_time = 0.0
    on_time_cls = defaultdict(float)
    demand_cls = defaultdict(float)
    strict = controller.counts_plan_violations

    for t in net.days:
        st.t = t
        # 1 receive
        arriving = [x for x in st.transit if x[0] == t]
        st.transit = [x for x in st.transit if x[0] != t]
        for _, kind, to, sku, qty, _, _ in arriving:
            if kind == "COMP":
                st.comp[to] += qty
            else:
                st.fg[(to, sku)] += qty

        lines = controller.decide(t, st, net)
        executed: list[tuple[PlanLine, float]] = []

        # 2 supplier dispatch
        purchases = [l for l in lines if l.kind == "PURCHASE" and l.qty > 0]
        by_sup = defaultdict(list)
        for l in purchases:
            by_sup[l.from_node].append(l)
        for s, ls in sorted(by_sup.items()):
            cap = net.sup_cap.get((s, t), 0.0)
            req = [float(l.qty) for l in ls]
            if strict and sum(req) > cap + 0.5:
                viol.append(Violation(constraint_id="SUPPLIER_CAPACITY", node=s, day=t, amount=sum(req) - cap,
                                      detail=f"Plan asked {sum(req):.0f} from {s}, capacity {cap:.0f}"))
            got = _alloc(req, cap)
            for l, q in zip(ls, got):
                lane = net.lanes[l.lane_id]
                if strict and q > lane["daily_capacity"] + 0.5:
                    viol.append(Violation(constraint_id="LANE_CAPACITY", node=l.lane_id, day=t,
                                          amount=q - lane["daily_capacity"], detail=f"Lane {l.lane_id} over capacity"))
                    q = lane["daily_capacity"]
                if q <= 0:
                    executed.append((l, 0.0))
                    continue
                if net.suppliers[s]["is_alternate"] and s not in st.activated:
                    st.activated.add(s)
                    cost["activation"] += net.suppliers[s]["activation_cost"]
                st.dispatched[s] += q
                cost["purchase"] += q * net.suppliers[s]["unit_cost"]
                cost["expedite" if lane["mode"] != "NORMAL" else "transport"] += q * lane["cost_per_unit"]
                st.transit.append([t + lane["lead_time"], "COMP", l.to_node, net.comp, q, l.lane_id, s])
                actions[("PURCHASE", l.lane_id)] += q
                executed.append((l, q))

        # 3 produce
        for p in net.plants:
            ls = [l for l in lines if l.kind == "PRODUCE" and l.from_node == p and l.qty > 0]
            if not ls:
                continue
            req = [float(l.qty) for l in ls]
            if strict and sum(req) > net.plant_cap[p] + 0.5:
                viol.append(Violation(constraint_id="PLANT_CAPACITY", node=p, day=t, amount=sum(req) - net.plant_cap[p],
                                      detail=f"Plan produced above {p} capacity"))
            got = _alloc(req, min(net.plant_cap[p], st.comp[p]))
            for l, q in zip(ls, got):
                st.comp[p] -= q
                st.fg[(p, l.sku)] += q
                cost["production"] += q * c["production_cost"]
                actions[("PRODUCE", p, l.sku)] += q
                executed.append((l, q))

        # 4 ship (sorted for determinism)
        ships = sorted([l for l in lines if l.kind == "SHIP" and l.qty > 0], key=lambda l: (l.lane_id, l.sku))
        by_lane = defaultdict(list)
        for l in ships:
            by_lane[l.lane_id].append(l)
        for lid, ls in by_lane.items():
            lane = net.lanes[lid]
            req = [float(l.qty) for l in ls]
            if strict and sum(req) > lane["daily_capacity"] + 0.5:
                viol.append(Violation(constraint_id="LANE_CAPACITY", node=lid, day=t,
                                      amount=sum(req) - lane["daily_capacity"], detail=f"Lane {lid} over capacity"))
            capped = _alloc(req, lane["daily_capacity"])
            for l, q in zip(ls, capped):
                q = min(q, st.fg[(lane["from_id"], l.sku)])
                if q <= 0:
                    executed.append((l, 0.0))
                    continue
                st.fg[(lane["from_id"], l.sku)] -= q
                cost["expedite" if lane["mode"] != "NORMAL" else "transport"] += q * lane["cost_per_unit"]
                st.transit.append([t + lane["lead_time"], "FG", lane["to_id"], l.sku, q, lid, lane["from_id"]])
                actions[("SHIP", lid, l.sku)] += q
                executed.append((l, q))

        controller.feedback(t, executed, st, net)

        # 5-6 serve demand and update backlog
        day_served = 0.0
        for d in net.dcs:
            for k in net.fgs:
                for cls in ("KEY", "STANDARD"):
                    dem = float(net.demand_true.get((d, k, cls, t), 0))
                    demand_cls[cls] += dem
                    if dem > 0:
                        st.backlog[(d, k, cls)].append([dem, t])
                for cls in ("KEY", "STANDARD"):
                    queue = st.backlog[(d, k, cls)]
                    for e in queue:
                        if st.fg[(d, k)] <= 0:
                            break
                        q = min(e[0], st.fg[(d, k)])
                        e[0] -= q
                        st.fg[(d, k)] -= q
                        day_served += q
                        if e[1] == t:
                            served_on_time += q
                            on_time_cls[cls] += q
                    st.backlog[(d, k, cls)] = [e for e in queue if e[0] > 1e-9]

        # 7 storage check, 8 holding and backorder costs
        for (n, k), q in st.fg.items():
            mx = net.inv.get((n, k), {"max_storage": float("inf")})["max_storage"]
            over = max(0.0, q - mx)
            if over > 0.5:
                viol.append(Violation(constraint_id="STORAGE", node=n, day=t, amount=over, detail=f"{n} {k} above max storage"))
            cost["holding"] += (q - over) * c["holding_cost_fg"] + over * c["holding_cost_fg"] * c["storage_overflow_multiplier"]
        for p, q in st.comp.items():
            mx = net.inv[(p, net.comp)]["max_storage"]
            over = max(0.0, q - mx)
            if over > 0.5:
                viol.append(Violation(constraint_id="STORAGE", node=p, day=t, amount=over, detail=f"{p} coils above max storage"))
            cost["holding"] += (q - over) * c["holding_cost_comp"] + over * c["holding_cost_comp"] * c["storage_overflow_multiplier"]
        bl_cls = defaultdict(float)
        for (d, k, cls), lst in st.backlog.items():
            bl_cls[cls] += sum(e[0] for e in lst)
        for cls, q in bl_cls.items():
            cost["backorder_penalty"] += q * net.penalty[cls]

        # 9 log
        row = {"day": t, "served": day_served,
               "demand": sum(float(net.demand_true.get((d, k, cls, t), 0)) for d in net.dcs for k in net.fgs for cls in net.classes),
               "backlog": sum(bl_cls.values()), "backlog_key": bl_cls.get("KEY", 0.0)}
        for p in net.plants:
            row[f"comp_{p}"] = st.comp[p]
            row[f"fg_{p}"] = sum(st.fg[(p, k)] for k in net.fgs)
        for d in net.dcs:
            row[f"fg_{d}"] = sum(st.fg[(d, k)] for k in net.fgs)
            row[f"backlog_{d}"] = st.backlog_qty(d)
        log.append(row)

    # MOQ check on alternate suppliers actually used
    for s, q in st.dispatched.items():
        moq = net.suppliers[s]["moq"]
        if net.suppliers[s]["is_alternate"] and 0 < q < moq - 0.5:
            viol.append(Violation(constraint_id="MOQ", node=s, amount=moq - q, detail=f"{s} received {q:.0f} < MOQ {moq}"))

    lost = sum(e[0] for lst in st.backlog.values() for e in lst)
    cost["lost_sales"] += lost * c["lost_sale_cost"]
    return SimResult(method=method, log=log, cost=dict(cost), violations=viol,
                     demand_total=sum(demand_cls.values()), served_on_time=served_on_time,
                     served_on_time_by_class=dict(on_time_cls), demand_by_class=dict(demand_cls),
                     lost_units=lost, actions=dict(actions), disruption_start=net.scenario.start_day)
