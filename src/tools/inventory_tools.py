"""Inventory tools (FR-20): stock projection without action, stockout dates, surplus finder.

Reads inventory and the Demand agent's forecast (peer output).
"""
from __future__ import annotations


def project_inventory(on_hand: dict[str, float], forecast: dict[str, list[dict]], start: int, end: int) -> dict:
    """Project DC stock with no replenishment from the start day (worst case if plants stop)."""
    out = {}
    for d, stock in on_hand.items():
        s = stock
        series = []
        for row in forecast[d][start:end + 1]:
            s -= row["mean"]
            series.append({"day": row["day"], "on_hand": round(s, 1)})
        out[d] = series
    return out


def stockout_dates(projection: dict) -> dict[str, int | None]:
    return {d: next((r["day"] for r in series if r["on_hand"] < 0), None) for d, series in projection.items()}


def surplus_finder(on_hand: dict[str, float], safety: dict[str, float], forecast: dict[str, list[dict]],
                   start: int, cover_days: int) -> dict[str, int]:
    """Stock above safety stock plus `cover_days` of forecast demand from the start day."""
    out = {}
    for d, stock in on_hand.items():
        need = sum(r["mean"] for r in forecast[d][start:start + cover_days])
        out[d] = int(max(0.0, stock - safety[d] - need))
    return out
