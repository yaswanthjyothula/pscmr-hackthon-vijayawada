import { Fragment, useMemo, useState } from "react";
import { PageHead } from "../components/Shell";
import { Card, ErrorBox } from "../components/ui";
import { Icon } from "../components/Icon";
import { useAsync } from "../lib/hooks";
import { api, downloadAuditCsv } from "../lib/api";
import { dateTimeOf } from "../lib/format";
import { useApp } from "../lib/store";

const KINDS: Record<string, (e: string) => boolean> = {
  all: () => true,
  decisions: (e) => /APPROV|REJECT|DECISION|HEAD/.test(e),
  runs: (e) => /RUN|AGENT|MODIF/.test(e),
  tasks: (e) => e.startsWith("TASK"),
};

export function Audit() {
  const { auditTick } = useApp();
  const { data, error, loading } = useAsync(() => api.audit(), [auditTick]);
  const exportCsv = () => { downloadAuditCsv().catch(() => {}); };
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [open, setOpen] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const per = 15;
  const rows = useMemo(() => (data?.events ?? []).filter((e) => KINDS[kind](e.event) &&
    (!q || JSON.stringify(e).toLowerCase().includes(q.toLowerCase()))), [data, q, kind]);
  const shown = rows.slice(page * per, page * per + per);
  const chain = data?.chain;

  return (
    <>
      <PageHead crumbs={[{ label: "Execution & oversight" }, { label: "Audit log" }]} title="Audit log"
        chips={<span className="chip chip-n"><Icon name="lock" size={14} />Read-only · append-only</span>}
        sub="Every run, decision, modification and task update, with config and data hashes for replay. Each entry carries the SHA-256 of the previous one."
        actions={<button type="button" className="btn btn-outline" onClick={exportCsv}><Icon name="download" size={16} />Export CSV</button>} />
      {error && <ErrorBox>{error}</ErrorBox>}
      {chain && (
        <div className={chain.ok ? "banner banner-green" : "banner banner-red"} role="status">
          <Icon name={chain.ok ? "checkCircle" : "warn"} color={chain.ok ? "var(--green)" : "var(--red)"} />
          {chain.ok ? `Hash chain verified: ${chain.events} events, no gaps or edits.` : `Hash chain broken at event ${chain.broken_at}. The log was edited outside OpenChAIn.`}
        </div>
      )}
      <div className="row" style={{ gap: 12, alignItems: "flex-end" }}>
        <div><label className="lbl" htmlFor="au-q">Search</label><input id="au-q" className="input" style={{ width: 280 }} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Run id, user, reason…" /></div>
        <div><label className="lbl" htmlFor="au-k">Event type</label>
          <select id="au-k" className="input" value={kind} onChange={(e) => { setKind(e.target.value); setPage(0); }}>
            <option value="all">All events</option><option value="decisions">Decisions</option><option value="runs">Agent runs and changes</option><option value="tasks">Task updates</option>
          </select></div>
      </div>
      <Card title={`${rows.length} event${rows.length === 1 ? "" : "s"}`}>
        {loading ? <div className="skel" style={{ height: 200, margin: 16 }} /> : (
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">Time (IST)</th><th scope="col">User</th><th scope="col">Event</th><th scope="col">Run</th><th scope="col">Option</th><th scope="col">Reason</th><th scope="col">Config</th><th scope="col">Data</th></tr></thead>
            <tbody>
              {shown.map((e, i) => {
                const idx = page * per + i;
                return (
                  <Fragment key={idx}>
                    <tr onClick={() => setOpen(open === idx ? null : idx)} style={{ cursor: "pointer" }} aria-expanded={open === idx}>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>{dateTimeOf(e.ts)}</td>
                      <td>{e.planner}<div className="muted" style={{ fontSize: 11 }}>{e.role}</div></td>
                      <td><span className="code">{e.event}</span></td>
                      <td>{e.run_id ?? "–"}</td>
                      <td>{e.option_id ?? "–"}</td>
                      <td className="t2" style={{ fontSize: 13, maxWidth: 260 }}>{e.reason ?? "–"}</td>
                      <td className="code">{e.config_hash?.slice(0, 8) ?? "–"}</td>
                      <td className="code">{e.data_hash?.slice(0, 8) ?? "–"}</td>
                    </tr>
                    {open === idx && (
                      <tr><td colSpan={8} style={{ background: "var(--surface-2)" }}>
                        <pre className="code" style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: 0 }}>{JSON.stringify({ kpis: e.kpis, detail: e.detail, prev_hash: e.prev_hash }, null, 2)}</pre>
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
              {!shown.length && <tr><td colSpan={8} className="t2">No events match.</td></tr>}
            </tbody>
          </table></div>
        )}
        <div className="spread" style={{ padding: "12px 16px", borderTop: "1px solid var(--border)", fontSize: 13 }}>
          <span className="muted">Showing {shown.length} of {rows.length} · newest first</span>
          <span className="row"><button type="button" className="btn btn-outline btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
            <button type="button" className="btn btn-outline btn-sm" disabled={(page + 1) * per >= rows.length} onClick={() => setPage(page + 1)}>Next</button></span>
        </div>
      </Card>
    </>
  );
}
