"""MILP planning model (FR-33..FR-35, SDD B3.2..B3.7). PuLP, HiGHS if it loads, else CBC.

Modes
- "normal":   only normal-operations resources (S1-type suppliers, NORMAL plant-to-DC lanes), planned
              with pre-disruption capacities. Used for the days before the disruption is known.
- "openchain": normal resources always; response resources (alternate suppliers, express/air lanes,
              DC-to-DC transfers) only inside the windows and quantities that agents proposed.
- "opt_only": every resource at any time, full disruption knowledge from day 0 (gating removed).
"""
from __future__ import annotations

import time
from collections import defaultdict
from typing import Optional

import pulp

from src.data.loader import Network
from src.schemas import Candidate, Limits, Plan, PlanLine, SolverInfo

_SOLVER_CACHE: dict[str, bool] = {}


def _solver(cfg: dict, time_limit: Optional[float] = None):
    s = cfg["solver"]
    tl = time_limit or s["time_limit_s"]
    if s.get("name", "").upper() == "HIGHS":
        if "HIGHS" not in _SOLVER_CACHE:
            try:
                _SOLVER_CACHE["HIGHS"] = pulp.HiGHS(msg=False).available()
            except Exception:  # noqa: BLE001 - DLL blocked or not installed
                _SOLVER_CACHE["HIGHS"] = False
        if _SOLVER_CACHE["HIGHS"]:
            return "HiGHS", pulp.HiGHS(msg=False, timeLimit=tl, gapRel=s["gap"])
    return "CBC", pulp.PULP_CBC_CMD(msg=False, timeLimit=tl, gapRel=s["gap"])


