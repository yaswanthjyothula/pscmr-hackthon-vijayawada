import { Link } from "react-router-dom";
import { Icon, Logo, Wordmark } from "../components/Icon";
import { AiBadge } from "../components/ui";
import { useAsync } from "../lib/hooks";
import { api } from "../lib/api";
import { pct } from "../lib/format";
import { useApp } from "../lib/store";

const STEPS = [
  ["Detect", "Supplier capacity data flags the disruption and sizes the coil shortage per plant."],
  ["Propose", "Four specialist agents suggest actions with quantities, costs and confidence."],
  ["Reconcile", "The coordinator resolves conflicts and a MILP optimizer builds options A, B and C under hard constraints."],
  ["Explain", "Plain-language rationale; every number in it is checked against solver output."],
  ["Decide", "A planner approves, modifies or rejects. Nothing executes without a human."],
];
const AGENTS = [
  ["Demand Intelligence", "Ranks demand at risk by warehouse and customer class; proposes priority and deferral."],
  ["Supplier Risk", "Finds alternate and backup suppliers, MOQ and activation lead time; proposes sourcing splits."],
  ["Inventory", "Spots surplus stock and safety-stock headroom; proposes reallocations and production moves."],
  ["Logistics", "Prices express, air and transfer lanes; proposes expedites and DC-to-DC transfers."],
  ["Coordinator", "Detects conflicts (CF-1 to CF-5), runs the optimizer and validator, and presents three costed options."],
];
const FAQ = [
  ["Does the AI change orders in our ERP?", "No. OpenChAIn only recommends. Approved plans become tasks for your teams; nothing is written to any external system."],
  ["What does the language model actually do?", "It writes explanations. Quantities, costs and KPIs come from deterministic tools and the optimizer, and a number-checker rejects any figure that does not match them. Without an API key it falls back to template text."],
  ["Is it reproducible?", "Yes. The same seed and configuration give identical data, plans and KPIs, and each decision is logged with the config and data hashes."],
  ["How were the results measured?", "Three methods on five scenarios and 20 seeds in one daily simulator: a reorder-rule baseline, optimization with perfect foresight, and OpenChAIn planning from the alert."],
];

