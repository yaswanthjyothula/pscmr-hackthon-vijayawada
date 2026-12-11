import { useState } from "react";
import { PageHead } from "../components/Shell";
import { Card, Empty, ErrorBox } from "../components/ui";
import { useAsync } from "../lib/hooks";
import { api } from "../lib/api";
import { downloadCsv } from "../lib/csv";
import { dayLabel, int, lakh, range, timeOf } from "../lib/format";
import { canDecide, teamOf, useApp } from "../lib/store";
import type { Task } from "../lib/types";

const TEAMS = ["All", "Procurement", "Logistics", "Warehouse", "Plant", "Sales"];
const STATUS: Record<Task["status"], [string, string]> = {
  OPEN: ["Open", "pill draft"], IN_PROGRESS: ["In progress", "pill info"], DONE: ["Done", "pill approved"], BLOCKED: ["Blocked", "pill rejected"],
};

export function Tasks() {
  const { role, person, showToast, tasksTick, refreshCounts } = useApp();
  const myTeam = teamOf(role);
  const [team, setTeam] = useState(myTeam ?? "All");
  const { data, error, loading, reload } = useAsync(() => api.tasks(), [tasksTick]);
  const [busy, setBusy] = useState<string | null>(null);
  const tasks = (data ?? []).filter((t) => team === "All" || t.team === team);
  const canEdit = (t: Task) => canDecide(role) || (myTeam != null && t.team === myTeam);

  const update = async (t: Task, status: Task["status"]) => {
    let note: string | undefined;
    if (status === "BLOCKED") {
      const n = window.prompt(`What is blocking ${t.task_id}? (required, logged)`, t.note ?? "");
      if (n == null || !n.trim()) return;
      note = n.trim().slice(0, 500);
    }
    setBusy(t.task_id);
    try {
      await api.updateTask(t.task_id, { status, planner: person, role, note });
      showToast({ title: `${t.task_id} marked ${STATUS[status][0].toLowerCase()}`, sub: "Logged in the audit trail" });
      reload();
      refreshCounts();
    } catch (e) { showToast({ title: "Could not update the task", sub: (e as Error).message }); } finally { setBusy(null); }
  };

  const done = (data ?? []).filter((t) => t.status === "DONE").length;
  const runIds = [...new Set((data ?? []).map((t) => `${t.run_id} · option ${t.option}`))];

  return (
    <>
      <PageHead crumbs={[{ label: "Execution & oversight" }, { label: "Execution tasks" }]} title="Execution tasks"
        sub={<>Created when a plan is approved{runIds.length ? <> ({runIds.join(", ")})</> : null}. OpenChAIn never executes and writes nothing to ERP; your team acts in your own systems and records progress here.</>} />
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="grid-kpi">
        <div className="card kpi"><span className="kpi-label">Progress</span><span className="kpi-val num">{data?.length ? Math.round((done / data.length) * 100) : 0}<span className="kpi-unit">%</span></span>
          <div className="progress"><span style={{ width: `${data?.length ? (done / data.length) * 100 : 0}%` }} /></div></div>
        <div className="card kpi"><span className="kpi-label">Open</span><span className="kpi-val num">{(data ?? []).filter((t) => t.status === "OPEN").length}</span></div>
        <div className="card kpi"><span className="kpi-label">In progress</span><span className="kpi-val num">{(data ?? []).filter((t) => t.status === "IN_PROGRESS").length}</span></div>
        <div className="card kpi"><span className="kpi-label">Blocked</span><span className="kpi-val num" style={{ color: "var(--red)" }}>{(data ?? []).filter((t) => t.status === "BLOCKED").length}</span></div>
      </div>
      <div className="seg" role="group" aria-label="Team">
        {TEAMS.map((t) => <button key={t} type="button" className={team === t ? "on" : ""} onClick={() => setTeam(t)}>{t}{t === myTeam ? " (you)" : ""}</button>)}
      </div>
      <Card title={`${tasks.length} task${tasks.length === 1 ? "" : "s"}`}
        right={tasks.length > 0 && <button type="button" className="btn btn-outline btn-sm" onClick={() => downloadCsv(`tasks_${team.toLowerCase()}.csv`,
          ["task_id", "run_id", "option", "team", "task", "start_date", "end_date", "qty", "cost_inr", "status", "note", "updated_by", "updated"],
          tasks.map((t) => [t.task_id, t.run_id, t.option, t.team, t.what, dayLabel(t.start_day), dayLabel(t.end_day), Math.round(t.qty), Math.round(t.cost), t.status, t.note ?? "", t.updated_by ?? "", t.updated ?? ""]))}>
          Export CSV</button>}>
        {loading ? <div className="skel" style={{ height: 160, margin: 16 }} /> : tasks.length ? (
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">Task</th><th scope="col">Team</th><th scope="col">When</th><th scope="col" className="r">Qty</th><th scope="col" className="r">Cost</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.task_id}>
                  <th scope="row"><span className="code">{t.task_id}</span> <span style={{ fontWeight: 600 }}>{t.what}</span><div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{t.run_id} · option {t.option} · created {timeOf(t.created)} by {t.created_by}</div></th>
                  <td>{t.team}</td>
                  <td className="num">{range(t.start_day, t.end_day)}<div className="muted" style={{ fontSize: 12 }}>from {dayLabel(t.start_day)}</div></td>
                  <td className="r num">{t.qty ? int(t.qty) : "–"}</td>
                  <td className="r num">{t.cost ? lakh(t.cost, 2) : "–"}</td>
                  <td><span className={STATUS[t.status][1]}>{STATUS[t.status][0]}</span>
                    {t.note && <div className="muted" style={{ fontSize: 12, maxWidth: 220 }}>“{t.note}”{t.updated_by ? ` · ${t.updated_by}` : ""}</div>}</td>
                  <td>
                    {canEdit(t) ? (
                      <select className="input" style={{ width: 140, height: 32 }} aria-label={`Update ${t.task_id}`} value={t.status} disabled={busy === t.task_id}
                        onChange={(e) => update(t, e.target.value as Task["status"])}>
                        {(Object.keys(STATUS) as Task["status"][]).map((s) => <option key={s} value={s}>{STATUS[s][0]}</option>)}
                      </select>
                    ) : <span className="muted" style={{ fontSize: 12 }}>{t.team} team</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty title="No tasks">Tasks appear here once a planner (or the supply chain head) approves a plan option.</Empty>}
      </Card>
    </>
  );
}
