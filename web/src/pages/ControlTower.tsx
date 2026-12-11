import { Link } from "react-router-dom";
import { Spark } from "../components/charts";
import { IndiaMap } from "../components/IndiaMap";
import { RunControls } from "../components/RunSetup";
import { PageHead, useCounts } from "../components/Shell";
import { AiBadge, Card, Conf, ErrorBox, Kpi, Loading, StatusPill } from "../components/ui";
import { useAsync, useNetwork } from "../lib/hooks";
import { api } from "../lib/api";
import { AGENT_LABEL, dayLabel, dom, dow, int, lakh, lakhBig, nodeName, pct, timeOf } from "../lib/format";
import { useApp } from "../lib/store";
import { scenarioHeadline } from "./Disruption";

export function ControlTower() {
  const { seed, scenarioId, run, meta, auditTick } = useApp();
  const { data, error, loading } = useNetwork(seed, scenarioId);
  const counts = useCounts();
  const audit = useAsync(() => api.audit(), [run?.status, run?.run_id, auditTick]);
  if (error) return <ErrorBox>Could not reach the OpenChAIn API: {error}. Start it with <span className="code">uvicorn api.server:app --port 8000</span>.</ErrorBox>;
  if (loading || !data) return <Loading label="Loading control tower" />;
  const s = data.scenario, d = s.disruptions?.[0], sh = data.shortage;
  const ready = run && run.status !== "RUNNING" && run.options?.length && run.scenario.id === scenarioId && run.seed === seed;
  const na = ready ? run!.methods.no_action : null;
  const optC = ready ? run!.options.find((o) => o.option === "C")! : null;
  const blended = meta ? 0.3 * meta.service_targets.KEY + 0.7 * meta.service_targets.STANDARD : 0.94;
  const known = s.notice_day ?? d?.start_day ?? 0;

  const dcRisk = ready
    ? ((run!.agents.find((a) => a.agent === "demand")?.tool_results as { demand_at_risk?: { by_dc?: Record<string, { at_risk: number; key_at_risk: number }> } })?.demand_at_risk?.by_dc ?? {})
    : {};
  // first day a warehouse has backlog in the no-action simulation
  const firstShort = (dc: string) => { const b = na?.series.backlog_by_dc[dc]; const i = b ? b.findIndex((v) => v >= 0.5) : -1; return i >= 0 ? i : null; };
  const risks = [
    ...sh.plants.filter((p) => p.stockout_day != null).map((p) => ({ day: p.stockout_day!, what: `${nodeName(p.plant)} · motor coils`, detail: `${p.cover_days.toFixed(1)} days of cover; line stops without supply`, qty: `−${int(p.shortfall_units)} coils`, bad: true })),
    ...Object.entries(dcRisk).filter(([dc, v]) => v.at_risk > 0 && firstShort(dc) != null).map(([dc, v]) => ({ day: firstShort(dc)!, what: `${nodeName(dc)} · fans`, detail: `${int(v.key_at_risk)} key-account units at risk`, qty: `${int(v.at_risk)} units`, bad: false })),
  ].sort((a, b) => a.day - b.day).slice(0, 6);

  const plantCover = sh.plants.map((p) => [nodeName(p.plant), `${p.cover_days.toFixed(1)} days`, p.cover_days < 4 ? "var(--red)" : "var(--amber)"] as const);
  const dcStock = data.network.inventory.filter((i) => i.node.startsWith("DC"));
  const dcTotals = Object.entries(dcStock.reduce<Record<string, number>>((a, i) => ({ ...a, [i.node]: (a[i.node] ?? 0) + i.on_hand }), {}));

  const disruptedLanes = d ? data.network.lanes.filter((l) => l.from_id === d.supplier_id && l.mode === "NORMAL").map((l) => ({ from: l.from_id, to: l.to_id, kind: "disrupted" as const })) : [];
  const normalLanes = data.network.lanes.filter((l) => l.mode === "NORMAL" && !data.network.suppliers.find((x) => x.id === l.from_id)?.is_alternate && l.from_id !== d?.supplier_id && !l.from_id.startsWith("DC"))
    .map((l) => ({ from: l.from_id, to: l.to_id, kind: "normal" as const }));

  return (
    <>
      <PageHead crumbs={[{ label: "Planner workspace", to: "/app/control-tower" }, { label: "Control tower" }]} title="Control tower"
        sub={<>Health of the VoltEdge network · {s.id} · seed {seed} · simulation day {known} of {data.days.length} ({dayLabel(known)})</>}
        actions={<Link className="btn btn-primary" to="/app/disruption">{d ? "Review disruption" : "Scenario setup"}</Link>} />

      {d ? (
        <section className="banner banner-red" aria-label="Active disruption" style={{ flexWrap: "wrap", padding: "16px 18px" }}>
          <span className="dot-pulse" />
          <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 520px", minWidth: 0 }}>
            <div className="row">
              <strong style={{ fontSize: 15 }}>{scenarioHeadline(s)}</strong>
              <span className="chip chip-bad">Severity: critical</span>
              {data.dq_issues.length > 0 && <span className="chip chip-warn">{data.dq_issues.length} data warning{data.dq_issues.length > 1 ? "s" : ""}</span>}
            </div>
            <span className="t2" style={{ fontSize: 13 }}>
              Days {d.start_day}–{d.end_day} ({dayLabel(d.start_day)} to {dayLabel(d.end_day)}) · shortage <strong className="num">{int(sh.total_shortfall_units)} coils</strong>
              {sh.plants.filter((p) => p.stockout_day != null).map((p) => <span key={p.plant}> · {nodeName(p.plant)} stockout <strong>{dayLabel(p.stockout_day)}</strong></span>)}
              {s.demand_shock ? <> · demand +{Math.round((s.demand_shock.factor - 1) * 100)}%</> : null}
            </span>
          </div>
          <div className="row"><Link className="btn btn-solid" to="/app/disruption">View details</Link><Link className="btn btn-primary" to={ready ? "/app/agents" : "/app/disruption"}>{ready ? "See agent proposals" : "Run agents"}</Link></div>
        </section>
      ) : (
        <div className="banner banner-green">No active disruption in {s.id}. KPIs show the normal plan once the agents have run.</div>
      )}

      {ready && na && optC ? (
        <section aria-label="Key indicators" className="grid-kpi">
          <Kpi label="Fill rate" value={(na.kpis.fill_rate * 100).toFixed(0)} unit="%" tag="No action" tagCls="pill rejected"
            delta={`Option C: ${pct(optC.kpis.fill_rate)} · target ${pct(blended)} blended`} deltaCls={na.kpis.fill_rate < blended ? "delta-bad" : "delta-good"}>
            <Spark values={na.series.served.map((v, i) => v / Math.max(1, na.series.demand[i]))} color="var(--red)" />
          </Kpi>
          <Kpi label="Backorders" value={int(na.kpis.backorders)} unit="unit-days" tag="No action" tagCls="pill rejected"
            delta={`Option C: ${int(optC.kpis.backorders)}`} deltaCls="delta-good">
            <Spark values={na.series.backlog} color="var(--red)" />
          </Kpi>
          <Kpi label="Total landed cost" value={lakhBig(optC.kpis.total_landed_cost).replace(" lakh", "")} unit="lakh" tag="Option C" tagCls="pill info"
            delta={`No action ${lakhBig(na.kpis.total_landed_cost)}`} deltaCls={optC.kpis.total_landed_cost <= na.kpis.total_landed_cost ? "delta-good" : "delta-warn"} />
          <Kpi label="Recovery time" value={na.kpis.recovery_time ?? "–"} unit={na.kpis.recovery_time != null ? "days" : "not recovered"} tag="No action" tagCls="pill rejected"
            delta={`Option C: ${optC.kpis.recovery_time != null ? `${optC.kpis.recovery_time} days` : "not within horizon"}`} deltaCls="delta-warn" />
          <Kpi label="Inventory days" value={optC.kpis.inventory_days.toFixed(1)} unit="days" tag="Option C" tagCls="pill info"
            delta={`No action ${na.kpis.inventory_days.toFixed(1)} days`} deltaCls="delta-warn" />
          <Kpi label="Constraint violations" value={optC.kpis.constraint_violations} tag="Option C" tagCls="pill info"
            delta={optC.kpis.constraint_violations ? "See plan options" : "All hard constraints met"} deltaCls={optC.kpis.constraint_violations ? "delta-bad" : "delta-good"} />
        </section>
      ) : (
        <div className="card card-pad stack">
          <strong>Projected KPIs need a run</strong>
          <span className="t2" style={{ fontSize: 13 }}>The simulator scores no action, the reorder rule, optimization-only and OpenChAIn options on the same scenario.</span>
          <RunControls compact />
        </div>
      )}

      <div className="grid-2">
        <Card title="Network health" right={<Link to="/app/network" style={{ fontSize: 12 }}>Open network map →</Link>}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: 16 }}>
            <div style={{ flex: "none" }}>
              <IndiaMap nodes={data.network.nodes} lanes={[...normalLanes, ...disruptedLanes]} disrupted={d ? [d.supplier_id] : []}
                atRisk={sh.plants.filter((p) => p.stockout_day != null).map((p) => p.plant)} height={330} showLabels={false} />
            </div>
            <div style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
              <div className="spread"><span className="row" style={{ gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: "50%", background: "var(--red)" }} />Suppliers</span><span className="num t2">{d ? 1 : 0} down · {data.network.suppliers.length - (d ? 1 : 0)} up</span></div>
              <div className="spread"><span className="row" style={{ gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--amber)" }} />Plants</span><span className="num t2">{sh.plants.filter((p) => p.stockout_day != null).length} at risk</span></div>
              <div className="spread"><span className="row" style={{ gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: "50%", background: "var(--chart-1)" }} />Warehouses</span><span className="num t2">{dcTotals.length} operating</span></div>
              <div className="divider" />
              {plantCover.map(([n, v, c]) => <div key={n} className="spread"><span>{n} coil cover</span><span className="num" style={{ color: c, fontWeight: 600 }}>{v}</span></div>)}
              {dcTotals.map(([dc, q]) => <div key={dc} className="spread"><span>{nodeName(dc)} on hand</span><span className="num">{int(q)} fans</span></div>)}
              {data.dq_issues.length > 0 && <Link to="/app/disruption" className="chip chip-warn" style={{ alignSelf: "flex-start" }}>{data.dq_issues.length} data warning{data.dq_issues.length > 1 ? "s" : ""}</Link>}
            </div>
          </div>
        </Card>
        <Card title="Upcoming stockout risks" right={<span className="muted" style={{ fontSize: 12 }}>No action</span>}>
          {risks.length ? (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {risks.map((r, i) => (
                <li key={i} className="list-row" style={{ gridTemplateColumns: "64px minmax(0,1fr) auto" }}>
                  <span style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "6px 0", borderRadius: 8, background: r.bad ? "var(--red-bg)" : "var(--amber-bg)", color: r.bad ? "var(--red)" : "var(--amber)" }}>
                    <span style={{ fontSize: 11, fontWeight: 600 }}>{dow(r.day)}</span><span className="num" style={{ fontSize: 16, fontWeight: 700 }}>{dom(r.day)}</span>
                  </span>
                  <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><strong style={{ fontSize: 13 }}>{r.what}</strong><span className="muted" style={{ fontSize: 12 }}>{r.detail}</span></span>
                  <span className="num" style={{ fontSize: 13, fontWeight: 600, color: r.bad ? "var(--red)" : "var(--amber)" }}>{r.qty}</span>
                </li>
              ))}
            </ul>
          ) : <p className="t2" style={{ padding: 16, fontSize: 13 }}>No stockouts projected.</p>}
          {!ready && d && <p className="muted" style={{ padding: "0 16px 14px", fontSize: 12 }}>Warehouse risks appear once the Demand agent has run.</p>}
        </Card>
      </div>

      <div className="grid-2">
        <Card title="Plans awaiting decision" right={<Link to="/app/plans" style={{ fontSize: 12 }}>All plans →</Link>}>
          {counts.runs.filter((r) => r.options).length ? (
            <div className="tbl-wrap"><table className="t">
              <thead><tr><th scope="col">Plan</th><th scope="col">Status</th><th scope="col" className="r">Added cost</th><th scope="col" className="r">Fill</th><th scope="col">Confidence</th></tr></thead>
              <tbody>
                {counts.runs.filter((r) => r.options).slice(0, 5).map((r) => {
                  const o = r.options!.find((x) => x.option === (r.decision?.option ?? "C"))!;
                  return (
                    <tr key={r.run_id}>
                      <th scope="row"><Link to="/app/plans">{r.run_id} · Option {o.option} {o.label}</Link><div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{r.scenario?.id} · created {timeOf(r.created)} by {r.planner}</div></th>
                      <td><StatusPill status={r.status} /></td>
                      <td className="r num">{lakh(o.extra_cost_inr, 1, true)}</td>
                      <td className="r num">{pct(o.fill_rate)}</td>
                      <td><Conf value={o.confidence} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          ) : <p className="t2" style={{ padding: 16, fontSize: 13 }}>No plans yet. Run the agents on a disruption to create options.</p>}
        </Card>
        <Card title="Recent activity" right={<AiBadge />}>
          <ol style={{ listStyle: "none", margin: 0, padding: "8px 16px 12px" }}>
            {(audit.data?.events ?? []).slice(0, 7).map((e, i) => (
              <li key={i} style={{ display: "grid", gridTemplateColumns: "52px 10px minmax(0,1fr)", gap: 10, padding: "8px 0", alignItems: "start" }}>
                <span className="num muted" style={{ fontSize: 12 }}>{timeOf(e.ts)}</span>
                <span style={{ width: 8, height: 8, marginTop: 6, borderRadius: "50%", background: e.event.includes("REJECT") ? "var(--red)" : e.event.includes("APPROVED") ? "var(--green)" : "var(--teal-bar)" }} />
                <span style={{ fontSize: 13 }}><strong>{e.planner}</strong> <span className="t2">{e.event.toLowerCase().replace(/_/g, " ")}{e.option_id ? ` · option ${e.option_id}` : ""}{e.run_id ? ` · ${e.run_id}` : ""}</span></span>
              </li>
            ))}
            {ready && run!.agents.map((a) => (
              <li key={a.agent} style={{ display: "grid", gridTemplateColumns: "52px 10px minmax(0,1fr)", gap: 10, padding: "8px 0", alignItems: "start" }}>
                <span className="num muted" style={{ fontSize: 12 }}>{timeOf(run!.created)}</span>
                <span style={{ width: 8, height: 8, marginTop: 6, borderRadius: "50%", background: "var(--teal-bar)" }} />
                <span style={{ fontSize: 13 }}><strong>{AGENT_LABEL[a.agent]} agent</strong> <span className="t2">proposed {a.proposals.length} action{a.proposals.length === 1 ? "" : "s"}{a.timed_out ? " (timed out)" : ""}</span></span>
              </li>
            ))}
            {!audit.data?.events.length && !ready && <li className="t2" style={{ fontSize: 13, padding: "8px 0" }}>No activity yet.</li>}
          </ol>
        </Card>
      </div>
    </>
  );
}
