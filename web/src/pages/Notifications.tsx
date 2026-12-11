import { Link } from "react-router-dom";
import { PageHead, useCounts } from "../components/Shell";
import { Card, Empty } from "../components/ui";
import { lakh, timeOf } from "../lib/format";
import { canDecide, canHeadApprove, teamOf, useApp } from "../lib/store";

export function Notifications() {
  const { role, setRunId } = useApp();
  const c = useCounts();
  const team = teamOf(role);
  const items: { key: string; tone: string; title: string; sub: string; to: string; run?: string }[] = [];
  if (canHeadApprove(role)) c.runs.filter((r) => r.status === "AWAITING_HEAD").forEach((r) => {
    const o = r.options?.find((x) => x.option === r.decision?.option);
    items.push({ key: `h${r.run_id}`, tone: "var(--amber)", title: `${r.run_id} option ${r.decision?.option} needs your approval`, sub: `Sent by ${r.decision?.by} · ${o ? lakh(o.extra_cost_inr) : ""} added cost`, to: "/app/approvals" });
  });
  if (canDecide(role)) c.runs.filter((r) => r.status === "AWAITING_APPROVAL").forEach((r) => {
    items.push({ key: `p${r.run_id}`, tone: "var(--teal-bar)", title: `${r.run_id}: three plan options ready`, sub: `${r.scenario?.id} · ${r.scenario?.name} · created ${timeOf(r.created)}`, to: "/app/plans", run: r.run_id });
  });
  c.runs.filter((r) => r.status === "APPROVED" || r.status === "REJECTED").slice(0, 5).forEach((r) => {
    items.push({ key: `d${r.run_id}`, tone: r.status === "APPROVED" ? "var(--green)" : "var(--red)", title: `${r.run_id} ${r.status.toLowerCase()}`, sub: `Option ${r.decision?.option} · ${r.decision?.head_by ?? r.decision?.by}`, to: "/app/audit" });
  });
  c.tasks.filter((t) => t.status !== "DONE" && (!team || t.team === team)).slice(0, 8).forEach((t) => {
    items.push({ key: t.task_id, tone: t.status === "BLOCKED" ? "var(--red)" : "var(--chart-1)", title: `${t.team}: ${t.what}`, sub: `${t.task_id} · ${t.status.replace("_", " ").toLowerCase()}`, to: "/app/tasks" });
  });
  return (
    <>
      <PageHead crumbs={[{ label: "Execution & oversight" }, { label: "Notifications" }]} title="Notifications" sub={`What needs attention for ${role}.`} />
      <Card title={`${items.length} item${items.length === 1 ? "" : "s"}`}>
        {items.length ? (
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {items.map((i) => (
              <li key={i.key} className="list-row" style={{ gridTemplateColumns: "10px minmax(0,1fr) auto" }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: i.tone }} />
                <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><strong style={{ fontSize: 13 }}>{i.title}</strong><span className="muted" style={{ fontSize: 12 }}>{i.sub}</span></span>
                <Link className="btn btn-outline btn-sm" to={i.to} onClick={() => i.run && setRunId(i.run)}>Open</Link>
              </li>
            ))}
          </ul>
        ) : <Empty title="You are all caught up">New plans, approval requests and task changes appear here.</Empty>}
      </Card>
    </>
  );
}
