"""Reorder-rule baseline (FR-36, SDD B5.2), executed day by day inside the simulator.

- Plants: (s, S) on COMP-1 with s = 3 days and S = 6 days of planned usage, ordered from the usual
  supplier (S1). Orders wait in the supplier's queue and ship FIFO within its daily capacity.
- Escalation: if an order is still undelivered 2 days after its due day, the plant switches its next
  order is cancelled at S1 and re-placed at S2 (MOQ and activation apply). New orders still go to S1.
  Never S3, express or transfers.
- Production: min(capacity, coils on hand, what the plant needs to refill its DC orders and a small FG buffer).
- DCs: (s, S) on FG with s = 3 days and S = 7 days of average demand. Each order is split across the plants
  by capacity share (a standard ERP quota arrangement) and shipped on NORMAL lanes; if a plant has no stock,
  its share spills to a plant that has stock.
- Demand is served KEY before STANDARD (simulator default).
The policy is blind to the disruption until orders stop arriving.
"""
from __future__ import annotations

from collections import defaultdict

from src.data.loader import Network
from src.schemas import PlanLine


class ReorderPolicy:
    counts_plan_violations = False  # its orders are requests to suppliers, not a plan

    def __init__(self, net: Network):
        r = net.cfg["reorder"]
        self.r = r
        self.net = net
        days = net.H
        # average daily demand per DC and SKU (what an ERP would hold as the forecast)
        self.avg = {(d, k): sum(net.demand_plan.get((d, k, c, t), 0) for c in net.classes for t in net.days) / days
                    for d in net.dcs for k in net.fgs}
        self.usage = dict(net.plant_usage)
        self.supplier = {p: "S1" for p in net.plants}
        self.queue: dict[str, list] = defaultdict(list)   # supplier -> [[plant, qty_left, order_day, due_day]]
        self.pending_dc: dict[tuple, float] = defaultdict(float)  # (plant, dc, sku) -> FG owed
        self.home = {}
        for d in net.dcs:
            opts = [l for l in net.lanes.values() if l["to_id"] == d and l["mode"] == "NORMAL"
                    and net.nodes[l["from_id"]]["type"] == "PLANT"]
            opts.sort(key=lambda l: (l["lead_time"], l["cost_per_unit"]))
            self.home[d] = [l["from_id"] for l in opts]
        self.escalations = 0
        total_cap = sum(net.plant_cap.values())
        self.quota = {p: net.plant_cap[p] / total_cap for p in net.plants}

    def _lane(self, frm: str, to: str) -> dict | None:
        for l in self.net.lanes.values():
            if l["from_id"] == frm and l["to_id"] == to and l["mode"] == "NORMAL":
                return l
        return None

    def decide(self, t, st, net):
        lines: list[PlanLine] = []
        r = self.r

        # escalation: an S1 order late by more than escalate_after_days is cancelled at S1 and re-placed at S2
        keep = []
        for o in self.queue["S1"]:
            lane2 = self._lane("S2", o[0])
            if t > o[3] + r["escalate_after_days"] and lane2 is not None:
                qty = max(o[1], net.suppliers["S2"]["moq"])
                self.queue["S2"].append([o[0], float(int(qty)), t, t + lane2["lead_time"]])
                self.escalations += 1
            else:
                keep.append(o)
        self.queue["S1"] = keep

        # plant (s, S) on coils
        for p in net.plants:
            pos = st.comp[p] + st.in_transit_to(p, "COMP") + sum(o[1] for s in self.queue for o in self.queue[s] if o[0] == p)
            if pos <= r["plant_s_days"] * self.usage[p]:
                qty = r["plant_S_days"] * self.usage[p] - pos
                s = self.supplier[p]
                qty = max(qty, net.suppliers[s]["moq"])
                lane = self._lane(s, p)
                self.queue[s].append([p, float(int(qty)), t, t + lane["lead_time"]])

        # supplier dispatch requests: FIFO within today's capacity
        for s, q in self.queue.items():
            cap = net.sup_cap.get((s, t), 0.0)
            if net.suppliers[s]["is_alternate"]:
                first = min((o[2] for o in q), default=t)
                if t < first + net.suppliers[s]["activation_days"]:
                    cap = 0.0
            for o in q:
                if cap <= 0:
                    break
                send = float(int(min(o[1], cap)))
                if send <= 0:
                    continue
                lane = self._lane(s, o[0])
                lines.append(PlanLine(day=t, kind="PURCHASE", sku=net.comp, from_node=s, to_node=o[0],
                                      lane_id=lane["lane_id"], qty=int(send)))
                cap -= send

        # DC (s, S) on FG
        for d in net.dcs:
            for k in net.fgs:
                a = self.avg[(d, k)]
                pos = st.fg[(d, k)] + st.in_transit_to(d, "FG", k) - st.backlog_qty(d, k) \
                    + sum(v for (p, dd, kk), v in self.pending_dc.items() if dd == d and kk == k)
                if pos <= r["dc_s_days"] * a:
                    qty = r["dc_S_days"] * a - pos
                    for p, share in self.quota.items():  # quota arrangement: split by plant capacity share
                        self.pending_dc[(p, d, k)] += qty * share

        # production: refill owed DC orders plus a small buffer
        for p in net.plants:
            owed = {k: sum(v for (pp, d, kk), v in self.pending_dc.items() if pp == p and kk == k) for k in net.fgs}
            buf = {k: r["plant_fg_target_days"] * self.quota[p] * sum(self.avg[(d, k)] for d in net.dcs)
                   for k in net.fgs}
            need = {k: max(0.0, owed[k] + buf[k] - st.fg[(p, k)]) for k in net.fgs}
            room = min(net.plant_cap[p], st.comp[p])
            tot = sum(need.values())
            for k in net.fgs:
                q = int(need[k] if tot <= room else need[k] * room / tot)
                if q > 0:
                    lines.append(PlanLine(day=t, kind="PRODUCE", sku=k, from_node=p, to_node=p, qty=q))

        # shipping owed orders (stock produced today is available because production runs before shipping)
        self._ship_plan = []
        for (p, d, k), owed in sorted(self.pending_dc.items()):
            if owed <= 0:
                continue
            lane = self._lane(p, d)
            lines.append(PlanLine(day=t, kind="SHIP", sku=k, from_node=p, to_node=d, lane_id=lane["lane_id"],
                                  qty=int(min(owed, lane["daily_capacity"]))))
            self._ship_plan.append((p, d, k))
        return lines

    def feedback(self, t, executed, st, net):
        for line, q in executed:
            if line.kind == "PURCHASE" and q > 0:
                for o in self.queue[line.from_node]:
                    if o[0] == line.to_node and o[1] > 0:
                        take = min(o[1], q)
                        o[1] -= take
                        q -= take
                        if q <= 0:
                            break
            elif line.kind == "SHIP":
                key = (line.from_node, line.to_node, line.sku)
                self.pending_dc[key] = max(0.0, self.pending_dc[key] - q)
        for s in list(self.queue):
            self.queue[s] = [o for o in self.queue[s] if o[1] > 0.5]
        # unfilled orders at the home plant spill to the other plant (when the home plant has no stock)
        for (p, d, k), owed in list(self.pending_dc.items()):
            if owed > 0 and st.fg[(p, k)] <= 0:
                for alt in net.plants:
                    if alt != p and st.fg[(alt, k)] > 0:
                        self.pending_dc[(alt, d, k)] += owed
                        self.pending_dc[(p, d, k)] = 0.0
                        break
