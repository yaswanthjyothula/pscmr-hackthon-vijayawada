"""Optimization-only baseline (FR-37, SDD B5.3).

The same MILP with gating removed and the option-A objective, solved once at day 0 with full
knowledge of the disruption. No agents, no explanation, and no data-quality handling: it plans
with the observed data as given (missing demand read as 0, outliers kept).
"""
from __future__ import annotations

from src.coordinator.milp import Model
from src.data.loader import Network
from src.schemas import Plan, SolverInfo


def plan(net: Network) -> tuple[Plan, SolverInfo]:
    model = Model(net, mode="opt_only", demand="obs")
    status = model.solve_min_cost()
    p = model.to_plan(f"opt-{net.scenario.id}-{net.seed}", "opt_only")
    return p, model.info(status)
