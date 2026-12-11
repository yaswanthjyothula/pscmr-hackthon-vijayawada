"""Run one scenario end to end from the command line.

    python run_scenario.py --scenario SC-1 --seed 42            # LLM used if LLM_API_KEY is set
    python run_scenario.py --scenario SC-4 --no-llm

Writes runs/<run_id>/ (proposals, plan options, data-quality report, simulation log) and prints a
summary. Nothing is approved here: approval happens in the UI, by a named planner.
"""
from __future__ import annotations

import argparse

from src.pipeline import BlockingDataError, run_full


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scenario", default="SC-1")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--no-llm", action="store_true")
    args = ap.parse_args(argv)

    def progress(stage, pct):
        print(f"  {pct * 100:5.1f}%  {stage}", flush=True)

    try:
        r = run_full(args.seed, args.scenario, llm_on=not args.no_llm, progress=progress)
    except BlockingDataError as e:
        print("Run stopped: blocking data-quality issues")
        for i in e.issues:
            print(f"  {i.rule} {i.file or ''} {i.message}")
        return 2
    s = r["shortage"]
    print(f"\nRun {r['run_id']}  scenario {r['scenario']['id']}  seed {r['seed']}  data {r['data_hash'][:12]}"
          f"  config {r['config_hash']}  LLM {r['llm']['mode']}")
    if s.get("start_day") is not None:
        print(f"Shortage: {s['total_shortfall_units']:,} coils; need until day {s['need_end_day']}; " +
              ", ".join(f"{p['plant']} stockout day {p['stockout_day']}" for p in s["plants"]))
    print(f"Proposals {len(r['proposals'])}  conflicts {len(r['conflicts'])}  ({r['option_rule_text']})\n")
    print("option  label             fill   key    backorders  added cost   conf  head?  viol")
    for o in r["options"]:
        k = o["kpis"]
        print(f"  {o['option']}     {o['label']:16} {k['fill_rate']:.3f}  {k['fill_rate_key']:.3f}  "
              f"{k['backorders']:>10,.0f}  {o['extra_cost_inr']:>10,.0f}  {o['confidence']:.2f}  "
              f"{'yes' if o['needs_head_approval'] else 'no ':3}    {len(o['violations'])}")
    b = r["_baselines"]
    for m in ("reorder", "opt_only"):
        k = b[m]["kpis"]
        print(f"  {m:8} fill {k.fill_rate:.3f}  backorders {k.backorders:,.0f}  landed cost {k.total_landed_cost:,.0f}")
    c = next(o for o in r["options"] if o["option"] == "C")
    print(f"\nOption C rationale ({c['rationale_source']}): {c['rationale']}")
    print(f"\nSaved to runs/{r['run_id']}/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
