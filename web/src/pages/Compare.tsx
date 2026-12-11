import { useState } from "react";
import { LineChart, METHOD_STYLE, StackedBars, TableToggle } from "../components/charts";
import { PageHead } from "../components/Shell";
import { Card, Loading, NeedsRun } from "../components/ui";
import { useAsync } from "../lib/hooks";
import { api, downloadAuditCsv } from "../lib/api";
import { dateTimeOf, int, lakh, lakhBig, pct } from "../lib/format";
import { useApp } from "../lib/store";
import type { KPIs } from "../lib/types";

const METHODS = ["no_action", "reorder", "opt_only", "openchain_C"] as const;
const EVAL_METHODS = [["reorder", "Reorder rule"], ["opt_only", "Optimization only"], ["openchain", "OpenChAIn (option C)"]] as const;

type Row = { key: string; label: string; get: (k: KPIs) => number | null; fmt: (v: number | null) => string; better: "low" | "high" };
const ROWS: Row[] = [
  { key: "fill_rate", label: "Fill rate", get: (k) => k.fill_rate, fmt: (v) => pct(v, 1), better: "high" },
  { key: "fill_rate_key", label: "Key-account fill rate", get: (k) => k.fill_rate_key, fmt: (v) => pct(v, 1), better: "high" },
  { key: "backorders", label: "Backorders (unit-days)", get: (k) => k.backorders, fmt: (v) => int(v), better: "low" },
  { key: "total_landed_cost", label: "Total landed cost", get: (k) => k.total_landed_cost, fmt: (v) => lakhBig(v), better: "low" },
  { key: "recovery_time", label: "Recovery time", get: (k) => k.recovery_time, fmt: (v) => (v == null ? "Not recovered" : `${v} days`), better: "low" },
  { key: "inventory_days", label: "Inventory days", get: (k) => k.inventory_days, fmt: (v) => (v == null ? "–" : `${v.toFixed(1)} days`), better: "low" },
  { key: "lost_sales_units", label: "Lost sales (units)", get: (k) => k.lost_sales_units, fmt: (v) => int(v), better: "low" },
  { key: "constraint_violations", label: "Constraint violations", get: (k) => k.constraint_violations, fmt: (v) => int(v), better: "low" },
  { key: "runtime_s", label: "Runtime", get: (k) => k.runtime_s, fmt: (v) => (v == null ? "–" : `${v.toFixed(2)} s`), better: "low" },
];

const COST_GROUPS = [
  { key: "goods", label: "Purchase and production", color: "var(--chart-1)", parts: ["purchase", "production"] },
  { key: "move", label: "Transport, expedite, activation", color: "var(--chart-2)", parts: ["transport", "expedite", "activation"] },
  { key: "hold", label: "Holding", color: "var(--chart-3)", parts: ["holding"] },
  { key: "service", label: "Backorder penalty and lost sales", color: "var(--chart-4)", parts: ["backorder_penalty", "lost_sales"] },
];

