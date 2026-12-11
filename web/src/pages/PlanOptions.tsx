import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { METHOD_STYLE, Scatter } from "../components/charts";
import { PageHead } from "../components/Shell";
import { AiBadge, Card, Conf, Drawer, Modal, NeedsRun, Loading, StatusPill } from "../components/ui";
import { api } from "../lib/api";
import { downloadCsv } from "../lib/csv";
import { dayLabel, int, lakh, nodeName, pct, range } from "../lib/format";
import { canDecide, canHeadApprove, useApp } from "../lib/store";
import type { Limits, PlanOption } from "../lib/types";

const REASONS = ["Cost too high", "Service level too low", "Relies on stale data", "Supplier or lane not acceptable", "Business context not in the model", "Other"];

function subline(o: PlanOption) {
  const parts = o.top_actions.slice(0, 3).map((a) => a.text.split(",")[0]);
  return parts.length ? parts.join(" · ") : "Normal operations only";
}

export function PlanOptions() {
  const { run, runId, role, person, refreshRun, showToast, meta } = useApp();
  const [sel, setSel] = useState<"A" | "B" | "C">("C");
  const [open, setOpen] = useState<"none" | "approve" | "reject" | "modify">("none");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [openWhy, setOpenWhy] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // modify drawer state
  const [budget, setBudget] = useState<number | null>(null);
  const [exSup, setExSup] = useState<string[]>([]);
  const [exLanes, setExLanes] = useState<string[]>([]);
  const [keyT, setKeyT] = useState(98), [stdT, setStdT] = useState(92);

  useEffect(() => { if (run?.recommended) setSel(run.decision?.option as "A" | "B" | "C" ?? run.recommended); }, [run?.run_id, run?.revision]); // eslint-disable-line
  useEffect(() => {
    if (!run?.limits) return;
    setExSup(run.limits.excluded_suppliers ?? []); setExLanes(run.limits.excluded_lanes ?? []);
    setBudget(run.limits.expedite_budget_inr ?? null);
    if (meta) { setKeyT(Math.round((run.limits.service_targets?.KEY ?? meta.service_targets.KEY) * 100)); setStdT(Math.round((run.limits.service_targets?.STANDARD ?? meta.service_targets.STANDARD) * 100)); }
  }, [run?.run_id, run?.revision, meta]); // eslint-disable-line

  if (!runId) return <NeedsRun what="plan options" />;
  if (!run || run.status === "RUNNING") return <Loading label="Waiting for the coordinator" />;
  if (!run.options?.length) return <NeedsRun what="plan options" />;

  const o = run.options.find((x) => x.option === sel)!;
  const limit = meta?.spend_limit_inr ?? 300000;
  const decided = ["APPROVED", "REJECTED", "AWAITING_HEAD"].includes(run.status);
  const canAct = canDecide(role) && run.status === "AWAITING_APPROVAL";
  const needsHead = o.needs_head_approval && !canHeadApprove(role);
  const approveLabel = needsHead ? "Send for approval" : "Approve";
  const blended = meta ? 0.3 * meta.service_targets.KEY + 0.7 * meta.service_targets.STANDARD : 0.94;
  const staleFlags = o.dq_flags.filter((f) => f.startsWith("DQ-06"));
  const acts = expanded ? o.actions : o.actions.slice(0, 6);
  const teams = new Set(o.actions.map((a) => a.team)).size;

  const doDecision = async (decision: "APPROVE" | "REJECT") => {
    setBusy(true); setErr(null);
    try {
      const r = await api.decide(run.run_id, { option: sel, decision, planner: person, role,
        reason: decision === "REJECT" ? `${reason}${comment ? `: ${comment}` : ""}` : null, note: note || null });
      setOpen("none");
      await refreshRun();
      showToast(decision === "REJECT"
        ? { title: `Option ${sel} rejected`, sub: `Logged · data hash ${run.data_hash.slice(0, 4)}…${run.data_hash.slice(-4)}`, link: { to: "/app/audit", label: "View audit" } }
        : r.status === "AWAITING_HEAD"
          ? { title: `Option ${sel} sent to the Supply chain head`, sub: `Above the ₹${(limit / 1e5).toFixed(1)} lakh planner limit`, link: { to: "/app/approvals", label: "Approvals" } }
          : { title: `Option ${sel} approved · ${r.tasks?.length ?? 0} tasks sent to execution`, sub: `Logged · data hash ${run.data_hash.slice(0, 4)}…${run.data_hash.slice(-4)}`, link: { to: "/app/tasks", label: "View tasks" } });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const doModify = async () => {
    setBusy(true); setErr(null);
    const limits: Limits = { expedite_budget_inr: budget, excluded_suppliers: exSup, excluded_lanes: exLanes,
      service_targets: { KEY: keyT / 100, STANDARD: stdT / 100 } };
    try {
      const r = await api.modify(run.run_id, { option: sel, planner: person, role, limits, note: note || null, llm: run.llm.mode === "llm" });
      setOpen("none");
      await refreshRun();
      showToast({ title: `Coordinator re-ran · ${run.run_id} v${r.revision}`, sub: "Agents kept their proposals; only the optimizer re-solved" });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const points = run.options.map((x) => ({ key: x.option, label: `${x.option}${x.option === run.recommended ? " · recommended" : ""}`, x: x.extra_cost_inr, y: x.kpis.fill_rate,
    color: x.option === run.recommended ? "var(--teal-bar)" : "var(--chart-1)", emphasis: x.option === run.recommended, sub: x.label }));
  const baseNote = (["reorder", "opt_only"] as const).filter((m) => run.methods[m]).map((m) => `${METHOD_STYLE[m].label} ${pct(run.methods[m].kpis.fill_rate)}`).join(" · ");

  const altSuppliers = run.network.suppliers.filter((s) => s.is_alternate);
  const responseLanes = run.network.lanes.filter((l) => l.from_id.startsWith("DC") || l.mode === "AIR");

  return (
    <>
      <PageHead crumbs={[{ label: `${run.scenario.id} · ${run.scenario.name}`, to: "/app/disruption" }, { label: "Plan options" }]}
        title="Plan options" chips={<><span className="chip chip-n mono">{run.run_id}{run.revision > 1 ? ` v${run.revision}` : ""}</span><StatusPill status={run.status} /></>}
        sub="Three optimizer-validated options. Compare, then approve, modify or reject."
        actions={<><Link className="btn btn-outline" to="/app/agents">View agent proposals</Link><Link className="btn btn-outline" to="/app/compare">Compare methods</Link></>} />

      {run.option_rule !== "cost" && <div className="banner banner-teal" style={{ fontSize: 13 }}><AiBadge />{run.option_rule_text}</div>}
      {run.llm.mode !== "llm" && <div className="banner banner-amber" style={{ fontSize: 13 }}>Explanations generated from templates. Numbers are unaffected.</div>}

      <section aria-label="Options" className="grid-3">
        {run.options.map((x) => {
          const on = x.option === sel, rec = x.option === run.recommended;
          const keyOk = x.kpis.fill_rate_key >= (meta?.service_targets.KEY ?? 0.98) - 1e-9;
          return (
            <article key={x.option} className="card-ai" style={{ padding: 0, display: "flex", flexDirection: "column", borderWidth: on ? 2 : 1, borderColor: on ? "var(--teal-bar)" : "var(--teal-line)", background: "var(--surface)" }}>
              <div style={{ padding: "16px 16px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="spread">
                  <span className="row" style={{ gap: 8 }}><span style={{ width: 28, height: 28, borderRadius: 8, background: "var(--ink-tint)", color: "var(--ink-2)", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{x.option}</span><strong style={{ fontSize: 15 }}>{x.label}</strong></span>
                  <span className="row" style={{ gap: 6 }}>{rec && <span className="tag-rec">Recommended</span>}<AiBadge /></span>
                </div>
                <span className="muted clamp-2" style={{ fontSize: 12 }}>{subline(x)}</span>
              </div>
              <dl style={{ margin: 0, padding: "0 16px 14px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 12 }}>
                <div><dt className="kpi-label">Added cost</dt><dd className="num" style={{ margin: 0, fontSize: 22, fontWeight: 650 }}>{lakh(x.extra_cost_inr, 1, true)}</dd></div>
                <div><dt className="kpi-label">Fill rate</dt><dd className="num" style={{ margin: 0, fontSize: 22, fontWeight: 650, color: x.kpis.fill_rate >= blended ? "var(--green)" : "var(--amber)" }}>{pct(x.kpis.fill_rate)}</dd></div>
                <div><dt className="kpi-label">Backorders</dt><dd className="num" style={{ margin: 0, fontWeight: 600 }}>{int(x.kpis.backorders)} unit-days</dd></div>
                <div><dt className="kpi-label">Recovery</dt><dd className="num" style={{ margin: 0, fontWeight: 600 }}>{x.kpis.recovery_time != null && run.scenario.disruptions[0] ? `Day ${run.scenario.disruptions[0].start_day + x.kpis.recovery_time} · ${dayLabel(run.scenario.disruptions[0].start_day + x.kpis.recovery_time)}` : run.scenario.disruptions[0] ? "Not within horizon" : "–"}</dd></div>
                <div><dt className="kpi-label">Key accounts</dt><dd className="num" style={{ margin: 0, fontWeight: 600, color: keyOk ? "var(--green)" : "var(--amber)" }}>{pct(x.kpis.fill_rate_key, 1)}</dd></div>
                <div><dt className="kpi-label">Units protected</dt><dd className="num" style={{ margin: 0, fontWeight: 600 }}>{int(x.units_protected)}</dd></div>
              </dl>
              <div style={{ padding: "0 16px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
                <span className="kpi-label">Confidence</span><Conf value={x.confidence} wide />
              </div>
              <p className="t2" style={{ padding: "12px 16px", fontSize: 13, lineHeight: 1.5, borderTop: "1px solid var(--border)" }}>
                <AiBadge style={{ marginRight: 6 }} /><span className={openWhy.includes(x.option) ? undefined : "clamp-4"}>{x.rationale}</span>
                {x.rationale.length > 220 && <button type="button" className="btn btn-ghost btn-sm" style={{ padding: 0, height: "auto", marginTop: 4 }} aria-expanded={openWhy.includes(x.option)}
                  onClick={() => setOpenWhy(openWhy.includes(x.option) ? openWhy.filter((k) => k !== x.option) : [...openWhy, x.option])}>{openWhy.includes(x.option) ? "Show less" : "Read full rationale"}</button>}
                <span className="muted" style={{ display: "block", fontSize: 11, marginTop: 4 }}>{x.rationale_source === "llm" ? "Written by the LLM; every number checked against solver output" : "Template explanation built from solver output"}</span>
              </p>
              <div style={{ padding: "0 16px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
                {x.dq_flags.map((f) => <span key={f} className="chip chip-warn">Relies on flagged data: {f}</span>)}
                {x.violations.length > 0 && <span className="chip chip-bad">{x.violations.length} constraint violation{x.violations.length > 1 ? "s" : ""}: {x.violations[0].detail}</span>}
                {x.needs_head_approval && <span className="chip chip-n">Above ₹{(limit / 1e5).toFixed(1)} lakh planner limit · needs Supply chain head</span>}
                {x.solver.note && <span className="chip chip-n">{x.solver.note}</span>}
              </div>
              <div style={{ marginTop: "auto", padding: "12px 16px", borderTop: "1px solid var(--border)" }}>
                <button type="button" className={on ? "btn btn-primary" : "btn btn-ai"} style={{ width: "100%" }} onClick={() => setSel(x.option)} aria-pressed={on}>{on ? "Selected" : `Select option ${x.option}`}</button>
              </div>
            </article>
          );
        })}
      </section>

      <div className="grid-2">
        <Card title="Cost vs fill rate" sub={`Added spend vs no action (₹ lakh) and simulated fill rate · baselines on the same run: ${baseNote}`}>
          <div style={{ padding: "12px 16px" }}>
            <Scatter points={points} target={{ y: blended, label: `${pct(blended)} blended target` }} xFmt={(v) => `₹${(v / 1e5).toFixed(1)}`}
              ariaLabel={`Scatter: ${points.map((p) => `${p.label} ${lakh(p.x)} ${pct(p.y)}`).join("; ")}`} />
          </div>
        </Card>
        <Card title={`Actions in option ${sel}`} sub={`${o.actions.length} actions · ${lakh(o.extra_cost_inr, 1, true)} · ${teams} teams · tasks created on approval`}
          right={<div className="row" style={{ gap: 6 }}>
            {o.actions.length > 0 && <button type="button" className="btn btn-outline btn-sm" onClick={() => downloadCsv(`${run.run_id}_option_${sel}_r${run.revision}.csv`,
              ["run_id", "revision", "option", "team", "action", "start_date", "end_date", "start_day", "end_day", "qty", "cost_inr", "lane"],
              o.actions.map((a) => [run.run_id, run.revision, sel, a.team, a.what, dayLabel(a.start_day), dayLabel(a.end_day), a.start_day, a.end_day, Math.round(a.qty), Math.round(a.cost), a.lane_id ?? ""]))}>
              Export CSV</button>}
            {o.actions.length > 0 && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setExpanded(true); setTimeout(() => window.print(), 50); }}>Print</button>}
            {o.actions.length > 6 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{expanded ? "Collapse" : `Show all ${o.actions.length}`}</button>}
          </div>}>
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {acts.map((a, i) => (
              <li key={i} className="list-row" style={{ gridTemplateColumns: "28px minmax(0,1fr) auto", padding: "10px 16px" }}>
                <span className="num muted" style={{ fontWeight: 600 }}>{i + 1}</span>
                <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><span style={{ fontSize: 13, fontWeight: 600 }}>{a.what}</span><span className="muted" style={{ fontSize: 12 }}>{a.team} · {range(a.start_day, a.end_day)}</span></span>
                <span className="num" style={{ fontSize: 13, fontWeight: 600 }}>{a.cost ? lakh(a.cost, 2) : "–"}</span>
              </li>
            ))}
            {!o.actions.length && <li className="t2" style={{ padding: 16, fontSize: 13 }}>No response actions: normal operations cover demand.</li>}
          </ol>
        </Card>
      </div>

      {o.rejected_proposals.length > 0 && (
        <details className="card card-pad">
          <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>Proposals not used by option {sel} ({o.rejected_proposals.length}) · accepted {o.accepted_proposals.length}</summary>
          <ul style={{ margin: "10px 0 0", paddingLeft: 18, fontSize: 13 }} className="t2">
            {o.rejected_proposals.map((r) => <li key={r.proposal_id}><span className="code">{r.proposal_id}</span> {r.reason}</li>)}
          </ul>
        </details>
      )}

      <div style={{ position: "sticky", bottom: 16, zIndex: 5 }}>
        <div className="card" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, padding: "14px 18px", boxShadow: "var(--shadow-lg)", borderColor: "var(--border-strong)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: "1 1 320px", minWidth: 0 }}>
            <strong style={{ fontSize: 14 }}>Selected: Option {sel} · {o.label}</strong>
            <span className="muted num" style={{ fontSize: 12 }}>
              {lakh(o.extra_cost_inr, 1, true)} · {pct(o.kpis.fill_rate)} fill rate · {Math.round(o.confidence * 100)}% confidence ·{" "}
              {run.decision ? `${run.decision.decision === "APPROVE" ? "Approved" : "Rejected"} option ${run.decision.option} by ${run.decision.by}${run.decision.head_by ? `, head: ${run.decision.head_by}` : ""}`
                : needsHead ? `requires Supply chain head (above ₹${(limit / 1e5).toFixed(1)} lakh)` : `within your ₹${(limit / 1e5).toFixed(1)} lakh limit`}
            </span>
          </div>
          {canAct ? (
            <div className="row">
              <button type="button" className="btn btn-danger btn-lg" onClick={() => setOpen("reject")}>Reject</button>
              <button type="button" className="btn btn-solid btn-lg" onClick={() => setOpen("modify")}>Modify</button>
              <button type="button" className="btn btn-primary btn-lg" onClick={() => setOpen("approve")} disabled={o.violations.length > 0}>{approveLabel}</button>
            </div>
          ) : decided ? <StatusPill status={run.status} /> : <span className="chip chip-n">View only · {role} cannot approve plans</span>}
        </div>
      </div>
      {err && open === "none" && <div className="banner banner-red">{err}</div>}

      {open === "approve" && (
        <Modal title={`${approveLabel} option ${sel} · ${o.label}?`} onClose={() => setOpen("none")}
          sub={`Logged with your name, the plan version, and the config and data hashes. ${needsHead ? "The supply chain head decides next; tasks are created only after their approval." : "Tasks are created for execution teams."} Nothing is executed automatically or written to ERP.`}
          footer={<><button type="button" className="btn btn-outline" onClick={() => setOpen("none")}>Cancel</button><button type="button" className="btn btn-primary" disabled={busy} onClick={() => doDecision("APPROVE")}>{busy ? "Saving…" : approveLabel}</button></>}>
          <dl className="kv" style={{ margin: "16px 20px", padding: 12, borderRadius: 8, background: "var(--surface-2)" }}>
            <dt>Added cost</dt><dd className="num">{lakh(o.extra_cost_inr, 2, true)}</dd>
            <dt>Fill rate · backorders</dt><dd className="num">{pct(o.kpis.fill_rate, 1)} · {int(o.kpis.backorders)}</dd>
            <dt>Tasks to create</dt><dd className="num">{o.actions.length} tasks · {teams} teams</dd>
            <dt>Data hash</dt><dd className="code">{run.data_hash.slice(0, 12)}…</dd>
          </dl>
          {staleFlags.length > 0 && <div className="banner banner-amber" style={{ margin: "0 20px 16px", padding: "10px 12px", fontSize: 12 }}>This option relies on stale inventory ({staleFlags.map((f) => nodeName(f.split(":")[1])).join(", ")}). Ask the warehouse for a stock count.</div>}
          <div style={{ padding: "0 20px" }}><label className="lbl" htmlFor="ap-n">Note (optional)</label><textarea className="input" id="ap-n" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Approved given Diwali key-account commitments" /></div>
          {err && <div className="banner banner-red" style={{ margin: "12px 20px 0" }}>{err}</div>}
        </Modal>
      )}
      {open === "reject" && (
        <Modal title={`Reject option ${sel}?`} onClose={() => setOpen("none")} sub="Your reason is logged. The disruption stays open and the run can be modified and re-solved."
          footer={<><button type="button" className="btn btn-outline" onClick={() => setOpen("none")}>Cancel</button><button type="button" className="btn btn-danger" disabled={!reason || busy} onClick={() => doDecision("REJECT")}>{busy ? "Saving…" : "Reject plan"}</button></>}>
          <fieldset style={{ border: 0, margin: "16px 0 0", padding: "0 20px", display: "flex", flexDirection: "column", gap: 8 }}>
            <legend className="lbl" style={{ padding: 0, marginBottom: 8 }}>Reason <span style={{ color: "var(--red)" }}>*</span> (required)</legend>
            {REASONS.map((r) => (
              <label key={r} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", border: `1px solid ${r === reason ? "var(--red)" : "var(--border)"}`, borderRadius: 8, fontSize: 13, cursor: "pointer", background: r === reason ? "var(--red-bg)" : "transparent" }}>
                <input type="radio" name="rj" checked={r === reason} onChange={() => setReason(r)} />{r}
              </label>
            ))}
          </fieldset>
          <div style={{ padding: "12px 20px 0" }}><label className="lbl" htmlFor="rj-c">Comments</label><textarea className="input" id="rj-c" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What would make this plan acceptable?" /></div>
          {err && <div className="banner banner-red" style={{ margin: "12px 20px 0" }}>{err}</div>}
        </Modal>
      )}
      {open === "modify" && (
        <Drawer title={`Modify option ${sel}`} onClose={() => setOpen("none")} sub={`Change constraints and re-run the coordinator. Creates ${run.run_id} v${run.revision + 1}.`}
          footer={<><button type="button" className="btn btn-outline" onClick={() => setOpen("none")}>Cancel</button><button type="button" className="btn btn-primary" disabled={busy} onClick={doModify}>{busy ? "Re-solving…" : "Re-run coordinator"}</button></>}>
          <div>
            <div className="spread"><label className="lbl" htmlFor="md-b">Expedite budget cap</label><strong className="num" style={{ fontSize: 13 }}>{budget == null ? "No cap" : lakh(budget)}</strong></div>
            <input id="md-b" type="range" min={0} max={10} step={0.5} value={budget == null ? 10 : budget / 1e5} onChange={(e) => { const v = Number(e.target.value); setBudget(v >= 10 ? null : v * 1e5); }} />
            <div className="muted num spread" style={{ fontSize: 11 }}><span>₹0</span><span>Express, air and activation spend · right end = no cap</span></div>
          </div>
          <fieldset style={{ border: 0, margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            <legend className="lbl" style={{ padding: 0, marginBottom: 8 }}>Exclude suppliers</legend>
            {altSuppliers.map((s) => (
              <label key={s.id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
                <input type="checkbox" checked={exSup.includes(s.id)} onChange={(e) => setExSup(e.target.checked ? [...exSup, s.id] : exSup.filter((x) => x !== s.id))} />
                {nodeName(s.id)} <span className="muted">(₹{s.unit_cost}/coil · MOQ {int(s.moq)} · reliability {Math.round(s.reliability * 100)}%)</span>
              </label>
            ))}
          </fieldset>
          <fieldset style={{ border: 0, margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            <legend className="lbl" style={{ padding: 0, marginBottom: 8 }}>Exclude lanes</legend>
            {responseLanes.map((l) => (
              <label key={l.lane_id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
                <input type="checkbox" checked={exLanes.includes(l.lane_id)} onChange={(e) => setExLanes(e.target.checked ? [...exLanes, l.lane_id] : exLanes.filter((x) => x !== l.lane_id))} />
                {nodeName(l.from_id)} → {nodeName(l.to_id)} <span className="muted">({l.mode.toLowerCase()}, {l.lead_time} d, ₹{l.cost_per_unit}/unit)</span>
              </label>
            ))}
          </fieldset>
          <div>
            <span className="lbl">Service-level targets</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 12 }}>
              <div><label className="lbl" htmlFor="md-k" style={{ fontWeight: 500 }}>Key customers (%)</label><input className="input num" id="md-k" type="number" value={keyT} min={50} max={100} onChange={(e) => setKeyT(Number(e.target.value))} /></div>
              <div><label className="lbl" htmlFor="md-s" style={{ fontWeight: 500 }}>Standard customers (%)</label><input className="input num" id="md-s" type="number" value={stdT} min={50} max={100} onChange={(e) => setStdT(Number(e.target.value))} /></div>
            </div>
          </div>
          <div><label className="lbl" htmlFor="md-n">Reason for the change</label><textarea id="md-n" className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. S2 cannot confirm capacity this week" /></div>
          <div className="banner banner-teal" style={{ padding: "10px 12px", fontSize: 12 }}><AiBadge />Agents keep their proposals; only the coordinator re-solves (a few seconds).</div>
          {err && <div className="banner banner-red">{err}</div>}
        </Drawer>
      )}
    </>
  );
}
