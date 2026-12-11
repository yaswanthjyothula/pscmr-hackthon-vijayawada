"""Export the numbers the 3D landing page shows, straight from the simulator (SC-1, seed 42, no LLM).

Run:  python scripts/export_landing_data.py   ->  landing/src/data/sc1.json
The landing page never invents figures: every option value, KPI and chart point comes from this file.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src import pipeline  # noqa: E402
from src.sim import kpis as kpi_mod  # noqa: E402

OUT = ROOT / "landing" / "src" / "data" / "sc1.json"


def main(seed: int = 42, scenario: str = "SC-1") -> None:
    res = pipeline.run_full(seed, scenario, llm_on=False, save=False)
    net, coord, base = res["_net"], res["_coord"], res["_baselines"]
    na = kpi_mod.compute(coord.no_action_sim)
    rec = coord.option_rule if isinstance(coord.option_rule, str) and len(coord.option_rule) == 1 else "C"
    opts = {o["option"]: {"label": o["label"], "extra_cost_inr": round(o["extra_cost_inr"]),
                          "fill_rate": round(o["kpis"]["fill_rate"], 4), "fill_rate_key": round(o["kpis"]["fill_rate_key"], 4),
                          "backorders": round(o["kpis"]["backorders"]), "confidence": round(o["confidence"], 2)}
            for o in res["options"]}

    def k(x):
        return {"fill_rate": round(x.fill_rate, 4), "fill_rate_key": round(x.fill_rate_key, 4),
                "backorders": round(x.backorders), "total_landed_cost": round(x.total_landed_cost)}

    dis = res["scenario"]["disruptions"][0] if res["scenario"].get("disruptions") else None
    data = {
        "source": f"{scenario}, seed {seed}, simulator output (scripts/export_landing_data.py)",
        "scenario": scenario, "seed": seed, "recommended": rec,
        "disruption": {"supplier": dis["supplier_id"], "start_day": dis["start_day"], "end_day": dis["end_day"]} if dis else None,
        "shortfall_units": res["shortage"]["total_shortfall_units"],
        "agents": {a["agent"]: {"proposals": len(a["proposals"]),
                                "confidence": round(sum(p["confidence"] for p in a["proposals"]) / len(a["proposals"]), 2) if a["proposals"] else None}
                   for a in res["agents"]},
        "proposals": len(res["proposals"]), "conflicts": len(res["conflicts"]), "candidates": len(res["candidates"]),
        "runtime_s": res["runtime_s"],
        "options": opts,
        "kpis": {"No action": k(na), "Reorder rule": k(base["reorder"]["kpis"]), "Optimization only": k(base["opt_only"]["kpis"])},
        "backlog": {
            "day": pipeline.series(coord.no_action_sim, net)["day"],
            "Reorder rule": pipeline.series(base["reorder"]["sim"], net)["backlog"],
            "Optimization only": pipeline.series(base["opt_only"]["sim"], net)["backlog"],
            "OpenChAIn": pipeline.series(coord.sims[rec], net)["backlog"],
        },
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, indent=1), encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