class Model:
    """Builds the network-flow MILP once; objectives are swapped for options A, B and C."""

    def __init__(self, net: Network, mode: str, candidates: list[Candidate] | None = None,
                 limits: Limits | None = None, demand: str = "plan", base_capacity: bool = False,
                 fixed: dict | None = None, fix_before: int = 0):
        self.net, self.mode = net, mode
        self.limits = limits or Limits()
        self.candidates = candidates or []
        cfg, c = net.cfg, net.costs
        H, T = net.H, list(net.days)
        lim = self.limits
        self.prob = pulp.LpProblem(f"openchain_{mode}", pulp.LpMinimize)
        P, D, K, C = net.plants, net.dcs, net.fgs, net.classes

        # demand used for planning
        if demand == "plan":
            dem = {k: float(v) for k, v in net.demand_plan.items()}
        else:  # raw observed: missing values read as 0, outliers kept (opt-only on bad data)
            dem = {k: float(v or 0) for k, v in net.demand_obs.items()}
        self.dem = dem

        known = net.scenario.known_day
        excluded_s = set(lim.excluded_suppliers)
        excluded_l = set(lim.excluded_lanes)

        # which (lane, day) pairs are usable, and the gating groups
        self.gate_groups: list[tuple[Candidate, list[str]]] = []
        allowed: dict[str, set[int]] = {}
        lane_cands: dict[str, list[Candidate]] = defaultdict(list)
        for lid, lane in net.lanes.items():
            if lid in excluded_l or lane["from_id"] in excluded_s:
                continue
            frm = lane["from_id"]
            sup = net.suppliers.get(frm)
            if mode == "normal":
                if net.is_normal_lane(lane):
                    allowed[lid] = set(T)
            elif mode == "opt_only":
                start = sup["activation_days"] if sup and sup["is_alternate"] else 0
                allowed[lid] = set(range(start, H))
            else:  # openchain
                if net.is_normal_lane(lane):
                    allowed[lid] = set(T)
        if mode == "openchain":
            for cand in self.candidates:
                if cand.kind == "POLICY":
                    continue
                lids = [l for l in cand.lane_ids if l in net.lanes and l not in excluded_l
                        and net.lanes[l]["from_id"] not in excluded_s]
                if not lids:
                    continue
                t1 = max(cand.start_day, known)
                sup = net.suppliers.get(cand.supplier) if cand.supplier else None
                if sup and sup["is_alternate"]:
                    t1 = max(t1, known + sup["activation_days"])
                days = set(range(t1, min(cand.end_day, H - 1) + 1))
                if not days:
                    continue
                for l in lids:
                    allowed.setdefault(l, set()).update(days)
                    lane_cands[l].append(cand)
                self.gate_groups.append((cand, lids))
        self.allowed = allowed
        self.lane_cands = lane_cands

        comp_lanes = [l for l in allowed if net.nodes[net.lanes[l]["from_id"]]["type"] == "SUPPLIER"]
        fg_lanes = [l for l in allowed if l not in comp_lanes]
        self.comp_lanes, self.fg_lanes = comp_lanes, fg_lanes
        LV = pulp.LpVariable

        x = {(l, t): LV(f"x_{l}_{t}", 0, net.lanes[l]["daily_capacity"]) for l in comp_lanes for t in sorted(allowed[l])}
        y = {(l, k, t): LV(f"y_{l}_{k}_{t}", 0) for l in fg_lanes for k in K for t in sorted(allowed[l])}
        m = {(p, k, t): LV(f"m_{p}_{k}_{t}", 0) for p in P for k in K for t in T}
        u = {(d, k, cl, t): LV(f"u_{d}_{k}_{cl}_{t}", 0) for d in D for k in K for cl in C for t in T}
        Ic = {(p, t): LV(f"Ic_{p}_{t}", 0, net.inv[(p, net.comp)]["max_storage"]) for p in P for t in T}
        If = {(n, k, t): LV(f"If_{n}_{k}_{t}", 0, net.inv[(n, k)]["max_storage"]) for n in P + D for k in K for t in T}
        B = {(d, k, cl, t): LV(f"B_{d}_{k}_{cl}_{t}", 0) for d in D for k in K for cl in C for t in T}
        alt = [s for s in net.suppliers if net.suppliers[s]["is_alternate"]
               and any(net.lanes[l]["from_id"] == s for l in comp_lanes)]
        z = {s: LV(f"z_{s}", cat="Binary") for s in alt}
        e = {cl: LV(f"e_{cl}", 0) for cl in C}
        self.x, self.y, self.m, self.u, self.Ic, self.If, self.B, self.z, self.e = x, y, m, u, Ic, If, B, z, e
        prob = self.prob

        def cap_s(s, t):
            return net.sup_base_cap[s] * (net.scenario.s2_capacity_factor if s == "S2" else 1.0) if base_capacity \
                else net.sup_cap[(s, t)]

        # supplier capacity, shutdown and activation
        for s in net.suppliers:
            ls = [l for l in comp_lanes if net.lanes[l]["from_id"] == s]
            if not ls:
                continue
            for t in T:
                terms = [x[(l, t)] for l in ls if (l, t) in x]
                if not terms:
                    continue
                if s in z:
                    prob += pulp.lpSum(terms) <= cap_s(s, t) * z[s], f"cap_{s}_{t}"
                else:
                    prob += pulp.lpSum(terms) <= cap_s(s, t), f"cap_{s}_{t}"
            if s in z:  # MOQ over the campaign
                prob += pulp.lpSum(x[(l, t)] for l in ls for t in T if (l, t) in x) >= net.suppliers[s]["moq"] * z[s], f"moq_{s}"

        # candidate-action gating: quantity bound per proposed resource
        if mode == "openchain":
            for i, (cand, lids) in enumerate(self.gate_groups):
                if cand.qty_bound <= 0:
                    continue
                days = range(max(cand.start_day, 0), min(cand.end_day, H - 1) + 1)
                if cand.kind == "SUPPLY":
                    terms = [x[(l, t)] for l in lids for t in days if (l, t) in x]
                else:
                    terms = [y[(l, k, t)] for l in lids for k in K for t in days if (l, k, t) in y]
                if terms:
                    prob += pulp.lpSum(terms) <= cand.qty_bound, f"gate_{i}"

        # component balance and plant capacity
        for p in P:
            inbound = [l for l in comp_lanes if net.lanes[l]["to_id"] == p]
            for t in T:
                arr = [x[(l, t - net.lanes[l]["lead_time"])] for l in inbound if (l, t - net.lanes[l]["lead_time"]) in x]
                prev = Ic[(p, t - 1)] if t > 0 else net.inv[(p, net.comp)]["on_hand"]
                prob += Ic[(p, t)] == prev + pulp.lpSum(arr) - pulp.lpSum(m[(p, k, t)] for k in K), f"cbal_{p}_{t}"
                prob += pulp.lpSum(m[(p, k, t)] for k in K) <= net.plant_cap[p], f"pcap_{p}_{t}"

        # FG balance at plants and DCs
        for n in P + D:
            out_l = [l for l in fg_lanes if net.lanes[l]["from_id"] == n]
            in_l = [l for l in fg_lanes if net.lanes[l]["to_id"] == n]
            for k in K:
                for t in T:
                    prev = If[(n, k, t - 1)] if t > 0 else net.inv[(n, k)]["on_hand"]
                    inflow = [y[(l, k, t - net.lanes[l]["lead_time"])] for l in in_l
                              if (l, k, t - net.lanes[l]["lead_time"]) in y]
                    outflow = [y[(l, k, t)] for l in out_l if (l, k, t) in y]
                    expr = prev + pulp.lpSum(inflow) - pulp.lpSum(outflow)
                    if n in P:
                        expr += m[(n, k, t)]
                    else:
                        expr -= pulp.lpSum(u[(n, k, cl, t)] for cl in C)
                    prob += If[(n, k, t)] == expr, f"fbal_{n}_{k}_{t}"

        # backlog dynamics
        for d in D:
            for k in K:
                for cl in C:
                    for t in T:
                        prev = B[(d, k, cl, t - 1)] if t > 0 else 0
                        prob += B[(d, k, cl, t)] == prev + dem.get((d, k, cl, t), 0.0) - u[(d, k, cl, t)], f"bl_{d}_{k}_{cl}_{t}"

        # FG lane capacity
        for l in fg_lanes:
            for t in sorted(allowed[l]):
                prob += pulp.lpSum(y[(l, k, t)] for k in K) <= net.lanes[l]["daily_capacity"], f"lcap_{l}_{t}"

        # service target with slack
        targets = {cl: lim.service_targets.get(cl, net.targets[cl]) for cl in C}
        self.targets = targets
        for cl in C:
            tot = sum(v for (d, k, c_, t), v in dem.items() if c_ == cl)
            prob += pulp.lpSum(u[(d, k, cl, t)] for d in D for k in K for t in T) >= targets[cl] * tot - e[cl], f"svc_{cl}"

        # fixed decisions before the disruption is known (OpenChAIn follows normal operations)
        if fixed:
            for key, val in fixed.items():
                var = {"x": x, "y": y, "m": m}[key[0]].get(key[1:])
                if var is not None and key[-1] < fix_before:
                    var.lowBound = val
                    var.upBound = val
            for (l, t), var in x.items():
                if t < fix_before and ("x", l, t) not in fixed:
                    var.upBound = 0
            for (l, k, t), var in y.items():
                if t < fix_before and ("y", l, k, t) not in fixed:
                    var.upBound = 0
            for (p, k, t), var in m.items():
                if t < fix_before and ("m", p, k, t) not in fixed:
                    var.upBound = 0

        # cost expression (total landed cost, as in the simulator)
        sup_of = {l: net.lanes[l]["from_id"] for l in comp_lanes}
        self.expedite_expr = (
            pulp.lpSum(net.lanes[l]["cost_per_unit"] * v for (l, t), v in x.items() if net.lanes[l]["mode"] != "NORMAL")
            + pulp.lpSum(net.lanes[l]["cost_per_unit"] * v for (l, k, t), v in y.items() if net.lanes[l]["mode"] != "NORMAL")
            + pulp.lpSum(net.suppliers[s]["activation_cost"] * z[s] for s in z))
        self.cost_expr = (
            pulp.lpSum((net.suppliers[sup_of[l]]["unit_cost"] + net.lanes[l]["cost_per_unit"]) * v for (l, t), v in x.items())
            + pulp.lpSum(c["production_cost"] * v for v in m.values())
            + pulp.lpSum(net.lanes[l]["cost_per_unit"] * v for (l, k, t), v in y.items())
            + pulp.lpSum(net.suppliers[s]["activation_cost"] * z[s] for s in z)
            + pulp.lpSum(c["holding_cost_fg"] * v for v in If.values())
            + pulp.lpSum(c["holding_cost_comp"] * v for v in Ic.values())
            + pulp.lpSum(net.penalty[cl] * v for (d, k, cl, t), v in B.items())
            + pulp.lpSum(c["lost_sale_cost"] * B[(d, k, cl, H - 1)] for d in D for k in K for cl in C))
        # added spend vs normal operations (what the planner sees as "added cost"; mirrors
        # coordinator._response_spend): alternate-supplier premium, faster modes, DC transfers, activation
        base_sup = min(s["unit_cost"] for s in net.suppliers.values() if not s["is_alternate"])
        usual_in = {p: min((l["cost_per_unit"] for l in net.lanes.values() if l["to_id"] == p and l["mode"] == "NORMAL"
                            and l["from_id"] in net.suppliers and not net.suppliers[l["from_id"]]["is_alternate"]),
                           default=0.0) for p in net.plants}
        normal_fg = {(l["from_id"], l["to_id"]): l["cost_per_unit"] for l in net.lanes.values() if l["mode"] == "NORMAL"}
        sp = []
        for (l, t), v in x.items():
            lane, sup = net.lanes[l], net.suppliers[sup_of[l]]
            if sup["is_alternate"] or lane["mode"] != "NORMAL":
                sp.append(((sup["unit_cost"] - base_sup) + (lane["cost_per_unit"] - usual_in[lane["to_id"]])) * v)
        for (l, k, t), v in y.items():
            lane = net.lanes[l]
            if net.nodes[lane["from_id"]]["type"] == "DC":
                sp.append(lane["cost_per_unit"] * v)
            elif lane["mode"] != "NORMAL":
                sp.append((lane["cost_per_unit"] - normal_fg.get((lane["from_id"], lane["to_id"]), 0.0)) * v)
        self.spend_expr = pulp.lpSum(sp) + pulp.lpSum(net.suppliers[s]["activation_cost"] * z[s] for s in z)
        self.slack_expr = c["service_slack_penalty"] * pulp.lpSum(e.values())
        self.backlog_expr = pulp.lpSum(B.values())
        if lim.expedite_budget_inr is not None:
            prob += self.expedite_expr <= lim.expedite_budget_inr, "expedite_budget"
        self.solver_name = None
        self.runtime = 0.0

    # ------------------------------------------------------------------------------------
    def _solve(self, objective, time_limit=None) -> str:
        self.prob.setObjective(objective)
        name, solver = _solver(self.net.cfg, time_limit)
        t0 = time.perf_counter()
        self.prob.solve(solver)
        self.runtime += time.perf_counter() - t0
        self.solver_name = name
        return pulp.LpStatus[self.prob.status]

    def cost_value(self) -> float:
        return float(pulp.value(self.cost_expr) or 0.0)

    def backlog_value(self) -> float:
        return float(pulp.value(self.backlog_expr) or 0.0)

    def spend_value(self) -> float:
        return float(pulp.value(self.spend_expr) or 0.0)

    def add_spend_cap(self, cap: float) -> None:
        self.prob += self.spend_expr <= cap + 1.0, f"spend_cap_{len(self.prob.constraints)}"

    def solve_min_cost(self) -> str:
        return self._solve(self.cost_expr + self.slack_expr)

    def solve_min_backlog_then_cost(self, cost_cap: float | None = None) -> str:
        tag = len(self.prob.constraints)
        if cost_cap is not None:
            self.prob += self.cost_expr <= cost_cap + 1.0, f"cost_cap_{tag}"
        status = self._solve(self.backlog_expr + self.slack_expr)
        if status not in ("Optimal", "Not Solved"):
            return status
        best = self.backlog_value()
        tol = self.net.cfg["option_b_backlog_tolerance"]
        self.prob += self.backlog_expr <= best * (1 + tol) + 1.0, f"backlog_cap_{tag}"
        return self._solve(self.cost_expr + self.slack_expr)

    def info(self, status: str) -> SolverInfo:
        slack = {cl: round(float(v.value() or 0.0), 2) for cl, v in self.e.items()}
        note = ""
        if any(v > 0.5 for v in slack.values()):
            note = "Service target not reachable; slack used: " + ", ".join(f"{k} {v:.0f} units" for k, v in slack.items() if v > 0.5)
        return SolverInfo(solver=self.solver_name or "-", status=status, objective=round(self.cost_value(), 2),
                          runtime_s=round(self.runtime, 3), gap=self.net.cfg["solver"]["gap"], service_slack=slack, note=note)

    def values(self) -> dict:
        """Rounded-down decision values, keyed ("x", lane, t) / ("y", lane, sku, t) / ("m", plant, sku, t)."""
        out = {}
        for (l, t), v in self.x.items():
            q = int((v.value() or 0.0) + 1e-6)
            if q > 0:
                out[("x", l, t)] = q
        for (l, k, t), v in self.y.items():
            q = int((v.value() or 0.0) + 1e-6)
            if q > 0:
                out[("y", l, k, t)] = q
        for (p, k, t), v in self.m.items():
            q = int((v.value() or 0.0) + 1e-6)
            if q > 0:
                out[("m", p, k, t)] = q
        # rounding down can push an alternate supplier just below its MOQ: top up within daily capacity
        net = self.net
        for s in self.z:
            keys = [k for k in out if k[0] == "x" and net.lanes[k[1]]["from_id"] == s]
            total = sum(out[k] for k in keys)
            deficit = net.suppliers[s]["moq"] - total
            if total <= 0 or deficit <= 0:
                continue
            for k in sorted(keys, key=lambda k: -out[k]):
                day_used = sum(out[j] for j in keys if j[2] == k[2])
                room = int(min(net.sup_cap[(s, k[2])] - day_used, net.lanes[k[1]]["daily_capacity"] - out[k]))
                add = max(0, min(room, deficit))
                out[k] += add
                deficit -= add
                if deficit <= 0:
                    break
        return out

    def to_plan(self, plan_id: str, method: str, option: str = "-") -> Plan:
        net = self.net
        lines: list[PlanLine] = []
        for key, q in sorted(self.values().items(), key=lambda kv: (kv[0][-1], str(kv[0]))):
            if key[0] == "x":
                _, l, t = key
                lane = net.lanes[l]
                src = sorted({pid for c in self.lane_cands.get(l, []) if c.start_day <= t <= c.end_day for pid in c.proposal_ids})
                lines.append(PlanLine(day=t, kind="PURCHASE", sku=net.comp, from_node=lane["from_id"], to_node=lane["to_id"],
                                      lane_id=l, qty=q, source_proposal_ids=src))
            elif key[0] == "y":
                _, l, k, t = key
                lane = net.lanes[l]
                src = sorted({pid for c in self.lane_cands.get(l, []) if c.start_day <= t <= c.end_day for pid in c.proposal_ids})
                lines.append(PlanLine(day=t, kind="SHIP", sku=k, from_node=lane["from_id"], to_node=lane["to_id"],
                                      lane_id=l, qty=q, source_proposal_ids=src))
            else:
                _, p, k, t = key
                lines.append(PlanLine(day=t, kind="PRODUCE", sku=k, from_node=p, to_node=p, qty=q))
        return Plan(plan_id=plan_id, method=method, option=option, lines=lines)


def normal_plan_values(net: Network) -> dict:
    """Plan for normal operations with pre-disruption capacities (what a planner runs before the alert)."""
    m = Model(net, mode="normal", demand="plan", base_capacity=True)
    m.solve_min_cost()
    return m.values()
