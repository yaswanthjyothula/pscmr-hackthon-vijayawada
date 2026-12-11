"""Logistics tools (FR-21): lane options, expedite premium and transfer cost. Reads lanes only."""
from __future__ import annotations


def lane_options(lanes: dict[str, dict], frm: str, to: str) -> list[dict]:
    rows = [l for l in lanes.values() if l["from_id"] == frm and l["to_id"] == to]
    return sorted(({"lane_id": l["lane_id"], "mode": l["mode"], "lead_time": l["lead_time"],
                    "cost_per_unit": l["cost_per_unit"], "daily_capacity": l["daily_capacity"]} for l in rows),
                  key=lambda r: r["lead_time"])


def expedite_cost(lanes: dict[str, dict], frm: str, to: str, qty: int) -> list[dict]:
    """Premium over the NORMAL lane and days saved, for every faster mode on a pair."""
    opts = lane_options(lanes, frm, to)
    normal = next((o for o in opts if o["mode"] == "NORMAL"), None)
    if normal is None:
        return []
    out = []
    for o in opts:
        if o["mode"] == "NORMAL":
            continue
        prem = o["cost_per_unit"] - normal["cost_per_unit"]
        out.append({"lane_id": o["lane_id"], "mode": o["mode"], "days_saved": normal["lead_time"] - o["lead_time"],
                    "premium_per_unit": round(prem, 2), "qty": qty, "premium_total": round(prem * qty, 2),
                    "lead_time": o["lead_time"], "daily_capacity": o["daily_capacity"]})
    return out


def transfer_cost(lanes: dict[str, dict], frm: str, to: str, qty: int) -> dict | None:
    opts = [o for o in lane_options(lanes, frm, to) if o["mode"] == "NORMAL"]
    if not opts:
        return None
    o = opts[0]
    return {"lane_id": o["lane_id"], "lead_time": o["lead_time"], "cost_per_unit": o["cost_per_unit"],
            "qty": qty, "total": round(o["cost_per_unit"] * qty, 2), "daily_capacity": o["daily_capacity"]}
