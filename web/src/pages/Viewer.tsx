import { PageHead, useCounts } from "../components/Shell";
import { Card, Empty, StatusPill } from "../components/ui";
import { useAsync } from "../lib/hooks";
import { api } from "../lib/api";
import { lakh, pct, timeOf } from "../lib/format";

export function Viewer() {
  const c = useCounts();
  const ev = useAsync(() => api.evaluation(), []);
  const s1 = ev.data?.summary?.["SC-1"];
  const val = (m: string, k: string) => { const x = s1?.[m]?.[k]; return x && typeof x === "object" ? x.mean : null; };
  return (
    <>
      <PageHead crumbs={[{ label: "Execution & oversight" }, { label: "Viewer dashboard" }]} title="Viewer dashboard"
        sub="Read-only summary of disruptions, decisions and measured results. No plan details or costs per supplier." />
      <div className="grid-kpi">
        <div className="card kpi"><span className="kpi-label">Plans created</span><span className="kpi-val num">{c.runs.length}</span></div>
        <div className="card kpi"><span className="kpi-label">Approved</span><span className="kpi-val num">{c.runs.filter((r) => r.status === "APPROVED").length}</span></div>
        <div className="card kpi"><span className="kpi-label">Open tasks</span><span className="kpi-val num">{c.tasks.filter((t) => t.status !== "DONE").length}</span></div>
        <div className="card kpi"><span className="kpi-label">SC-1 fill rate, OpenChAIn vs reorder</span><span className="kpi-val num">{pct(val("openchain", "fill_rate"))}</span><span className="muted" style={{ fontSize: 12 }}>reorder rule {pct(val("reorder", "fill_rate"))} · mean of {ev.data?.seeds?.length ?? 0} seeds</span></div>
      </div>
      <Card title="Recent plans">
        {c.runs.length ? (
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">Plan</th><th scope="col">Scenario</th><th scope="col">Status</th><th scope="col" className="r">Added cost</th><th scope="col" className="r">Fill</th></tr></thead>
            <tbody>{c.runs.map((r) => {
              const o = r.options?.find((x) => x.option === (r.decision?.option ?? "C"));
              return <tr key={r.run_id}><th scope="row">{r.run_id}<div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{timeOf(r.created)}</div></th><td>{r.scenario?.id} · {r.scenario?.name}</td><td><StatusPill status={r.status} /></td><td className="r num">{o ? lakh(o.extra_cost_inr) : "–"}</td><td className="r num">{o ? pct(o.fill_rate) : "–"}</td></tr>;
            })}</tbody>
          </table></div>
        ) : <Empty title="No plans yet" />}
      </Card>
    </>
  );
}
