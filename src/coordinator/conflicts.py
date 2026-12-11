"""Conflict detection CF-1..CF-5 and candidate building (FR-25, FR-26, SDD B3.1).

Proposals become candidates (response resources the MILP may use):
- ALT_SOURCE / SPLIT_ORDER        -> SUPPLY candidate on (supplier, plant), NORMAL lanes
- EXPEDITE_SHIPMENT supplier lane -> adds the faster lane to the matching SUPPLY candidate (CF-4 link)
- EXPEDITE_SHIPMENT plant->DC     -> LANE candidate on the express lane
- TRANSFER / REALLOCATE_STOCK     -> LANE candidate on the DC-to-DC lane (duplicates merged, CF-2)
- PRIORITIZE / DEFER / RELEASE_SAFETY_STOCK / RESCHEDULE / REROUTE -> POLICY (checked after the solve)
"""
from __future__ import annotations

from collections import defaultdict

from src.data.loader import Network
from src.schemas import Candidate, Conflict, Proposal, RejectedProposal

MOVE = {"TRANSFER", "REALLOCATE_STOCK"}
SOURCE = {"ALT_SOURCE", "SPLIT_ORDER"}


def _dc_lane(net: Network, frm: str, to: str) -> str | None:
    for l in net.lanes.values():
        if l["from_id"] == frm and l["to_id"] == to and l["mode"] == "NORMAL":
            return l["lane_id"]
    return None


