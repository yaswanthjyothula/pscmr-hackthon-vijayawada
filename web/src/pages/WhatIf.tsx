import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LineChart, METHOD_STYLE } from "../components/charts";
import { PageHead } from "../components/Shell";
import { Card, ErrorBox } from "../components/ui";
import { api, type CustomDisruption } from "../lib/api";
import { dayLabel, int, lakh, nodeName, pct } from "../lib/format";
import { useAsync } from "../lib/hooks";
import { canRun, useApp } from "../lib/store";
import type { RunView } from "../lib/types";

const DEFAULT: CustomDisruption = { supplier: "S1", start_day: 10, duration: 7, capacity_factor: 0, demand_shock_pct: 0, s2_capacity_factor: 1 };

export function WhatIf() {
  const { seed, setSeed, role, person, meta, setRunId, scenariosTick, showToast } = useApp();
  const [p, setP] = useState<CustomDisruption>(DEFAULT);
  const [budget, setBudget] = useState<number | null>(null);
  const [res, setRes] = useState<RunView | null>(null);
  const [rid, setRid] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savedQuery = useAsync(() => api.savedWhatIf(), [scenariosTick]);
  const saved = savedQuery.data ?? [];
  const set = <K extends keyof CustomDisruption>(k: K, v: CustomDisruption[K]) => setP({ ...p, [k]: v });

  useEffect(() => {
    if (!rid) return;
    let alive = true;
    const tick = async () => {
      try {
        const r = await api.run(rid);
        if (!alive) return;
        setRes(r);
        if (r.status === "RUNNING") setTimeout(tick, 700);
      } catch (e) { if (alive) setErr((e as Error).message); }
    };
    tick();
    return () => { alive = false; };
  }, [rid]);

  const run = async () => {
    setErr(null); setRes(null);
    try {
      const r = await api.startRun({ seed, scenario_id: "CUSTOM", custom: p, llm: false, planner: person, role,
        limits: { expedite_budget_inr: budget } });
      setRid(r.run_id);
    } catch (e) { setErr((e as Error).message); }
  };

  const busy = res?.status === "RUNNING";
  const c = res?.options?.find((o) => o.option === "C");
  const na = res?.methods?.no_action;
  const blended = meta ? 0.3 * meta.service_targets.KEY + 0.7 * meta.service_targets.STANDARD : 0.94;
  const end = p.start_day + p.duration - 1;

  const save = async () => {
    const name = `WI-${String(saved.length + 1).padStart(2, "0")} · ${p.supplier} ${p.duration}d${p.demand_shock_pct ? ` · demand ${p.demand_shock_pct > 0 ? "+" : ""}${p.demand_shock_pct}%` : ""}`;
    setSaving(true);
    try {
      await api.saveWhatIf({
        name, seed, params: p, expedite_budget_inr: budget,
        fill_rate: c?.kpis.fill_rate ?? null, extra_cost_inr: c?.extra_cost_inr ?? null,
        run_id: res?.run_id ?? null, planner: person, role,
      });
      savedQuery.reload();
      showToast({ title: "What-if scenario saved", sub: "Synced across your team" });
    } catch (e) { setErr((e as Error).message); } finally { setSaving(false); }
  };

  const remove = async (key: string) => {
    try {
      await api.deleteWhatIf(key);
      savedQuery.reload();
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <PageHead crumbs={[{ label: "Planner workspace", to: "/app/control-tower" }, { label: "What-if scenarios" }]} title="What-if scenario builder"
        sub="Stress-test the network before the next disruption. What-if runs use template explanations and never create tasks unless a plan is approved."
        actions={<>
          <button type="button" className="btn btn-outline" onClick={save} disabled={!c || saving || !canRun(role)}>{saving ? "Saving…" : "Save scenario"}</button>
          <button type="button" className="btn btn-primary" onClick={run} disabled={busy || !canRun(role)}>{busy ? "Running…" : "Run scenario"}</button>
        </>} />
      {err && <ErrorBox>{err}</ErrorBox>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(280px, 360px) minmax(0, 1fr)", gap: 20 }} className="wi-grid">
        <Card title="Parameters">
          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 18 }}>
            <div>
              <label className="lbl" htmlFor="wi-s">Disrupted supplier</label>
              <select id="wi-s" className="input" value={p.supplier} onChange={(e) => set("supplier", e.target.value)}>
                <option value="S1">S1 Pune (critical)</option><option value="S2">S2 Coimbatore</option><option value="S3">S3 Ahmedabad</option>
              </select>
            </div>
            <div>
              <div className="spread"><label className="lbl" htmlFor="wi-st">Start day</label><strong className="num" style={{ fontSize: 13 }}>Day {p.start_day} · {dayLabel(p.start_day)}</strong></div>
              <input id="wi-st" type="range" min={1} max={30} value={p.start_day} onChange={(e) => set("start_day", Number(e.target.value))} />
            </div>
            <div>
              <div className="spread"><label className="lbl" htmlFor="wi-d">Duration</label><strong className="num" style={{ fontSize: 13 }}>{p.duration} days · to day {end}</strong></div>
              <input id="wi-d" type="range" min={1} max={14} value={p.duration} onChange={(e) => set("duration", Number(e.target.value))} />
            </div>
            <div>
              <div className="spread"><label className="lbl" htmlFor="wi-cf">Remaining capacity</label><strong className="num" style={{ fontSize: 13 }}>{pct(p.capacity_factor)}</strong></div>
              <input id="wi-cf" type="range" min={0} max={0.9} step={0.1} value={p.capacity_factor} onChange={(e) => set("capacity_factor", Number(e.target.value))} />
            </div>
            <div>
              <div className="spread"><label className="lbl" htmlFor="wi-ds">Demand shock</label><strong className="num" style={{ fontSize: 13 }}>{p.demand_shock_pct > 0 ? "+" : ""}{p.demand_shock_pct}%</strong></div>
              <input id="wi-ds" type="range" min={-30} max={50} step={5} value={p.demand_shock_pct} onChange={(e) => set("demand_shock_pct", Number(e.target.value))} />
              <div className="muted num spread" style={{ fontSize: 11 }}><span>−30%</span><span>+50%</span></div>
            </div>
            <div>
              <div className="spread"><label className="lbl" htmlFor="wi-s2">Alternate supplier capacity (S2)</label><strong className="num" style={{ fontSize: 13 }}>{pct(p.s2_capacity_factor)} of contract</strong></div>
              <input id="wi-s2" type="range" min={0} max={2} step={0.25} value={p.s2_capacity_factor} onChange={(e) => set("s2_capacity_factor", Number(e.target.value))} />
            </div>
            <div>
              <div className="spread"><label className="lbl" htmlFor="wi-b">Expedite budget</label><strong className="num" style={{ fontSize: 13 }}>{budget == null ? "No cap" : lakh(budget)}</strong></div>
              <input id="wi-b" type="range" min={0} max={10} step={0.5} value={budget == null ? 10 : budget / 1e5} onChange={(e) => { const v = Number(e.target.value); setBudget(v >= 10 ? null : v * 1e5); }} />
            </div>
          </div>
        </Card>
        <div className="stack">
          <Card title="Results preview" sub={res ? `${res.run_id} · seed ${res.seed} · ${res.status === "RUNNING" ? res.stage ?? "running" : "complete"}` : "Set the parameters and run"}
            right={c && <button type="button" className="btn btn-outline btn-sm" onClick={() => setRunId(res!.run_id)}>Open as current run</button>}>
            {busy && <div style={{ padding: 16 }}><div className="progress"><span style={{ width: `${Math.round((res?.progress ?? 0) * 100)}%` }} /></div></div>}
            {res?.status === "BLOCKED" && <div className="banner banner-red" style={{ margin: 16 }}>Blocked by data-quality rules: {res.error?.message}</div>}
            {res?.status === "FAILED" && <div className="banner banner-red" style={{ margin: 16 }}>{res.error?.message}</div>}
            {c && na ? (
              <>
                <div className="grid-kpi" style={{ padding: 16 }}>
                  <div><span className="kpi-label">Shortage</span><div className="kpi-val num">{int(res!.shortage.total_shortfall_units)}<span className="kpi-unit">coils</span></div></div>
                  <div><span className="kpi-label">Fill rate · no action</span><div className="kpi-val num" style={{ color: "var(--red)" }}>{pct(na.kpis.fill_rate)}</div></div>
                  <div><span className="kpi-label">Fill rate · option C</span><div className="kpi-val num" style={{ color: c.kpis.fill_rate >= blended ? "var(--green)" : "var(--amber)" }}>{pct(c.kpis.fill_rate)}</div></div>
                  <div><span className="kpi-label">Added cost</span><div className="kpi-val num">{lakh(c.extra_cost_inr).replace(" lakh", "")}<span className="kpi-unit">lakh</span></div></div>
                  <div><span className="kpi-label">Recovery</span><div className="kpi-val num">{c.kpis.recovery_time ?? "–"}<span className="kpi-unit">{c.kpis.recovery_time != null ? "days" : "not in horizon"}</span></div></div>
                </div>
                <div style={{ padding: "0 16px 16px" }}>
                  <LineChart ariaLabel="Backlog: option C vs no action vs baselines" band={[p.start_day, end]}
                    series={(["no_action", "reorder", "opt_only", "openchain_C"] as const).filter((m) => res!.methods[m]).map((m) => ({ key: m, label: METHOD_STYLE[m].label, color: METHOD_STYLE[m].color, dash: METHOD_STYLE[m].dash, values: res!.methods[m].series.backlog }))} />
                </div>
                <p className="t2" style={{ padding: "0 16px 16px", fontSize: 13 }}>{c.rationale}</p>
                {res!.shortage.plants.filter((x) => x.stockout_day != null).map((x) => <p key={x.plant} className="muted" style={{ padding: "0 16px 6px", fontSize: 12 }}>{nodeName(x.plant)} runs out on {dayLabel(x.stockout_day)} without action.</p>)}
                <div style={{ padding: "0 16px 16px" }}><Link to="/app/plans" onClick={() => setRunId(res!.run_id)}>Review all three options →</Link></div>
              </>
            ) : !busy && <p className="t2" style={{ padding: 16, fontSize: 13 }}>No result yet.</p>}
          </Card>
          <Card title="Saved scenarios" sub="Shared across planners and synced in real time · click a row to load its parameters">
            {saved.length ? (
              <div className="tbl-wrap"><table className="t">
                <thead><tr><th scope="col">Scenario</th><th scope="col" className="r">Fill rate (C)</th><th scope="col" className="r">Added cost</th><th scope="col">Saved by</th><th scope="col"><span className="sr-only">Delete</span></th></tr></thead>
                <tbody>{saved.map((s) => (
                  <tr key={s.scenario_key} style={{ cursor: "pointer" }} onClick={() => { setP(s.params); setBudget(s.expedite_budget_inr); setSeed(s.seed); }} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && (setP(s.params), setBudget(s.expedite_budget_inr), setSeed(s.seed))}>
                    <th scope="row">{s.name}<div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>seed {s.seed}</div></th>
                    <td className="r num">{pct(s.fill_rate ?? undefined)}</td>
                    <td className="r num">{lakh(s.extra_cost_inr ?? undefined)}</td>
                    <td className="muted">{s.created_by} · {new Date(s.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td>
                    <td>{canRun(role) && <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); remove(s.scenario_key); }} aria-label={`Delete ${s.name}`}>Remove</button>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <p className="t2" style={{ padding: 16, fontSize: 13 }}>Nothing saved yet.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
