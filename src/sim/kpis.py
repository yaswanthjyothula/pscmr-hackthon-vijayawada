"""KPI calculator (SRS 7.1, SDD B5.6). Stability is computed across runs in evaluate.py."""
from __future__ import annotations

from src.schemas import KPIs
from src.sim.simulator import SimResult

COST_KEYS = ["purchase", "production", "transport", "expedite", "activation", "holding",
             "backorder_penalty", "lost_sales"]


def recovery_time(log: list[dict], start: int | None, hold: int = 3) -> int | None:
    """Days from disruption start until backlog is back to 0 for good (at least `hold` days, to the end).

    Returns 0 when there is no disruption or no backlog appears from the start day on. Recovery is
    the day after the last backlog day, so a brief gap (a quiet weekend before stock runs out, or a
    pre-existing backlog that clears just before the shortage bites) is not mistaken for recovery.
    Returns None if backlog remains within `hold` days of the horizon end (not recovered).
    """
    if start is None:
        return 0
    bl = [r["backlog"] for r in log]
    H = len(bl)
    days = [t for t in range(start, H) if bl[t] >= 0.5]
    if not days:
        return 0
    rec = days[-1] + 1
    if rec + hold > H:
        return None
    return rec - start


def compute(sim: SimResult, runtime_s: float = 0.0) -> KPIs:
    log = sim.log
    n = len(log)
    fg_cols = [k for k in log[0] if k.startswith("fg_")]
    comp_cols = [k for k in log[0] if k.startswith("comp_")]
    avg_on_hand = sum(sum(r[c] for c in fg_cols + comp_cols) for r in log) / n  # 1 coil = 1 FG equivalent
    avg_demand = sim.demand_total / n if n else 0.0
    by_cls = {c: (sim.served_on_time_by_class.get(c, 0.0) / sim.demand_by_class[c]) if sim.demand_by_class.get(c) else 1.0
              for c in ("KEY", "STANDARD")}
    breakdown = {k: round(sim.cost.get(k, 0.0), 2) for k in COST_KEYS}
    return KPIs(
        fill_rate=round(sim.served_on_time / sim.demand_total, 6) if sim.demand_total else 1.0,
        fill_rate_key=round(by_cls["KEY"], 6),
        fill_rate_standard=round(by_cls["STANDARD"], 6),
        backorders=round(sum(r["backlog"] for r in log), 2),
        total_landed_cost=round(sum(breakdown.values()), 2),
        recovery_time=recovery_time(log, sim.disruption_start),
        inventory_days=round(avg_on_hand / avg_demand, 3) if avg_demand else 0.0,
        constraint_violations=len(sim.violations),
        runtime_s=round(runtime_s, 3),
        lost_sales_units=int(round(sim.lost_units)),
        cost_breakdown=breakdown,
    )
