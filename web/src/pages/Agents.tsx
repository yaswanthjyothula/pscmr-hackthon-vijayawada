import { useState } from "react";
import { Link } from "react-router-dom";
import { PageHead } from "../components/Shell";
import { AiBadge, Card, Conf, Loading, NeedsRun } from "../components/ui";
import { ACTION_LABEL, AGENT_LABEL, int, lakh, nodeName, range } from "../lib/format";
import { useApp } from "../lib/store";
import type { Proposal } from "../lib/types";

const AGENT_ORDER = ["demand", "supplier_risk", "inventory", "logistics"];
const AGENT_ROLE: Record<string, string> = {
  demand: "Reads demand and service history · proposes priority and deferral",
  supplier_risk: "Reads suppliers, capacity, disruptions · proposes alternate sourcing",
  inventory: "Reads stock and forecast · proposes reallocation and production moves",
  logistics: "Reads lanes and freight costs · proposes expedites and transfers",
};

function ProposalCard({ p, used, rejectedReason }: { p: Proposal; used: boolean; rejectedReason?: string }) {
  return (
    <article className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, borderColor: used ? "var(--teal-line)" : "var(--border)" }}>
      <div className="spread" style={{ alignItems: "flex-start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <span className="row" style={{ gap: 6 }}>
            <span className="code">{p.proposal_id}</span>
            <strong style={{ fontSize: 13 }}>{ACTION_LABEL[p.action] ?? p.action}</strong>
          </span>
          <span className="muted" style={{ fontSize: 12 }}>
            {p.sku} · {p.from_node ? nodeName(p.from_node) : "plants"}{p.to_node ? ` → ${nodeName(p.to_node)}` : ""}{p.lane_id ? ` · ${p.lane_id}` : ""}
          </span>
        </div>
        {used ? <span className="chip chip-ok">Used in option C</span> : rejectedReason ? <span className="chip chip-bad">Rejected</span> : <span className="chip chip-n">Not selected</span>}
      </div>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 8, fontSize: 12 }}>
        <div><dt className="muted">Quantity</dt><dd className="num" style={{ margin: 0, fontWeight: 600 }}>{int(p.qty)}</dd></div>
        <div><dt className="muted">Days</dt><dd className="num" style={{ margin: 0, fontWeight: 600 }}>{range(p.start_day, p.end_day).replace("Days ", "").replace("Day ", "")}</dd></div>
        <div><dt className="muted">Est. cost</dt><dd className="num" style={{ margin: 0, fontWeight: 600 }}>{p.est_cost ? lakh(p.est_cost, 2) : "–"}</dd></div>
        <div><dt className="muted">Protects</dt><dd className="num" style={{ margin: 0, fontWeight: 600 }}>{int(p.est_units_protected)}</dd></div>
      </dl>
      <Conf value={p.confidence} wide />
      <p style={{ fontSize: 13, lineHeight: 1.5 }}><strong>Why: </strong><span className="t2">{p.rationale}</span></p>
      {p.assumptions.length > 0 && <p className="muted" style={{ fontSize: 12 }}><strong>Assumes: </strong>{p.assumptions.join("; ")}</p>}
      {p.dq_flags.length > 0 && <div className="row" style={{ gap: 6 }}>{p.dq_flags.map((f) => <span key={f} className="chip chip-warn">{f}</span>)}</div>}
      {rejectedReason && <p style={{ fontSize: 12, color: "var(--red)" }}>{rejectedReason}</p>}
    </article>
  );
}