export function Compare() {
  const { run, runId, meta } = useApp();
  const ev = useAsync(() => api.evaluation(), []);
  const [evScen, setEvScen] = useState("SC-1");
  const [metric, setMetric] = useState<"dc_inventory" | "backlog">("backlog");
  const ready = run && run.status !== "RUNNING" && run.methods && run.methods.no_action;

  const evalCard = (
    <Card title="Evaluation across seeds" sub={ev.data?.available ? `Mean ± SD over ${ev.data.seeds?.length} seeds · generated ${ev.data.generated ? dateTimeOf(ev.data.generated) : ""} · stability = demand ±${Math.round((ev.data.stability_perturbation ?? 0.05) * 100)}%` : "Run evaluate.py to create results/summary.json"}
      right={ev.data?.available && <div className="seg" role="group" aria-label="Scenario">{ev.data.scenarios?.map((s) => <button key={s} type="button" className={s === evScen ? "on" : ""} onClick={() => setEvScen(s)}>{s}</button>)}</div>}>
      {ev.loading ? <div className="skel" style={{ height: 160, margin: 16 }} /> : ev.data?.available && ev.data.summary?.[evScen] ? (
        <div className="tbl-wrap"><table className="t">
          <thead><tr><th scope="col">KPI</th>{EVAL_METHODS.map(([, l]) => <th key={l} scope="col" className="r">{l}</th>)}</tr></thead>
          <tbody>
            {[...ROWS.filter((r) => r.key !== "lost_sales_units"), { key: "stability", label: "Recommendation stability", fmt: (v: number | null) => pct(v, 1), better: "high" as const, get: () => null }].map((r) => {
              const cells = EVAL_METHODS.map(([m]) => {
                const x = ev.data!.summary![evScen][m]?.[r.key];
                return x && typeof x === "object" ? x : null;
              });
              const means = cells.map((c) => c?.mean ?? null);
              const valid = means.filter((v): v is number => v != null);
              const best = valid.length ? (r.better === "high" ? Math.max(...valid) : Math.min(...valid)) : null;
              const recShare = EVAL_METHODS.map(([m]) => ev.data!.summary![evScen][m]?.recovered_share as number | undefined);
              return (
                <tr key={r.key}>
                  <th scope="row">{r.label}</th>
                  {cells.map((c, i) => (
                    <td key={i} className="r num" style={{ fontWeight: c?.mean === best && valid.length > 1 ? 700 : 400, color: c?.mean === best && valid.length > 1 ? "var(--green)" : undefined }}>
                      {c?.mean == null ? (r.key === "recovery_time" ? "Not recovered" : "–") : r.fmt(c.mean)}
                      {c?.sd != null && c.mean != null && r.key !== "constraint_violations" && <span className="muted" style={{ fontWeight: 400, fontSize: 11 }}> ±{r.key.includes("fill") || r.key === "stability" ? pct(c.sd, 1) : r.key === "total_landed_cost" ? lakh(c.sd) : c.sd.toFixed(1)}</span>}
                      {r.key === "recovery_time" && recShare[i] != null && recShare[i]! < 1 && <span className="muted" style={{ fontSize: 11, display: "block" }}>{pct(recShare[i]!)} of seeds recovered</span>}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table></div>
      ) : <p className="t2" style={{ padding: 16, fontSize: 13 }}>{ev.data?.hint ?? "No evaluation results yet."} Command: <span className="code">python evaluate.py --seeds 20</span></p>}
      <p className="muted" style={{ padding: "8px 16px 14px", fontSize: 12 }}>
        Optimization-only sees the whole disruption from day 0 (perfect foresight) and acts before the alert, so it is an upper bound, not a peer.
        OpenChAIn plans only from the day the disruption is known.
      </p>
    </Card>
  );

  if (!runId || !ready) {
    return (
      <>
        <PageHead crumbs={[{ label: "Planner workspace", to: "/app/control-tower" }, { label: "Compare methods" }]} title="Compare methods"
          sub="Reorder-rule planning vs optimization-only vs OpenChAIn, simulated on the same disruption." />
        {runId && !ready ? <Loading /> : <NeedsRun what="single-run comparisons" />}
        {evalCard}
      </>
    );
  }

  const ms = METHODS.filter((m) => run!.methods[m]);
  const best = (r: Row) => {
    const v = ms.filter((m) => m !== "no_action").map((m) => r.get(run!.methods[m].kpis)).filter((x): x is number => x != null);
    return v.length ? (r.better === "high" ? Math.max(...v) : Math.min(...v)) : null;
  };
  const d = run!.scenario.disruptions?.[0];
  const eff = meta?.effort_model;

  return (
    <>
      <PageHead crumbs={[{ label: "Planner workspace", to: "/app/control-tower" }, { label: "Compare methods" }]} title="Compare methods"
        sub={`Same simulator, same data: ${run!.scenario.id} · seed ${run!.seed} · run ${run!.run_id} · 42-day horizon`}
        actions={<button type="button" className="btn btn-outline" onClick={() => downloadAuditCsv(run!.run_id)}>Export audit CSV</button>} />

      <Card title="KPI comparison" sub="Best value among the three planning methods in bold green · no action shown for reference">
        <div className="tbl-wrap"><table className="t">
          <thead><tr><th scope="col">KPI</th>{ms.map((m) => <th key={m} scope="col" className="r">{METHOD_STYLE[m].label}</th>)}</tr></thead>
          <tbody>
            {ROWS.map((r) => {
              const b = best(r);
              return (
                <tr key={r.key}>
                  <th scope="row">{r.label}</th>
                  {ms.map((m) => {
                    const v = r.get(run!.methods[m].kpis);
                    const isBest = m !== "no_action" && v != null && v === b;
                    return <td key={m} className="r num" style={{ fontWeight: isBest ? 700 : 400, color: isBest ? "var(--green)" : m === "no_action" ? "var(--text-3)" : undefined }}>{r.fmt(v)}</td>;
                  })}
                </tr>
              );
            })}
            {eff && ms.length === 4 && (
              <tr>
                <th scope="row">Planner effort per disruption <span className="muted" style={{ fontWeight: 400 }}>(estimate)</span></th>
                <td className="r num muted">–</td><td className="r num">{eff.manual.hours} h · {lakh(eff.manual.cost_inr)}</td>
                <td className="r num">–</td><td className="r num" style={{ fontWeight: 700, color: "var(--teal)" }}>{eff.openchain.hours} h · {lakh(eff.openchain.cost_inr)}</td>
              </tr>
            )}
          </tbody>
        </table></div>
      </Card>

      <Card title={metric === "backlog" ? "Backlog over time" : "Warehouse stock over time"} sub="Units at end of day, all warehouses"
        right={<div className="seg" role="group" aria-label="Metric"><button type="button" className={metric === "backlog" ? "on" : ""} onClick={() => setMetric("backlog")}>Backlog</button><button type="button" className={metric === "dc_inventory" ? "on" : ""} onClick={() => setMetric("dc_inventory")}>Warehouse stock</button></div>}>
        <div style={{ padding: 16 }}>
          <TableToggle
            chart={<LineChart ariaLabel={`${metric} by method`} band={d ? [d.start_day, d.end_day] : null}
              series={ms.map((m) => ({ key: m, label: METHOD_STYLE[m].label, color: METHOD_STYLE[m].color, dash: METHOD_STYLE[m].dash, values: run!.methods[m].series[metric] }))} />}
            table={
              <div className="tbl-wrap" style={{ maxHeight: 300, overflowY: "auto" }}><table className="t">
                <thead><tr><th scope="col">Day</th>{ms.map((m) => <th key={m} scope="col" className="r">{METHOD_STYLE[m].label}</th>)}</tr></thead>
                <tbody>{run!.days.map((day, i) => <tr key={day.day}><th scope="row">{day.day} · {day.label}</th>{ms.map((m) => <td key={m} className="r num">{int(run!.methods[m].series[metric][i])}</td>)}</tr>)}</tbody>
              </table></div>
            } />
        </div>
      </Card>

      <Card title="Cost breakdown" sub="Total landed cost over the horizon, grouped into four categories">
        <div style={{ padding: 16 }}>
          <StackedBars ariaLabel="Cost breakdown by method" fmt={(v) => lakhBig(v)} keys={COST_GROUPS}
            rows={ms.map((m) => ({ key: m, label: METHOD_STYLE[m].label, values: Object.fromEntries(COST_GROUPS.map((g) => [g.key, g.parts.reduce((s, p) => s + (run!.methods[m].kpis.cost_breakdown[p] ?? 0), 0)])) }))} />
        </div>
      </Card>
      {evalCard}
    </>
  );
}
