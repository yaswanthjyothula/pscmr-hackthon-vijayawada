import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";
import type { Meta, Role, RunView } from "./types";

export const ROLES: Role[] = [
  "SAP admin", "Super admin", "Supply chain head", "Auditor", "Supply chain planner",
  "Execution – Procurement", "Execution – Logistics", "Execution – Warehouse", "Execution – Plant", "Viewer",
];

// Demo people per role (from the design's top bar)
export const PEOPLE: Record<Role, [string, string]> = {
  "SAP admin": ["Arjun Kulkarni", "AK"], "Super admin": ["Meera Joshi", "MJ"], "Supply chain head": ["Vikram Mehta", "VM"],
  "Auditor": ["Kavita Iyer", "KI"], "Supply chain planner": ["Ananya Rao", "AR"],
  "Execution – Procurement": ["Priya Nair", "PN"], "Execution – Logistics": ["Rahul Desai", "RD"],
  "Execution – Warehouse": ["Sunil Patil", "SP"], "Execution – Plant": ["Deepak Sharma", "DS"], "Viewer": ["Neha Gupta", "NG"],
};

/** One-letter role code used for page access (design Sidebar.dc.html). */
export const roleCode = (r: Role) =>
  r.startsWith("Execution") ? "X" :
  ({ "SAP admin": "D", "Super admin": "S", "Supply chain head": "H", "Auditor": "A", "Supply chain planner": "P", "Viewer": "V" } as Record<string, string>)[r] ?? "P";

export const canDecide = (r: Role) => "PHS".includes(roleCode(r));
export const canRun = canDecide;
export const canHeadApprove = (r: Role) => "HS".includes(roleCode(r));
export const isExecution = (r: Role) => roleCode(r) === "X";
export const teamOf = (r: Role) => (r.startsWith("Execution – ") ? r.replace("Execution – ", "") : null);

interface AppState {
  role: Role; setRole: (r: Role) => void;
  dark: boolean; toggleDark: () => void;
  person: string; initials: string;
  seed: number; setSeed: (s: number) => void;
  scenarioId: string; setScenarioId: (s: string) => void;
  runId: string | null; setRunId: (id: string | null) => void;
  run: RunView | null; refreshRun: () => Promise<void>;
  meta: Meta | null;
  toast: { title: string; sub?: string; link?: { to: string; label: string } } | null;
  showToast: (t: AppState["toast"]) => void;
}

const Ctx = createContext<AppState | null>(null);

function usePersist<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`oc.${key}`);
      return raw == null ? init : (JSON.parse(raw) as T);
    } catch {
      return init;
    }
  });
  const set = useCallback((nv: T) => {
    setV(nv);
    try { localStorage.setItem(`oc.${key}`, JSON.stringify(nv)); } catch { /* private mode */ }
  }, [key]);
  return [v, set];
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = usePersist<Role>("role", "Supply chain planner");
  const [dark, setDark] = usePersist<boolean>("dark", false);
  const [seed, setSeed] = usePersist<number>("seed", 42);
  const [scenarioId, setScenarioId] = usePersist<string>("scenario", "SC-1");
  const [runId, setRunIdRaw] = usePersist<string | null>("run", null);
  const [run, setRun] = useState<RunView | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [toast, setToast] = useState<AppState["toast"]>(null);

  useEffect(() => { api.meta().then(setMeta).catch(() => setMeta(null)); }, []);

  const refreshRun = useCallback(async () => {
    if (!runId) { setRun(null); return; }
    try {
      const r = await api.run(runId);
      setRun(r);
    } catch {
      setRun(null);
      setRunIdRaw(null); // server restarted: runs live in memory
    }
  }, [runId, setRunIdRaw]);

  useEffect(() => { refreshRun(); }, [refreshRun]);

  // poll while a run is in progress
  useEffect(() => {
    if (!run || run.status !== "RUNNING") return;
    const t = setInterval(refreshRun, 600);
    return () => clearInterval(t);
  }, [run, refreshRun]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const setRunId = useCallback((id: string | null) => { setRun(null); setRunIdRaw(id); }, [setRunIdRaw]);

  const value = useMemo<AppState>(() => ({
    role, setRole, dark, toggleDark: () => setDark(!dark),
    person: PEOPLE[role][0], initials: PEOPLE[role][1],
    seed, setSeed, scenarioId, setScenarioId, runId, setRunId, run, refreshRun, meta,
    toast, showToast: setToast,
  }), [role, setRole, dark, setDark, seed, setSeed, scenarioId, setScenarioId, runId, setRunId, run, refreshRun, meta, toast]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
