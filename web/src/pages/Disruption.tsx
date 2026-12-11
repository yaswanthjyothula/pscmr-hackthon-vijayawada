import { Link } from "react-router-dom";
import { LineChart } from "../components/charts";
import { Icon } from "../components/Icon";
import { RunControls, RunProgress } from "../components/RunSetup";
import { PageHead } from "../components/Shell";
import { Card, ErrorBox, Loading } from "../components/ui";
import { useNetwork } from "../lib/hooks";
import { DQ_TITLE, dayLabel, int, nodeName, range } from "../lib/format";
import { useApp } from "../lib/store";
import type { DQIssue, NetworkView, Scenario, Shortage } from "../lib/types";

export function scenarioHeadline(s: Scenario) {
  const d = s.disruptions?.[0];
  if (!d) return "No disruption: normal operations";
  const days = d.end_day - d.start_day + 1;
  const what = d.capacity_factor === 0 ? "shut" : `at ${Math.round(d.capacity_factor * 100)}% capacity`;
  return `${nodeName(d.supplier_id)} ${what} for ${days} days`;
}

export function DqList({ issues, limit }: { issues: DQIssue[]; limit?: number }) {
  if (!issues.length) {
    return <p style={{ padding: "14px 16px", fontSize: 13 }} className="t2"><Icon name="checkCircle" size={16} color="var(--green)" style={{ verticalAlign: "-3px", marginRight: 6 }} />All 8 data-quality rules passed.</p>;
  }
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {issues.slice(0, limit).map((i, k) => (
        <li key={k} style={{ display: "flex", gap: 12, padding: "14px 16px", borderBottom: "1px solid var(--border)" }}>
          <Icon name="warn" color={i.severity === "BLOCKING" ? "var(--red)" : "var(--amber)"} stroke={2} style={{ flex: "none", marginTop: 2 }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1, minWidth: 0 }}>
            <strong style={{ fontSize: 13 }}>{i.rule} · {DQ_TITLE[i.rule] ?? "Data issue"}{i.node_id ? ` · ${nodeName(i.node_id)}` : ""}</strong>
            <span className="t2" style={{ fontSize: 13 }}>{i.message}</span>
            <span className="muted" style={{ fontSize: 12 }}>{i.file}{i.row != null ? ` · row ${i.row}` : ""} · {i.handling}</span>
          </div>
          <span className={i.severity === "BLOCKING" ? "chip chip-bad" : "chip chip-warn"} style={{ alignSelf: "flex-start" }}>{i.severity === "BLOCKING" ? "Blocking" : "Warning"}</span>
        </li>
      ))}
    </ul>
  );
}

function timeline(s: Scenario, sh: Shortage, dq: DQIssue[]) {
  const d = s.disruptions?.[0];
  const ev: [number, string][] = [];
  if (!d) return ev;
  ev.push([d.start_day, `${nodeName(d.supplier_id)} capacity drops to ${Math.round(d.capacity_factor * 100)}% (supplier feed).`]);
  if (s.notice_day != null && s.notice_day !== d.start_day) ev.push([s.notice_day, "Disruption confirmed to the planner."]);
  sh.plants.forEach((p) => p.stockout_day != null && ev.push([p.stockout_day, `${nodeName(p.plant)} runs out of coils without action.`]));
  if (s.demand_shock) ev.push([s.demand_shock.start_day, `Demand ×${s.demand_shock.factor.toFixed(2)} until day ${s.demand_shock.end_day}.`]);
  if (s.s2_capacity_factor != null && s.s2_capacity_factor < 1) ev.push([d.start_day, `S2 Coimbatore spare capacity cut to ${Math.round(s.s2_capacity_factor * 100)}%.`]);
  ev.push([d.end_day + 1, `${nodeName(d.supplier_id)} restarts.`]);
  if (dq.length) ev.push([d.start_day, `${dq.length} data-quality warning${dq.length > 1 ? "s" : ""} raised on input files.`]);
  return ev.sort((a, b) => a[0] - b[0]);
}

export function supplierFacts(net: NetworkView, id: string) {
  const s = net.suppliers.find((x) => x.id === id);
  if (!s) return null;
  const total = net.suppliers.reduce((t, x) => t + x.base_capacity, 0);
  return { s, share: s.base_capacity / total };
}

