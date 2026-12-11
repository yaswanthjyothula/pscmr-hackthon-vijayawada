import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { IndiaMap, MapLegend, type MapLane } from "../components/IndiaMap";
import { PageHead } from "../components/Shell";
import { ErrorBox, Loading } from "../components/ui";
import { useNetwork } from "../lib/hooks";
import { dayLabel, int, nodeName, pct } from "../lib/format";
import { useApp } from "../lib/store";

type Filter = "ALL" | "SUPPLIER" | "PLANT" | "DC";

export function NetworkMap() {
  const { seed, scenarioId, run } = useApp();
  const { data, error, loading } = useNetwork(seed, scenarioId);
  const [sel, setSel] = useState("S1");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [proposed, setProposed] = useState(true);
  if (error) return <ErrorBox>Could not load the network: {error}</ErrorBox>;
  if (loading || !data) return <Loading label="Loading network" />;

  const net = data.network, s = data.scenario, d = s.disruptions?.[0], sh = data.shortage;
  const ready = run && run.status !== "RUNNING" && run.options?.length && run.scenario.id === scenarioId && run.seed === seed;
  const optC = ready ? run!.options.find((o) => o.option === "C") : null;

  const lanes: MapLane[] = [];
  const seen = new Set<string>();
  net.lanes.filter((l) => l.mode === "NORMAL").forEach((l) => {
    const sup = net.suppliers.find((x) => x.id === l.from_id);
    if (sup?.is_alternate || l.from_id.startsWith("DC")) return;
    const k = `${l.from_id}-${l.to_id}`;
    if (seen.has(k)) return;
    seen.add(k);
    lanes.push({ from: l.from_id, to: l.to_id, kind: d && l.from_id === d.supplier_id ? "disrupted" : "normal" });
  });
  if (proposed && optC) {
    const agg = new Map<string, number>();
    optC.actions.filter((a) => a.lane_id).forEach((a) => {
      a.lane_id!.split("+").forEach((lid) => {
        const l = net.lanes.find((x) => x.lane_id === lid);
        if (l) agg.set(`${l.from_id}|${l.to_id}`, (agg.get(`${l.from_id}|${l.to_id}`) ?? 0) + a.qty / a.lane_id!.split("+").length);
      });
    });
    agg.forEach((q, k) => { const [from, to] = k.split("|"); lanes.push({ from, to, kind: "proposed", label: `${int(q)} units` }); });
  }

  const nodes = net.nodes.filter((n) => filter === "ALL" || n.type === filter);
  const node = net.nodes.find((n) => n.id === sel) ?? net.nodes[0];
  const sup = net.suppliers.find((x) => x.id === node.id);
  const inv = net.inventory.filter((i) => i.node === node.id);
  const ps = sh.plants.find((p) => p.plant === node.id);
  const disrupted = d?.supplier_id === node.id;
  const dq = data.dq_issues.filter((i) => i.node_id === node.id);
  const out = net.lanes.filter((l) => l.from_id === node.id || l.to_id === node.id);
  const totalCap = net.suppliers.reduce((t, x) => t + x.base_capacity, 0);
  const demand = net.demand_plan_by_dc[node.id];

  const facts: [string, string][] = [];
  if (sup) {
    facts.push(["Normal capacity", `${int(sup.base_capacity)} coils/day`], ["Share of coil capacity", pct(sup.base_capacity / totalCap)],
      ["Unit cost", `₹${int(sup.unit_cost)}`], ["MOQ", sup.moq ? `${int(sup.moq)} coils` : "None"], ["Reliability", pct(sup.reliability)]);
    if (sup.activation_days) facts.push(["Activation", `${sup.activation_days} days · ₹${int(sup.activation_cost)}`]);
  } else if (node.type === "PLANT") {
    facts.push(["Build rate", `${int(net.plant_capacity[node.id])} fans/day`]);
    inv.forEach((i) => facts.push([i.sku === "COMP-1" ? "Coils on hand" : `${i.sku} on hand`, int(i.on_hand)]));
    if (ps) facts.push(["Coil cover", `${ps.cover_days.toFixed(1)} days`]);
  } else {
    inv.forEach((i) => facts.push([`${i.sku} on hand`, `${int(i.on_hand)} (safety ${int(i.safety_stock)})`]));
    if (demand) facts.push(["Planned demand, day 0", `${int(demand[0])} fans/day`]);
    const tot = inv.reduce((t, i) => t + i.on_hand, 0);
    if (demand?.[0]) facts.push(["Days of cover", `${(tot / demand[0]).toFixed(1)} days`]);
  }
  const status = disrupted ? ["Disrupted", "pill rejected"] : ps?.stockout_day != null ? ["At risk", "pill await"] : ["Operating", "pill approved"];

  return (
    <>
      <PageHead crumbs={[{ label: "Planner workspace", to: "/app/control-tower" }, { label: "Network map" }]} title="Network map"
        sub="Suppliers, plants and warehouses with their lanes. Select a site for stock, capacity and lead times."
        actions={<>
          <div className="seg" role="group" aria-label="Filter nodes">
            {(["ALL", "SUPPLIER", "PLANT", "DC"] as Filter[]).map((f) => <button key={f} type="button" className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>{{ ALL: "All", SUPPLIER: "Suppliers", PLANT: "Plants", DC: "Warehouses" }[f]}</button>)}
          </div>
          <button type="button" className="btn btn-outline" aria-pressed={proposed} disabled={!optC} onClick={() => setProposed(!proposed)} title={optC ? undefined : "Run the agents first"}>
            <span className={`switch${proposed && optC ? " on" : ""}`} aria-hidden="true" />Option C lanes
          </button>
        </>} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "stretch" }}>
        <section className="card" aria-label="Map" style={{ flex: "999 1 560px", minWidth: 0 }}>
          <MapLegend />
          <IndiaMap nodes={nodes} lanes={lanes.filter((l) => nodes.some((n) => n.id === l.from) && nodes.some((n) => n.id === l.to))}
            disrupted={d ? [d.supplier_id] : []} atRisk={sh.plants.filter((p) => p.stockout_day != null).map((p) => p.plant)}
            selected={sel} onSelect={setSel} height={620} />
        </section>
        <aside className="card" aria-label="Site details" style={{ flex: "1 1 340px", maxWidth: "100%" }}>
          <div className="card-hd" style={{ alignItems: "flex-start" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span className="eyebrow">{node.type === "DC" ? "Warehouse" : node.type === "PLANT" ? "Plant" : sup?.is_alternate ? "Supplier · alternate" : "Supplier"}</span>
              <h3 style={{ fontSize: 18 }}>{node.id} · {node.city}</h3>
            </div>
            <span className={status[1]}>{status[0]}</span>
          </div>
          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
            {disrupted && d && <div className="banner banner-red" style={{ padding: "10px 12px", fontSize: 13 }}>Capacity {pct(d.capacity_factor)} on days {d.start_day}–{d.end_day} ({dayLabel(d.start_day)} to {dayLabel(d.end_day)}).</div>}
            {ps?.stockout_day != null && <div className="banner banner-amber" style={{ padding: "10px 12px", fontSize: 13 }}>Coil stockout {dayLabel(ps.stockout_day)} (day {ps.stockout_day}) without action · {int(ps.shortfall_units)} coils short.</div>}
            {dq.map((i, k) => <span key={k} className="chip chip-warn">{i.rule}: {i.message}</span>)}
            <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "10px 16px", fontSize: 13 }}>
              {facts.map(([k, v]) => <Fragment key={k}><dt className="muted">{k}</dt><dd className="num" style={{ margin: 0, fontWeight: 600, textAlign: "right" }}>{v}</dd></Fragment>)}
            </dl>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="eyebrow">Lanes and lead times</span>
              {out.map((l) => (
                <div key={l.lane_id} className="spread" style={{ fontSize: 13, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 8 }}>
                  <span>{l.from_id === node.id ? `→ ${nodeName(l.to_id)}` : `← ${nodeName(l.from_id)}`} <span className="muted">{l.mode.toLowerCase()}</span></span>
                  <span className="num t2">{l.lead_time} d · ₹{l.cost_per_unit} · {int(l.daily_capacity)}/day</span>
                </div>
              ))}
            </div>
            <Link className="btn btn-outline" to="/app/agents">See agent proposals</Link>
          </div>
        </aside>
      </div>
    </>
  );
}