def detect(proposals: list[Proposal], net: Network, need_end: int | None) -> tuple[list[Conflict], list[Candidate], list[RejectedProposal]]:
    conflicts: list[Conflict] = []
    rejected: list[RejectedProposal] = []
    known = net.scenario.known_day
    H = net.H
    n = 0

    def add(rule, title, ids, detail, resolution):
        nonlocal n
        n += 1
        conflicts.append(Conflict(conflict_id=f"CF-{n:02d}", rule=rule, title=title, proposal_ids=ids,
                                  detail=detail, resolution=resolution))

    # CF-5 out of window
    live: list[Proposal] = []
    for p in proposals:
        reason = None
        if p.start_day < known:
            reason = f"starts on day {p.start_day}, before the disruption is known (day {known})"
        elif p.end_day > H - 1:
            reason = f"ends after the horizon (day {H - 1})"
        elif need_end is not None and p.start_day > need_end:
            reason = f"starts on day {p.start_day}, after the need ends (day {need_end})"
        if reason:
            add("CF-5", "Out of window", [p.proposal_id], f"{p.proposal_id} {reason}.", "Rejected.")
            rejected.append(RejectedProposal(proposal_id=p.proposal_id, reason=f"CF-5: {reason}"))
        else:
            live.append(p)

    # CF-2 duplicates: same movement (TRANSFER and REALLOCATE_STOCK are the same movement), same pair, overlapping days
    merged_into: dict[str, str] = {}
    groups: dict[tuple, list[Proposal]] = defaultdict(list)
    for p in live:
        kind = "MOVE" if p.action in MOVE else p.action
        groups[(kind, p.sku, p.from_node, p.to_node, p.lane_id if kind != "MOVE" else None)].append(p)
    for key, ps in groups.items():
        if len(ps) < 2:
            continue
        ps = sorted(ps, key=lambda p: (-p.confidence, p.proposal_id))
        keep = ps[0]
        for other in ps[1:]:
            if other.start_day <= keep.end_day and keep.start_day <= other.end_day:
                merged_into[other.proposal_id] = keep.proposal_id
        if any(o.proposal_id in merged_into for o in ps[1:]):
            ids = [p.proposal_id for p in ps]
            add("CF-2", "Duplicate action", ids,
                f"{', '.join(ids)} describe the same {key[0].lower().replace('_', ' ')} {key[2]} to {key[3]}.",
                f"Merged into one candidate; kept {keep.proposal_id} (higher confidence) and both IDs.")

    # build candidates
    supply: dict[tuple, Candidate] = {}
    lanes: dict[str, Candidate] = {}
    policy: list[Candidate] = []
    ci = 0

    def new_id():
        nonlocal ci
        ci += 1
        return f"CA-{ci:02d}"

    by_id = {p.proposal_id: p for p in live}
    for p in live:
        root = by_id[merged_into.get(p.proposal_id, p.proposal_id)]
        if p.action in SOURCE:
            key = (p.from_node, p.to_node)
            normal = [l["lane_id"] for l in net.lanes.values()
                      if l["from_id"] == p.from_node and l["to_id"] == p.to_node and l["mode"] == "NORMAL"]
            c = supply.get(key)
            if c is None:
                c = Candidate(candidate_id=new_id(), kind="SUPPLY", supplier=p.from_node, from_node=p.from_node,
                              to_node=p.to_node, lane_ids=normal, qty_bound=0, start_day=p.start_day,
                              end_day=p.end_day, proposal_ids=[], confidence=p.confidence)
                supply[key] = c
            c.qty_bound += p.qty
            c.start_day, c.end_day = min(c.start_day, p.start_day), max(c.end_day, p.end_day)
            c.proposal_ids.append(p.proposal_id)
        elif p.action in MOVE or (p.action == "EXPEDITE_SHIPMENT" and net.nodes.get(p.from_node, {}).get("type") != "SUPPLIER"):
            if p.action == "EXPEDITE_SHIPMENT" and p.from_node is None:
                # express into a DC from any plant: every plant-to-DC express lane into it
                lids = sorted(l["lane_id"] for l in net.lanes.values() if l["to_id"] == p.to_node
                              and l["mode"] != "NORMAL" and net.nodes[l["from_id"]]["type"] == "PLANT")
            else:
                lids = [p.lane_id or _dc_lane(net, p.from_node, p.to_node)]
            if not lids or lids[0] is None:
                rejected.append(RejectedProposal(proposal_id=p.proposal_id, reason="No lane between the nodes"))
                continue
            lid = "+".join(lids)
            c = lanes.get(lid)
            if c is None:
                c = Candidate(candidate_id=new_id(), kind="LANE", from_node=p.from_node, to_node=p.to_node,
                              lane_ids=lids, qty_bound=0, start_day=p.start_day, end_day=p.end_day,
                              proposal_ids=[], confidence=root.confidence)
                lanes[lid] = c
            if p.proposal_id in merged_into:
                c.proposal_ids.append(p.proposal_id)  # merged duplicate: keep the ID, not the quantity
            else:
                c.qty_bound += p.qty
                c.proposal_ids.append(p.proposal_id)
            c.start_day, c.end_day = min(c.start_day, p.start_day), max(c.end_day, p.end_day)
        elif p.action == "EXPEDITE_SHIPMENT":
            pass  # linked below (CF-4)
        else:
            policy.append(Candidate(candidate_id=new_id(), kind="POLICY", from_node=p.from_node, to_node=p.to_node,
                                    lane_ids=[p.lane_id] if p.lane_id else [], qty_bound=p.qty,
                                    start_day=p.start_day, end_day=p.end_day, proposal_ids=[p.proposal_id],
                                    confidence=p.confidence))

    # CF-4 dependencies: supplier-lane expedites need a sourcing candidate; sourcing must arrive in time
    for p in live:
        if p.action == "EXPEDITE_SHIPMENT" and net.nodes.get(p.from_node, {}).get("type") == "SUPPLIER":
            c = supply.get((p.from_node, p.to_node))
            if c is None:
                add("CF-4", "Dependency missing", [p.proposal_id],
                    f"{p.proposal_id} expedites {p.lane_id} but no agent proposed sourcing from {p.from_node} to {p.to_node}.",
                    "Rejected: nothing to expedite.")
                rejected.append(RejectedProposal(proposal_id=p.proposal_id, reason="CF-4: no sourcing proposal to expedite"))
                continue
            c.lane_ids.append(p.lane_id)
            c.proposal_ids.append(p.proposal_id)
            add("CF-4", "Dependency linked", [c.proposal_ids[0], p.proposal_id],
                f"{c.proposal_ids[0]} needs a lane that arrives in time; {p.proposal_id} offers {p.lane_id}.",
                f"Linked: {p.lane_id} added to the {p.from_node} to {p.to_node} candidate; the solver picks the mode.")
    for key, c in list(supply.items()):
        lts = [net.lanes[l]["lead_time"] for l in c.lane_ids]
        sup = net.suppliers[c.supplier]
        first = max(c.start_day, known + sup["activation_days"])
        if need_end is not None and lts and first + min(lts) > need_end:
            add("CF-4", "Arrives too late", list(c.proposal_ids),
                f"Earliest arrival from {c.supplier} at {c.to_node} is day {first + min(lts)}, after the need ends (day {need_end}).",
                "Rejected.")
            for pid in c.proposal_ids:
                rejected.append(RejectedProposal(proposal_id=pid, reason=f"CF-4: earliest arrival day {first + min(lts)} is after the need ends"))
            del supply[key]

    # CF-1 capacity over-claim: supplier daily capacity and lane daily capacity
    by_sup: dict[str, list[Proposal]] = defaultdict(list)
    for p in live:
        if p.action in SOURCE and p.from_node in net.suppliers and (p.from_node, p.to_node) in supply:
            by_sup[p.from_node].append(p)
    for s, ps in by_sup.items():
        if len(ps) < 2:
            continue
        over_days = []
        for t in range(min(p.start_day for p in ps), max(p.end_day for p in ps) + 1):
            claim = sum(p.qty / (p.end_day - p.start_day + 1) for p in ps if p.start_day <= t <= p.end_day)
            if claim > net.sup_cap[(s, t)] + 0.5:
                over_days.append(t)
        if over_days:
            add("CF-1", "Capacity over-claim", [p.proposal_id for p in ps],
                f"{', '.join(p.proposal_id for p in ps)} together claim more than {s}'s capacity "
                f"({net.sup_cap[(s, over_days[0])]:.0f}/day) on days {over_days[0]}-{over_days[-1]}.",
                f"Solver enforces {s} capacity once across plants; the excess is dropped.")
    for lid, c in lanes.items():
        days = c.end_day - c.start_day + 1
        daily = sum(net.lanes[l]["daily_capacity"] for l in c.lane_ids)
        cap = daily * days
        lid = ", ".join(c.lane_ids)
        claims = [by_id[pid] for pid in c.proposal_ids if pid in by_id]
        total = sum(p.qty for p in claims)
        if len(claims) > 1 and total > 0:
            add("CF-1", "Lane claimed twice", [p.proposal_id for p in claims],
                f"{', '.join(p.proposal_id for p in claims)} claim lane {lid} ({total} units requested, "
                f"{daily:.0f}/day capacity).",
                f"One shipment plan on {lid}; the solver sizes it within lane capacity and stock at {c.from_node}.")
        elif total > cap:
            add("CF-1", "Capacity over-claim", [p.proposal_id for p in claims],
                f"{lid} requested {total} units, more than {cap:.0f} lane capacity in the window.",
                "Solver caps the lane at capacity.")

    # CF-3 contradictions: moving stock out of a DC another agent wants to protect
    protect = {p.to_node: p for p in live if p.action == "PRIORITIZE_DEMAND"}
    for p in live:
        if p.action in MOVE and p.from_node in protect and p.proposal_id not in merged_into:
            q = protect[p.from_node]
            add("CF-3", "Contradiction", [p.proposal_id, q.proposal_id],
                f"{p.proposal_id} moves stock out of {p.from_node} while {q.proposal_id} protects key accounts there.",
                "Solver decides with class penalties (key backorders cost more); the transfer is sized so key demand at "
                f"{p.from_node} is still served where possible.")

    cands = list(supply.values()) + list(lanes.values()) + policy
    return conflicts, cands, rejected