export function Disruption() {
  const { seed, scenarioId, run } = useApp();
  const { data, error, loading } = useNetwork(seed, scenarioId);
  const sameRun = run && run.status !== "RUNNING" && run.scenario?.id === scenarioId && run.seed === seed && run.options?.length;
  if (error) return <ErrorBox>Could not load the scenario: {error}. Is the API running on port 8000?</ErrorBox>;
  if (loading || !data) return <Loading label="Loading scenario" />;
  const s = data.scenario, sh = data.shortage, d = s.disruptions?.[0];
  const warnings = data.dq_issues;
  const sup = d ? supplierFacts(data.network, d.supplier_id) : null;
  const ev = timeline(s, sh, warnings);
  const plants = data.network.plant_capacity;
  const compOnHand = (p: string) => data.network.inventory.find((i) => i.node === p && i.sku === "COMP-1");

  const c = sameRun ? run!.methods["openchain_C"]?.series : null;
  const na = sameRun ? run!.methods["no_action"]?.series : null;

  return (
    <>
      <PageHead
        crumbs={[{ label: "Disruptions", to: "/app/disruption" }, { label: `${s.id} · ${s.name}` }]}
        title={d ? `${scenarioHeadline(s)}` : "No active disruption"}
        chips={<>{d ? <span className="pill rejected">Active disruption</span> : <span className="pill approved">Normal</span>}<span className="chip chip-n mono">{s.id}</span></>}
        sub={d ? <>{s.description} Detected {dayLabel(s.notice_day ?? d.start_day)} (day {s.notice_day ?? d.start_day}). Run the agents to get costed recovery options.</> : s.description}
        actions={<Link className="btn btn-outline" to="/app/network">View on map</Link>}
      />
      <div className="card card-pad"><RunControls /></div>
      {run && <RunProgress />}
      {run && run.status !== "RUNNING" && run.scenario?.id !== scenarioId && (
        <div className="banner banner-amber"><Icon name="info" color="var(--amber)" />The latest run ({run.run_id}) is for {run.scenario?.id}. Run the agents to analyse {scenarioId}.</div>
      )}

      {d ? (
        <div className="grid-3">
          <Card title="What happened" right={<span className="muted" style={{ fontSize: 12 }}>{ev.length} events</span>}>
            <ol style={{ listStyle: "none", margin: 0, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12, fontSize: 13 }}>
              {ev.map(([day, txt], i) => (
                <li key={i} style={{ display: "grid", gridTemplateColumns: "64px minmax(0,1fr)", gap: 10 }}>
                  <span className="num muted">Day {day}</span><span>{txt}</span>
                </li>
              ))}
            </ol>
          </Card>
          <Card title="Affected supplier" right={<span className="chip chip-bad">Critical</span>}>
            {sup && (
              <dl style={{ margin: 0, padding: "14px 16px", display: "grid", gridTemplateColumns: "auto minmax(0,1fr)", gap: "8px 16px", fontSize: 13 }}>
                <dt className="muted">Supplier</dt><dd style={{ margin: 0, fontWeight: 600 }}>{nodeName(d.supplier_id)}</dd>
                <dt className="muted">Component</dt><dd style={{ margin: 0 }}>Motor coil (COMP-1), 1 per fan</dd>
                <dt className="muted">Capacity</dt><dd style={{ margin: 0 }} className="num">{int(sup.s.base_capacity)} coils/day · {Math.round(sup.share * 100)}% of supply</dd>
                <dt className="muted">Outage</dt><dd style={{ margin: 0 }} className="num">{d.end_day - d.start_day + 1} days · {range(d.start_day, d.end_day)}</dd>
                <dt className="muted">Unit cost</dt><dd style={{ margin: 0 }} className="num">₹{int(sup.s.unit_cost)} · reliability {Math.round(sup.s.reliability * 100)}%</dd>
                <dt className="muted">Supplies</dt><dd style={{ margin: 0 }}>{data.network.lanes.filter((l) => l.from_id === d.supplier_id && l.mode === "NORMAL").map((l) => nodeName(l.to_id)).join(", ")}</dd>
              </dl>
            )}
          </Card>
          <Card title="Shortage summary" right={<span className="muted" style={{ fontSize: 12 }}>No action</span>}>
            <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span className="kpi-val num" style={{ color: "var(--red)" }}>{int(sh.total_shortfall_units)}</span><span className="muted">coils short at the stockouts</span>
              </div>
              {sh.plants.map((p) => (
                <div key={p.plant} className="spread" style={{ fontSize: 13 }}>
                  <span>{nodeName(p.plant)} stockout</span>
                  <strong>{p.stockout_day != null ? `${dayLabel(p.stockout_day)} · day ${p.stockout_day}` : "No stockout"}</strong>
                </div>
              ))}
              {sh.replacement_need_units > 0 && (
                <div className="spread" style={{ fontSize: 13 }}><span>{nodeName(sh.disrupted_supplier)} cannot catch up</span><strong>{int(sh.replacement_need_units)} coils from others</strong></div>
              )}
              {s.demand_shock && <div className="spread" style={{ fontSize: 13 }}><span>Demand shock</span><strong>+{Math.round((s.demand_shock.factor - 1) * 100)}% · {range(s.demand_shock.start_day, s.demand_shock.end_day)}</strong></div>}
            </div>
          </Card>
        </div>
      ) : (
        <div className="banner banner-green"><Icon name="checkCircle" color="var(--green)" />Normal operations: no supplier is disrupted in {s.id}. Running the agents still shows the baseline plan and KPIs.</div>
      )}

      {d && (
        <Card title="Projected motor-coil stock per plant" sub={c ? "End-of-day coils · OpenChAIn option C vs no action" : "Run the agents to compare option C with no action"}>
          <div style={{ padding: 16 }}>
            {c && na ? (
              <LineChart ariaLabel="Coil stock per plant, option C versus no action" band={[d.start_day, d.end_day]}
                marker={{ day: d.start_day, label: `${d.supplier_id} out` }}
                series={Object.keys(plants).flatMap((p, i) => [
                  { key: `${p}c`, label: `${nodeName(p)} · option C`, color: i ? "var(--chart-2)" : "var(--chart-1)", values: c.comp[p] },
                  { key: `${p}n`, label: `${nodeName(p)} · no action`, color: i ? "var(--chart-2)" : "var(--chart-1)", dash: "5 4", values: na.comp[p] },
                ])} />
            ) : (
              <div className="skel" style={{ height: 120, animation: "none", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-3)", fontSize: 13 }}>
                Chart appears after the run
              </div>
            )}
          </div>
        </Card>
      )}

      <div className="grid-2">
        <Card title="Plant exposure">
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">Plant</th><th scope="col" className="r">Build rate</th><th scope="col" className="r">Coils on hand</th><th scope="col">Stockout</th><th scope="col" className="r">Shortage</th></tr></thead>
            <tbody>
              {Object.keys(plants).map((p) => {
                const ps = sh.plants.find((x) => x.plant === p);
                const inv = compOnHand(p);
                const stale = warnings.some((w) => w.rule === "DQ-06" && w.node_id === p);
                return (
                  <tr key={p}>
                    <th scope="row">{nodeName(p)}</th>
                    <td className="r num">{int(plants[p])} fans/day</td>
                    <td className="r num">{int(inv?.on_hand)} coils{stale && <span className="chip chip-warn" style={{ marginLeft: 6, minHeight: 18, fontSize: 10 }}>stale</span>}</td>
                    <td>{ps?.stockout_day != null ? <span className="chip chip-bad">{dayLabel(ps.stockout_day)}</span> : <span className="chip chip-ok">None</span>}</td>
                    <td className="r num">{int(ps?.shortfall_units ?? 0)} coils</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </Card>
        <Card title="Data-quality warnings" right={<span className={warnings.length ? "chip chip-warn" : "chip chip-ok"}>{warnings.filter((w) => w.severity === "WARNING").length} warnings · {warnings.filter((w) => w.severity === "BLOCKING").length} blocking</span>}>
          <DqList issues={warnings} />
        </Card>
      </div>
      {sh.assumptions.length > 0 && d && (
        <details className="card card-pad">
          <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>How the shortage is sized ({sh.assumptions.length} assumptions)</summary>
          <ul className="t2" style={{ fontSize: 13, marginTop: 10 }}>{sh.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </details>
      )}
    </>
  );
}
