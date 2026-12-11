import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { canRun, useApp } from "../lib/store";
import type { Scenario } from "../lib/types";
import { Icon } from "./Icon";
import { AiBadge } from "./ui";

const STEPS = [
  { key: "Validating", label: "Validate data", sub: "8 quality rules" },
  { key: "Detecting", label: "Detect & size", sub: "Shortage per plant" },
  { key: "(1 of 4)", label: "Demand agent", sub: "Demand at risk" },
  { key: "(4 of 4)", label: "3 specialist agents", sub: "Supply, inventory, logistics" },
  { key: "Resolving", label: "Coordinator + MILP", sub: "Conflicts, options A B C" },
  { key: "Simulating", label: "Simulate & explain", sub: "Baselines, rationale" },
];

export function stepIndex(stage?: string) {
  if (!stage) return -1;
  if (stage === "Done") return STEPS.length;
  if (stage.startsWith("Writing")) return 5;
  const i = STEPS.findIndex((s) => stage.includes(s.key));
  return i;
}

/** Scenario controls (spec UI sidebar): scenario, seed, LLM on/off, and the Run agents button. */
export function RunControls({ compact = false }: { compact?: boolean }) {
  const { seed, setSeed, scenarioId, setScenarioId, role, person, setRunId, run, meta, showToast, stockTick } = useApp();
  const [scen, setScen] = useState<Scenario[]>([]);
  const [llm, setLlm] = useState(true);
  const [useCounts, setUseCounts] = useState(true);
  const [counts, setCounts] = useState<{ n: number; stale: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nav = useNavigate();
  useEffect(() => { api.scenarios(seed).then(setScen).catch(() => setScen([])); }, [seed]);
  useEffect(() => {
    api.stock().then((s) => {
      const c = s.rows.filter((r) => r.count);
      setCounts({ n: c.length, stale: c.filter((r) => (r.count?.age_days ?? 0) > s.stale_after_days).length });
    }).catch(() => setCounts(null));
  }, [stockTick, run?.run_id]);
  const withCounts = useCounts && !!counts?.n;
  const running = run?.status === "RUNNING";
  const allowed = canRun(role);
  const start = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.startRun({ seed, scenario_id: scenarioId, llm: llm && !!meta?.llm_available, planner: person, role,
        use_stock_counts: withCounts });
      setRunId(r.run_id);
      showToast({ title: `Run ${r.run_id} started`, sub: "Agents are proposing actions; options appear in a few seconds" });
      if (compact) nav("/app/disruption");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="row" style={{ alignItems: "flex-end", gap: 10 }}>
      <div>
        <label className="lbl" htmlFor="rc-sc">Scenario</label>
        <select id="rc-sc" className="input" style={{ width: 300 }} value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
          {scen.map((s) => <option key={s.id} value={s.id}>{s.id} · {s.name}</option>)}
        </select>
      </div>
      <div>
        <label className="lbl" htmlFor="rc-seed">Seed</label>
        <input id="rc-seed" className="input num" type="number" min={0} max={10000} style={{ width: 84 }} value={seed}
          onChange={(e) => setSeed(Math.max(0, Math.min(10000, Number(e.target.value) || 0)))} />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, height: 38, fontSize: 13 }}
        title={meta?.llm_available ? "LLM writes the rationale; numbers still come from tools" : "No LLM_API_KEY on the server: template explanations"}>
        <button type="button" role="switch" aria-checked={llm && !!meta?.llm_available} className={`switch${llm && meta?.llm_available ? " on" : ""}`}
          disabled={!meta?.llm_available} onClick={() => setLlm(!llm)} aria-label="LLM explanations" />
        LLM {meta?.llm_available ? (llm ? "on" : "off") : "unavailable"}
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, height: 38, fontSize: 13 }}
        title={counts?.n ? "Plan from the latest physical counts (Stock update page), frozen when the run starts" : "No stock counts entered yet: runs use the generated inventory"}>
        <button type="button" role="switch" aria-checked={withCounts} className={`switch${withCounts ? " on" : ""}`}
          disabled={!counts?.n} onClick={() => setUseCounts(!useCounts)} aria-label="Plan from latest stock counts" />
        {counts?.n ? `Stock counts ${withCounts ? "on" : "off"} (${counts.n}${counts.stale ? `, ${counts.stale} stale` : ""})` : "No stock counts yet"}
      </label>
      <button className="btn btn-primary btn-lg" type="button" onClick={start} disabled={!allowed || busy || running}
        title={allowed ? undefined : `${role} cannot run the agents`}>
        <Icon name="play" size={16} stroke={0} style={{ fill: "currentColor" }} />{running ? "Agents running…" : run ? "Re-run agents" : "Run agents"}
      </button>
      {err && <span className="chip chip-bad" role="alert">{err}</span>}
    </div>
  );
}

export function RunProgress() {
  const { run } = useApp();
  const nav = useNavigate();
  if (!run) return null;
  const running = run.status === "RUNNING";
  const idx = running ? stepIndex(run.stage) : STEPS.length;
  const done = !running && run.status !== "FAILED" && run.status !== "BLOCKED";
  return (
    <section className="card-ai" aria-label="Agent run progress" aria-live="polite" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="spread" style={{ flexWrap: "wrap" }}>
        <div className="row" style={{ gap: 10 }}>
          <AiBadge />
          <strong>{running ? `Run ${run.run_id} · ${run.stage ?? "Queued"}` : done ? `Run ${run.run_id} complete` : `Run ${run.run_id} stopped`}</strong>
          {!running && done && (
            <span className="muted num" style={{ fontSize: 12 }}>
              {run.proposals.length} proposals · {run.conflicts.length} conflicts · {run.runtime_s.toFixed(1)} s to options · LLM {run.llm.mode}
            </span>
          )}
        </div>
        {done && <button className="btn btn-primary" type="button" onClick={() => nav("/app/plans")}>Review options A, B, C →</button>}
      </div>
      {running && <div className="progress" aria-hidden="true"><span style={{ width: `${Math.round((run.progress ?? 0) * 100)}%` }} /></div>}
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
        {STEPS.map((s, i) => {
          const isDone = i < idx, active = i === idx && running;
          return (
            <li key={s.label} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ height: 4, borderRadius: 2, background: isDone ? "var(--teal-bar)" : active ? "var(--teal-line)" : "var(--surface-3)" }} />
              <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: isDone || active ? "var(--teal)" : "var(--text-3)" }}>
                {isDone && <Icon name="check" size={14} stroke={3} />}
                {active && <Icon name="spinner" size={14} stroke={3} className="spin" />}
                {s.label}
              </span>
              <span className="muted" style={{ fontSize: 11 }}>{s.sub}</span>
            </li>
          );
        })}
      </ol>
      {run.status === "FAILED" && <div className="banner banner-red">{run.error?.message}</div>}
      {run.status === "BLOCKED" && (
        <div className="banner banner-red" style={{ flexDirection: "column", alignItems: "flex-start" }}>
          <strong>Run stopped: blocking data-quality issues. Fix the data and run again.</strong>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{run.error?.issues?.map((i, k) => <li key={k}>{i.rule} · {i.file}{i.row != null ? ` row ${i.row}` : ""}: {i.message}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