export function Landing() {
  const ev = useAsync(() => api.evaluation(), []);
  const { meta } = useApp();
  const s = ev.data?.summary?.["SC-1"];
  const m = (meth: string, k: string) => { const x = s?.[meth]?.[k]; return x && typeof x === "object" ? x.mean : null; };
  const eff = meta?.effort_model;
  return (
    <div className="landing">
      <header className="ld-nav">
        <Link to="/" className="row" style={{ gap: 8 }}><Logo /><Wordmark /></Link>
        <nav aria-label="Sections" className="ld-links">
          <a href="#how">How it works</a><a href="#agents">Agents</a><a href="#results">Results</a><a href="#trust">Governance</a><a href="#faq">FAQ</a>
        </nav>
        <div className="row"><Link className="btn btn-outline" to="/signin">Sign in</Link><Link className="btn btn-primary" to="/app/control-tower">Open the demo</Link></div>
      </header>

      <section className="ld-hero">
        <div className="ld-wrap" style={{ display: "grid", gridTemplateColumns: "minmax(0,1.05fr) minmax(0,1fr)", gap: 48, alignItems: "center" }}>
          <div className="stack" style={{ gap: 20 }}>
            <span className="eyebrow">Multi-agent disruption response for supply-chain planners</span>
            <h1 style={{ fontSize: 46, lineHeight: 1.08, letterSpacing: "-0.03em" }}>AI proposes, mathematics validates, humans decide.</h1>
            <p className="t2" style={{ fontSize: 17, lineHeight: 1.6, maxWidth: 560 }}>
              When a critical supplier goes down, OpenChAIn sizes the shortage, four specialist agents propose recovery actions,
              an optimizer reconciles them into costed plans, and your planner approves, modifies or rejects. Every decision is logged.
            </p>
            <div className="row"><Link className="btn btn-primary btn-lg" to="/app/control-tower">Open the demo <Icon name="arrow" size={16} /></Link><a className="btn btn-outline btn-lg" href="#results">See the results</a></div>
            <span className="muted" style={{ fontSize: 13 }}>Recommendations only · no auto-execution · hash-chained audit trail</span>
          </div>
          <div className="card-ai" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12, background: "var(--surface)" }}>
            <div className="banner banner-red" style={{ padding: "10px 12px" }}><span className="dot-pulse" /><div><strong>S1 Pune shut for 7 days</strong><div className="t2" style={{ fontSize: 12 }}>VoltEdge Appliances · motor coils · 3 weeks before Diwali</div></div></div>
            {[["A", "Lowest cost"], ["B", "Highest service"], ["C", "Balanced"]].map(([o, l]) => (
              <div key={o} className="spread" style={{ padding: "10px 12px", border: `1px solid ${o === "C" ? "var(--teal-bar)" : "var(--border)"}`, borderRadius: 10 }}>
                <span className="row" style={{ gap: 8 }}><span style={{ width: 24, height: 24, borderRadius: 6, background: "var(--navy-tint)", color: "var(--navy-2)", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12 }}>{o}</span><strong style={{ fontSize: 14 }}>Option {o} · {l}</strong></span>
                {o === "C" ? <span className="tag-rec">Recommended</span> : <AiBadge />}
              </div>
            ))}
            <div className="row" style={{ justifyContent: "flex-end" }}><span className="btn btn-danger btn-sm" aria-hidden="true">Reject</span><span className="btn btn-solid btn-sm" aria-hidden="true">Modify</span><span className="btn btn-primary btn-sm" aria-hidden="true">Approve</span></div>
          </div>
        </div>
      </section>

      <section className="ld-sec">
        <div className="ld-wrap">
          <span className="eyebrow">The problem</span>
          <h2 className="ld-h2">Disruptions move in hours. Planning still moves in days.</h2>
          <div className="grid-3" style={{ marginTop: 24 }}>
            {[["Late detection", "Supplier problems surface through emails and calls, often after a plant has started burning safety stock."],
              ["Siloed teams", "Demand, procurement, inventory and logistics each optimise their own spreadsheet. Nobody sees the trade-offs end to end."],
              ["Slow, reactive rules", "Reorder points fire after stock is gone; by the time a plan is agreed the cheap options have expired."]].map(([t, d]) => (
              <div key={t} className="card card-pad"><h3 style={{ fontSize: 16 }}>{t}</h3><p className="t2" style={{ fontSize: 14, marginTop: 6 }}>{d}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="ld-sec ld-alt">
        <div className="ld-wrap">
          <span className="eyebrow">How it works</span>
          <h2 className="ld-h2">Five steps from alert to approved plan</h2>
          <ol className="ld-steps">
            {STEPS.map(([t, d], i) => <li key={t} className="card card-pad"><span className="num muted" style={{ fontWeight: 700 }}>{String(i + 1).padStart(2, "0")}</span><h3 style={{ fontSize: 16 }}>{t}</h3><p className="t2" style={{ fontSize: 13 }}>{d}</p></li>)}
          </ol>
        </div>
      </section>

      <section id="agents" className="ld-sec">
        <div className="ld-wrap">
          <span className="eyebrow">The agents</span>
          <h2 className="ld-h2">Four specialists and a coordinator that does the maths</h2>
          <div className="grid-3" style={{ marginTop: 24 }}>
            {AGENTS.map(([t, d]) => <div key={t} className="card-ai card-pad" style={{ background: "var(--surface)" }}><span className="row" style={{ gap: 8 }}><AiBadge /><h3 style={{ fontSize: 16 }}>{t}</h3></span><p className="t2" style={{ fontSize: 13, marginTop: 8 }}>{d}</p></div>)}
          </div>
        </div>
      </section>

      <section id="results" className="ld-sec ld-alt">
        <div className="ld-wrap">
          <span className="eyebrow">Measured results</span>
          <h2 className="ld-h2">Same disruption, same simulator, three methods</h2>
          <div className="grid-3" style={{ marginTop: 24 }}>
            <div className="card card-pad"><span className="kpi-label">Fill rate during SC-1</span><div className="row" style={{ alignItems: "baseline", gap: 10, marginTop: 8 }}><span className="kpi-val num muted">{pct(m("reorder", "fill_rate"))}</span><Icon name="arrow" size={16} /><span className="kpi-val num" style={{ color: "var(--teal)" }}>{pct(m("openchain", "fill_rate"))}</span></div><p className="muted" style={{ fontSize: 12 }}>Reorder rule → OpenChAIn option C</p></div>
            <div className="card card-pad"><span className="kpi-label">Key-account fill rate</span><div className="row" style={{ alignItems: "baseline", gap: 10, marginTop: 8 }}><span className="kpi-val num muted">{pct(m("reorder", "fill_rate_key"))}</span><Icon name="arrow" size={16} /><span className="kpi-val num" style={{ color: "var(--teal)" }}>{pct(m("openchain", "fill_rate_key"))}</span></div><p className="muted" style={{ fontSize: 12 }}>Target {pct(meta?.service_targets.KEY)}</p></div>
            <div className="card card-pad"><span className="kpi-label">Planner effort per disruption (estimate)</span><div className="row" style={{ alignItems: "baseline", gap: 10, marginTop: 8 }}><span className="kpi-val num muted">{eff?.manual.hours ?? "–"} h</span><Icon name="arrow" size={16} /><span className="kpi-val num" style={{ color: "var(--teal)" }}>{eff?.openchain.hours ?? "–"} h</span></div><p className="muted" style={{ fontSize: 12 }}>Assumption-based effort model</p></div>
          </div>
          <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>
            {ev.data?.available ? `Means over ${ev.data.seeds?.length} seeds, VoltEdge simulation: 42-day horizon, S1 shut days 10–16. Optimization with perfect foresight reaches ${pct(m("opt_only", "fill_rate"))} because it acts before the alert; OpenChAIn plans only from the alert.` : "Run evaluate.py to fill in measured results."}
          </p>
        </div>
      </section>

      <section id="trust" className="ld-sec">
        <div className="ld-wrap">
          <span className="eyebrow">Governance</span>
          <h2 className="ld-h2">Built so a planner can defend every decision</h2>
          <div className="grid-3" style={{ marginTop: 24 }}>
            {[["Numbers from tools, not the model", "The LLM never computes. A number-checker verifies every figure in its text."],
              ["Humans approve", "Agents propose, the coordinator builds options, a planner decides. Spend above the limit goes to the supply chain head."],
              ["Replayable audit", "Append-only, hash-chained log with config and data hashes. Same seed, same plan."]].map(([t, d]) => (
              <div key={t} className="card card-pad"><Icon name="policies" color="var(--teal)" /><h3 style={{ fontSize: 16, marginTop: 8 }}>{t}</h3><p className="t2" style={{ fontSize: 13, marginTop: 6 }}>{d}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="ld-sec ld-alt">
        <div className="ld-wrap" style={{ maxWidth: 820 }}>
          <span className="eyebrow">FAQ</span>
          <h2 className="ld-h2">Questions planners ask</h2>
          <div className="stack" style={{ marginTop: 20 }}>
            {FAQ.map(([q, a]) => <details key={q} className="card card-pad"><summary style={{ cursor: "pointer", fontWeight: 600 }}>{q}</summary><p className="t2" style={{ marginTop: 8, fontSize: 14 }}>{a}</p></details>)}
          </div>
        </div>
      </section>

      <footer className="ld-foot"><div className="ld-wrap spread"><span className="row" style={{ gap: 8 }}><Logo size={20} /><span className="muted" style={{ fontSize: 13 }}>OpenChAIn · hackathon proof of concept · VoltEdge Appliances is fictional</span></span><Link to="/app/control-tower">Open the demo →</Link></div></footer>
    </div>
  );
}
