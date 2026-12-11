import { useState } from "react";
import { Link } from "react-router-dom";
import { PageHead, useCounts } from "../components/Shell";
import { AiBadge, Card, Conf, Empty, StatusPill } from "../components/ui";
import { api } from "../lib/api";
import { int, lakh, pct, timeOf } from "../lib/format";
import { useApp } from "../lib/store";
import type { RunView } from "../lib/types";
import { useAsync } from "../lib/hooks";

function Detail({ id, onDone }: { id: string; onDone: () => void }) {
  const { role, person, meta, showToast, setRunId } = useApp();
  const { data: run } = useAsync<RunView>(() => api.run(id), [id]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!run) return <div className="skel" style={{ height: 300 }} />;
  const d = run.decision;
  const o = run.options.find((x) => x.option === d?.option);
  if (!o || !d) return null;
  const pending = run.status === "AWAITING_HEAD";
  const decide = async (decision: "APPROVE" | "REJECT") => {
    if (decision === "REJECT" && !comment.trim()) { setErr("Add a comment explaining the rejection."); return; }
    setBusy(true); setErr(null);
    try {
      await api.headDecide(run.run_id, { decision, planner: person, role, reason: comment || null });
      showToast({ title: decision === "APPROVE" ? `${run.run_id} option ${o.option} approved · tasks created` : `${run.run_id} rejected`, sub: "Logged in the audit trail" });
      onDone();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card ai title={<span className="row" style={{ gap: 8 }}>{run.run_id} · Option {o.option} {o.label}<AiBadge /></span>} sub={`${run.scenario.id} · ${run.scenario.name} · sent by ${d.by} at ${timeOf(d.at)}`} right={<StatusPill status={run.status} />}>
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px,1fr))", gap: 12 }}>
          <div><dt className="kpi-label">Added cost</dt><dd className="num" style={{ margin: 0, fontSize: 22, fontWeight: 650 }}>{lakh(o.extra_cost_inr, 1, true)}</dd></div>
          <div><dt className="kpi-label">Fill rate</dt><dd className="num" style={{ margin: 0, fontSize: 22, fontWeight: 650 }}>{pct(o.kpis.fill_rate)}</dd></div>
          <div><dt className="kpi-label">Key customers</dt><dd className="num" style={{ margin: 0, fontSize: 22, fontWeight: 650 }}>{pct(o.kpis.fill_rate_key, 1)}</dd><span className="muted" style={{ fontSize: 11 }}>target {pct(meta?.service_targets.KEY)}</span></div>
          <div><dt className="kpi-label">Confidence</dt><dd style={{ margin: "8px 0 0" }}><Conf value={o.confidence} /></dd></div>
        </dl>
        <div><span className="eyebrow">Summary</span><p className="t2" style={{ fontSize: 13, marginTop: 6 }}>{o.rationale}</p></div>
        {d.note && <div><span className="eyebrow">Planner note</span><p style={{ fontSize: 13, marginTop: 6 }}>{d.note}</p></div>}
        {o.dq_flags.map((f) => <span key={f} className="chip chip-warn" style={{ alignSelf: "flex-start" }}>Relies on flagged data: {f}</span>)}
        <div className="muted" style={{ fontSize: 12 }}>{o.actions.length} actions · {int(o.units_protected)} units protected vs no action · above the ₹{((meta?.spend_limit_inr ?? 3e5) / 1e5).toFixed(1)} lakh planner limit</div>
        {pending ? (
          <>
            <div><label className="lbl" htmlFor="hd-c">Comment for the audit log</label><textarea id="hd-c" className="input" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Required when rejecting" /></div>
            {err && <div className="banner banner-red">{err}</div>}
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <Link className="btn btn-ghost" to="/app/plans" onClick={() => setRunId(run.run_id)}>Open full plan</Link>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => decide("REJECT")}>Reject</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide("APPROVE")}>Approve and create tasks</button>
            </div>
          </>
        ) : <p className="t2" style={{ fontSize: 13 }}>Decided by {d.head_by ?? d.by}{d.head_reason ? `: ${d.head_reason}` : ""}.</p>}
      </div>
    </Card>
  );
}

export function Approvals() {
  const counts = useCounts();
  const { meta } = useApp();
  const [tab, setTab] = useState<"pending" | "decided" | "all">("pending");
  const [sel, setSel] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const rows = counts.runs.filter((r) => r.decision?.status === "AWAITING_HEAD" || r.decision?.head_by || r.status === "AWAITING_HEAD")
    .filter((r) => tab === "all" || (tab === "pending" ? r.status === "AWAITING_HEAD" : r.status !== "AWAITING_HEAD"));
  const cur = sel ?? rows[0]?.run_id ?? null;
  return (
    <>
      <PageHead crumbs={[{ label: "Execution & oversight" }, { label: "Approvals inbox" }]} title="Approvals inbox"
        sub={`Plans above the ₹${((meta?.spend_limit_inr ?? 3e5) / 1e5).toFixed(1)} lakh planner spend limit wait here for the supply chain head.`} />
      <div className="seg" role="group" aria-label="Filter">
        {(["pending", "decided", "all"] as const).map((t) => <button key={t} type="button" className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t === "pending" ? `Pending (${counts.awaitingHead})` : t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      {rows.length ? (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 340px) minmax(0,1fr)", gap: 20 }} className="wi-grid">
          <Card title="Requests">
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {rows.map((r) => {
                const o = r.options?.find((x) => x.option === r.decision?.option);
                return (
                  <li key={r.run_id}>
                    <button type="button" className="list-row" aria-pressed={cur === r.run_id} onClick={() => setSel(r.run_id)}
                      style={{ width: "100%", textAlign: "left", background: cur === r.run_id ? "var(--surface-2)" : "transparent", border: 0, gridTemplateColumns: "minmax(0,1fr) auto", cursor: "pointer", font: "inherit", color: "inherit" }}>
                      <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><strong style={{ fontSize: 13 }}>{r.run_id} · Option {r.decision?.option}</strong><span className="muted" style={{ fontSize: 12 }}>{r.scenario?.id} · {r.decision?.by} · {o ? lakh(o.extra_cost_inr) : ""}</span></span>
                      <StatusPill status={r.status} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
          {cur && <Detail key={`${cur}-${tick}`} id={cur} onDone={() => setTick(tick + 1)} />}
        </div>
      ) : <div className="card"><Empty title={tab === "pending" ? "Nothing waiting for you" : "No decided requests"}>Requests arrive when a planner approves an option whose added spend is above the planner limit.</Empty></div>}
    </>
  );
}
