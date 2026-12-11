"""Batch evaluation (SRS 7, SDD B6): 3 methods x scenarios x seeds -> results/results.csv + summary.json.

    python evaluate.py --seeds 20            # full run (template explanations, no LLM calls)
    python evaluate.py --seeds 3 --scenarios SC-1 SC-4

OpenChAIn is scored with option C (balanced), as the spec requires for batch evaluation.
Recommendation stability (SRS 7.1): for each seed, the run is repeated with demand scaled by
1 +/- perturbation (sign alternates by seed); stability = 1 - sum|q1 - q2| / sum(q1 + q2) over the
executed quantity of every action (purchases, production, shipments), averaged over seeds.
"""
from __future__ import annotations

import argparse
import csv
import json
import statistics
import sys
import time
from pathlib import Path

from src.baselines import opt_only
from src.baselines.reorder import ReorderPolicy
from src.config import ROOT, config_hash, load_config
from src.coordinator import coordinator
from src.agents.llm_client import LLMClient
from src.data import quality
from src.data.loader import load_network
from src.pipeline import run_agents
from src.sim import kpis as kpi_mod
from src.sim.simulator import PlanController, simulate
from src.tools.supply_tools import compute_shortage

METHODS = ["reorder", "opt_only", "openchain"]
KPI_COLS = ["fill_rate", "fill_rate_key", "fill_rate_standard", "backorders", "total_landed_cost", "recovery_time",
            "inventory_days", "constraint_violations", "runtime_s", "lost_sales_units"]


def run_methods(seed: int, scenario: str, scale: float = 1.0) -> dict:
    """Run the three methods on one (seed, scenario). Returns {method: (KPIs, actions)}."""
    out = {}
    t0 = time.perf_counter()
    net = load_network(seed, scenario, demand_scale=scale)
    quality.check(net)
    sim = simulate(net, ReorderPolicy(net), "reorder")
    out["reorder"] = (kpi_mod.compute(sim, time.perf_counter() - t0), sim.actions)

    t0 = time.perf_counter()
    net = load_network(seed, scenario, demand_scale=scale)   # opt-only skips data-quality handling (B5.3)
    plan, _ = opt_only.plan(net)
    sim = simulate(net, PlanController(plan), "opt_only")
    out["opt_only"] = (kpi_mod.compute(sim, time.perf_counter() - t0), sim.actions)

    t0 = time.perf_counter()
    net = load_network(seed, scenario, demand_scale=scale)
    quality.check(net)
    shortage = compute_shortage(net)
    llm = LLMClient(net.cfg, enabled=False)
    results = run_agents(net, shortage, llm, f"eval-{seed}-{scenario}")
    proposals = [p for r in results for p in r.proposals]
    coord = coordinator.run(net, proposals, shortage, llm, run_id=f"eval-{seed}-{scenario}")
    k = next(o for o in coord.options if o.option == "C").kpis
    k.runtime_s = round(time.perf_counter() - t0, 3)
    out["openchain"] = (k, coord.sims["C"].actions)
    out["_meta"] = {"proposals": len(proposals), "conflicts": len(coord.conflicts), "option_rule": coord.option_rule,
                    "data_hash": net.data_hash}
    return out


def stability(a: dict, b: dict) -> float:
    keys = set(a) | set(b)
    tot = sum(a.get(k, 0.0) + b.get(k, 0.0) for k in keys)
    if tot <= 0:
        return 1.0
    return 1.0 - sum(abs(a.get(k, 0.0) - b.get(k, 0.0)) for k in keys) / tot


