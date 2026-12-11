"""Demand Intelligence tools (FR-18): forecast with a band, demand at risk, customer ranking.

Reads only demand (cleaned plan view) and service data.
"""
from __future__ import annotations

import math


def forecast_demand(demand: dict[tuple, float], dcs: list[str], fgs: list[str], classes: list[str],
                    horizon: int, noise_sd: float) -> dict:
    """Daily forecast per DC with a 95% band from the demand noise level."""
    out = {}
    for d in dcs:
        series = []
        for t in range(horizon):
            q = sum(demand.get((d, k, c, t), 0.0) for k in fgs for c in classes)
            band = 1.96 * noise_sd * q
            series.append({"day": t, "mean": round(q, 1), "low": round(max(0.0, q - band), 1), "high": round(q + band, 1)})
        out[d] = series
    return out


def demand_at_risk(demand: dict[tuple, float], dcs: list[str], fgs: list[str], start: int, end: int,
                   shortfall_units: int) -> dict:
    """Demand in the need window per DC and class, and the share of it at risk from the shortfall."""
    window = {}
    total = 0.0
    for d in dcs:
        key = sum(demand.get((d, k, "KEY", t), 0.0) for k in fgs for t in range(start, end + 1))
        std = sum(demand.get((d, k, "STANDARD", t), 0.0) for k in fgs for t in range(start, end + 1))
        window[d] = {"key": round(key), "standard": round(std)}
        total += key + std
    ratio = min(1.0, shortfall_units / total) if total else 0.0
    for d in dcs:
        w = window[d]
        w["at_risk"] = int(math.ceil((w["key"] + w["standard"]) * ratio))
        w["key_at_risk"] = int(math.ceil(w["key"] * ratio))
    return {"window": [start, end], "total_demand": round(total), "risk_ratio": round(ratio, 4), "by_dc": window}


def defer_cost(qty: int, penalty_per_day: float, days: int) -> float:
    """Backorder penalty of delaying `qty` standard units by `days` days."""
    return round(qty * penalty_per_day * days, 2)


def rank_customers(service: dict[str, dict]) -> list[dict]:
    """Rank customer classes by backorder penalty, then fill-rate target."""
    rows = [{"customer_class": c, **v} for c, v in service.items()]
    return sorted(rows, key=lambda r: (-r["backorder_penalty"], -r["fill_rate_target"]))