export function Agents() {
  const { run, runId } = useApp();
  const [agent, setAgent] = useState<string>("all");
  if (!runId) return <NeedsRun what="agent proposals" />;
  if (!run || run.status === "RUNNING") return <Loading label="Agents are working" />;
  if (!run.proposals?.length && !run.agents?.length) return <NeedsRun what="agent proposals" />;

  const c = run.options.find((o) => o.option === "C");
  const used = new Set(c?.accepted_proposals ?? []);
  const rejectedAll = new Map<string, string>();
  run.options.forEach((o) => o.rejected_proposals.forEach((r) => {
    if (!run.options.some((x) => x.accepted_proposals.includes(r.proposal_id))) rejectedAll.set(r.proposal_id, r.reason);
  }));
  const agents = [...run.agents].sort((a, b) => AGENT_ORDER.indexOf(a.agent) - AGENT_ORDER.indexOf(b.agent));
  const shown = agent === "all" ? agents : agents.filter((a) => a.agent === agent);
  const solver = c?.solver;

  return (
    <>
      <PageHead crumbs={[{ label: `${run.scenario.id} · ${run.scenario.name}`, to: "/app/disruption" }, { label: "Agent workspace" }]}
        title="Agent workspace"
        sub={`Run ${run.run_id} · ${run.proposals.length} proposals from ${run.agents.length} agents · ${used.size} used by option C · ${rejectedAll.size} rejected in every option`}
        actions={<><Link className="btn btn-outline" to="/app/disruption">Back to disruption</Link><Link className="btn btn-primary" to="/app/plans">Review plan options</Link></>} />

      <div className="banner banner-teal" style={{ fontSize: 13 }}>
        <AiBadge />Agents only propose. Every quantity and cost below comes from deterministic tools; the coordinator and the optimizer decide what is used, and a planner approves.
        {run.llm.mode !== "llm" && " LLM off: rationales are templates."}
      </div>

      <div className="seg" role="group" aria-label="Filter by agent">
        <button type="button" className={agent === "all" ? "on" : ""} onClick={() => setAgent("all")}>All agents</button>
        {agents.map((a) => <button key={a.agent} type="button" className={agent === a.agent ? "on" : ""} onClick={() => setAgent(a.agent)}>{AGENT_LABEL[a.agent]} ({a.proposals.length})</button>)}
      </div>

      {shown.map((a) => (
        <Card key={a.agent} ai title={<span className="row" style={{ gap: 8 }}><AiBadge />{AGENT_LABEL[a.agent]} agent</span>}
          sub={AGENT_ROLE[a.agent]}
          right={<span className="muted num" style={{ fontSize: 12 }}>{a.proposals.length} proposals · {a.runtime_s.toFixed(2)} s{a.used_llm ? " · LLM" : " · template"}{a.timed_out ? " · timed out" : ""}</span>}>
          <div style={{ padding: 16, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 12 }}>
            {a.proposals.map((p) => <ProposalCard key={p.proposal_id} p={p} used={used.has(p.proposal_id)} rejectedReason={rejectedAll.get(p.proposal_id)} />)}
            {!a.proposals.length && <p className="t2" style={{ fontSize: 13 }}>No actions needed from this agent.</p>}
          </div>
          {(a.corrections.length > 0 || a.rejected_outputs.length > 0) && (
            <div style={{ padding: "0 16px 14px", fontSize: 12 }} className="muted">
              {a.corrections.map((x, i) => <div key={i}>Number-checker: {x}</div>)}
              {a.rejected_outputs.map((x, i) => <div key={`r${i}`}>Discarded LLM output: {x}</div>)}
            </div>
          )}
        </Card>
      ))}

      <Card title="Conflicts resolved by the coordinator" right={<span className="row" style={{ gap: 8 }}><span className="chip chip-n">{run.conflicts.length} conflicts</span>{solver && <span className="muted" style={{ fontSize: 12 }}>Optimizer: {solver.solver} · {solver.status} · {solver.runtime_s.toFixed(1)} s</span>}</span>}>
        {run.conflicts.length ? (
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">Rule</th><th scope="col">Conflict</th><th scope="col">Proposals</th><th scope="col">Resolution</th></tr></thead>
            <tbody>
              {run.conflicts.map((cf) => (
                <tr key={cf.conflict_id}>
                  <th scope="row"><span className="code">{cf.rule}</span></th>
                  <td><strong style={{ fontSize: 13 }}>{cf.title}</strong><div className="muted" style={{ fontSize: 12 }}>{cf.detail}</div></td>
                  <td>{cf.proposal_ids.map((id) => <span key={id} className="code" style={{ marginRight: 4 }}>{id}</span>)}</td>
                  <td className="t2" style={{ fontSize: 13 }}>{cf.resolution}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="t2" style={{ padding: 16, fontSize: 13 }}>No conflicts between proposals.</p>}
      </Card>

      {rejectedAll.size > 0 && (
        <Card title="Rejected proposals" sub="Rejected by hard constraints or policy · not used in any option" right={<span className="chip chip-bad">{rejectedAll.size} rejected</span>}>
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">Proposal</th><th scope="col">Agent</th><th scope="col" className="r">Est. cost</th><th scope="col">Reason</th></tr></thead>
            <tbody>
              {[...rejectedAll].map(([id, reason]) => {
                const p = run.proposals.find((x) => x.proposal_id === id);
                return (
                  <tr key={id}>
                    <th scope="row"><span className="code">{id}</span> {p ? ACTION_LABEL[p.action] ?? p.action : ""}</th>
                    <td>{p ? AGENT_LABEL[p.agent] : "–"}</td>
                    <td className="r num">{p?.est_cost ? lakh(p.est_cost, 2) : "–"}</td>
                    <td className="t2" style={{ fontSize: 13 }}>{reason}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </Card>
      )}
    </>
  );
}