def main(argv=None):
    cfg = load_config()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seeds", type=int, default=cfg["evaluation"]["seeds"])
    ap.add_argument("--first-seed", type=int, default=1)
    ap.add_argument("--scenarios", nargs="*", default=cfg["evaluation"]["scenarios"])
    ap.add_argument("--no-stability", action="store_true", help="skip the perturbed re-runs (halves the runtime)")
    ap.add_argument("--out", default=str(ROOT / "results"))
    args = ap.parse_args(argv)
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    pert = float(cfg["evaluation"]["stability_perturbation"])
    seeds = list(range(args.first_seed, args.first_seed + args.seeds))

    rows, stab = [], {}
    t_all = time.perf_counter()
    n_total = len(seeds) * len(args.scenarios)
    i = 0
    for sc in args.scenarios:
        for seed in seeds:
            i += 1
            res = run_methods(seed, sc)
            meta = res.pop("_meta")
            for m in METHODS:
                k, _ = res[m]
                row = {"method": m, "scenario": sc, "seed": seed}
                row.update({c: getattr(k, c) for c in KPI_COLS})
                row.update({f"cost_{ck}": round(v, 2) for ck, v in k.cost_breakdown.items()})
                row.update({"proposals": meta["proposals"] if m == "openchain" else "",
                            "conflicts": meta["conflicts"] if m == "openchain" else "",
                            "option_rule": meta["option_rule"] if m == "openchain" else "",
                            "data_hash": meta["data_hash"]})
                rows.append(row)
            if not args.no_stability:
                scale = 1 + pert if seed % 2 == 0 else 1 - pert
                res2 = run_methods(seed, sc, scale)
                res2.pop("_meta")
                for m in METHODS:
                    stab.setdefault((m, sc), []).append(stability(res[m][1], res2[m][1]))
            print(f"[{i}/{n_total}] {sc} seed {seed}: " + "  ".join(
                f"{m} fill {res[m][0].fill_rate:.3f}" for m in METHODS), flush=True)

    fields = list(dict.fromkeys(k for r in rows for k in r))
    with open(out_dir / "results.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)

    def agg(vals):
        vals = [v for v in vals if v is not None and v != ""]
        if not vals:
            return {"mean": None, "sd": None, "n": 0}
        return {"mean": round(statistics.fmean(vals), 4), "sd": round(statistics.pstdev(vals), 4), "n": len(vals)}

    summary = {}
    for sc in args.scenarios:
        for m in METHODS:
            sub = [r for r in rows if r["method"] == m and r["scenario"] == sc]
            rec = [r["recovery_time"] for r in sub]
            s = {c: agg([r[c] for r in sub]) for c in KPI_COLS if c != "recovery_time"}
            s["recovery_time"] = agg(rec)
            s["recovered_share"] = round(sum(1 for v in rec if v is not None) / len(rec), 3) if rec else None
            s["stability"] = agg(stab.get((m, sc), []))
            summary.setdefault(sc, {})[m] = s
    doc = {"generated": time.strftime("%Y-%m-%d %H:%M:%S"), "seeds": seeds, "scenarios": args.scenarios,
           "config_hash": config_hash(cfg), "openchain_option": "C", "stability_perturbation": pert,
           "runtime_s": round(time.perf_counter() - t_all, 1), "summary": summary}
    (out_dir / "summary.json").write_text(json.dumps(doc, indent=1), encoding="utf-8")
    print_table(doc)
    return doc


def print_table(doc):
    print("\nscenario  method      fill   key    backorders   landed cost   recov  inv.d  viol  stab   runtime")
    def fmt(v, spec):
        return "-" if v is None else format(v, spec)

    for sc, ms in doc["summary"].items():
        for m, s in ms.items():
            g = lambda c: s[c]["mean"]
            print(f"{sc:8}  {m:10} {fmt(g('fill_rate'), '.3f')}  {fmt(g('fill_rate_key'), '.3f')}  "
                  f"{fmt(g('backorders'), '>10,.0f')}  {fmt(g('total_landed_cost'), '>12,.0f')}  "
                  f"{fmt(g('recovery_time'), '>5.1f')}  {fmt(g('inventory_days'), '5.1f')}  "
                  f"{fmt(g('constraint_violations'), '4.1f')}  {fmt(s['stability']['mean'], '>5.3f')}  "
                  f"{fmt(g('runtime_s'), '6.2f')}")


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
