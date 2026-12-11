import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { setCalendarStart } from "./format";
import { initialsOf, initSupabase, setAccessToken, supabase } from "./auth";
import type { Meta, Role, RunSummary, RunView, Task } from "./types";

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

export interface Profile { userId: string; email: string; name: string; role: Role }
export type RealtimeStatus = "disabled" | "connecting" | "subscribed" | "fallback";

interface AppState {
  role: Role; setRole: (r: Role) => void;
  /** Supabase sign-in configured on the server. False = demo mode (role picker). */
  authEnabled: boolean;
  /** Meta loaded and, with sign-in on, the session checked. Pages wait for this before calling the API. */
  authReady: boolean;
  user: Profile | null;
  signOut: () => Promise<void>;
  dark: boolean; toggleDark: () => void;
  person: string; initials: string;
  seed: number; setSeed: (s: number) => void;
  scenarioId: string; setScenarioId: (s: string) => void;
  runId: string | null; setRunId: (id: string | null) => void;
  run: RunView | null; refreshRun: () => Promise<void>;
  runs: RunSummary[]; tasks: Task[]; refreshCounts: () => Promise<void>;
  realtimeStatus: RealtimeStatus;
  runsTick: number; tasksTick: number; auditTick: number; profilesTick: number; stockTick: number; scenariosTick: number;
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
  const [demoRole, setDemoRole] = usePersist<Role>("role", "Supply chain planner");
  const [dark, setDark] = usePersist<boolean>("dark", false);
  const [seed, setSeed] = usePersist<number>("seed", 42);
  const [scenarioId, setScenarioId] = usePersist<string>("scenario", "SC-1");
  const [runId, setRunIdRaw] = usePersist<string | null>("run", null);
  const [run, setRun] = useState<RunView | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [toast, setToast] = useState<AppState["toast"]>(null);

  const [metaLoaded, setMetaLoaded] = useState(false);
  const [user, setUser] = useState<Profile | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);

  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>("disabled");
  const [runsTick, setRunsTick] = useState(0);
  const [tasksTick, setTasksTick] = useState(0);
  const [auditTick, setAuditTick] = useState(0);
  const [profilesTick, setProfilesTick] = useState(0);
  const [stockTick, setStockTick] = useState(0);
  const [scenariosTick, setScenariosTick] = useState(0);

  useEffect(() => {
    api.meta().then((m) => { setCalendarStart(m.calendar_start); setMeta(m); }).catch(() => setMeta(null)).finally(() => setMetaLoaded(true));
  }, []);

  const authEnabled = !!meta?.auth?.enabled;
  const authReady = metaLoaded && (!authEnabled || sessionChecked);

  // Sign-in: the role always comes from the server (/api/me reads the profile the database holds).
  useEffect(() => {
    if (!authEnabled) return;
    const sb = initSupabase(meta?.auth);
    if (!sb) return;
    const load = async (token: string | null, fresh: boolean) => {
      setAccessToken(token);
      if (!token) { setUser(null); setSessionChecked(true); return; }
      try {
        const me = await api.me();
        if (me.auth && me.role) {
          setUser({ userId: me.user_id ?? "", email: me.email ?? "", name: me.name ?? me.email ?? "", role: me.role as Role });
          if (fresh) api.session().catch(() => {});
        } else setUser(null);
      } catch {
        setUser(null);
      } finally {
        setSessionChecked(true);
      }
    };
    sb.auth.getSession().then(({ data }) => load(data.session?.access_token ?? null, false));
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;
      if (event === "TOKEN_REFRESHED") { setAccessToken(session?.access_token ?? null); return; }
      load(session?.access_token ?? null, event === "SIGNED_IN");
    });
    return () => sub.subscription.unsubscribe();
  }, [authEnabled, meta?.auth]);

  const signOut = useCallback(async () => {
    await supabase()?.auth.signOut();
    setAccessToken(null);
    setUser(null);
    setRuns([]);
    setTasks([]);
  }, []);

  const role: Role = authEnabled ? (user?.role ?? "Viewer") : demoRole;
  const setRole = useCallback((r: Role) => { if (!authEnabled) setDemoRole(r); }, [authEnabled, setDemoRole]);
  const apiReady = authReady && (!authEnabled || !!user);

  const refreshRun = useCallback(async () => {
    if (!apiReady) return;
    if (!runId) {
      // Nothing chosen in this browser (new device, cleared storage): open the newest finished run.
      try {
        const latest = (await api.runs()).find((x) => x.status !== "RUNNING" && x.status !== "FAILED");
        if (latest) { setRunIdRaw(latest.run_id); return; }
      } catch { /* no access to runs, or offline */ }
      setRun(null); return;
    }
    try {
      const r = await api.run(runId);
      setRun(r);
    } catch {
      setRun(null);
      setRunIdRaw(null); // server restarted and no persisted run found
    }
  }, [runId, setRunIdRaw, apiReady]);

  const refreshCounts = useCallback(async () => {
    if (!apiReady) return;
    try {
      const [r, t] = await Promise.all([api.runs(), api.tasks()]);
      setRuns(r);
      setTasks(t);
    } catch { /* ignore transient network errors */ }
  }, [apiReady]);

  const runIdRef = useRef(runId);
  runIdRef.current = runId;
  const refreshRunRef = useRef(refreshRun);
  refreshRunRef.current = refreshRun;
  const refreshCountsRef = useRef(refreshCounts);
  refreshCountsRef.current = refreshCounts;
  const userIdRef = useRef(user?.userId);
  userIdRef.current = user?.userId;

  useEffect(() => { refreshRun(); }, [refreshRun]);
  useEffect(() => { refreshCounts(); }, [refreshCounts]);

  // Supabase Realtime subscriptions for live multi-client sync across profiles, runs, tasks, and audit log.
  useEffect(() => {
    const sb = supabase();
    if (!authEnabled || !user || !sb) {
      setRealtimeStatus("disabled");
      return;
    }
    setRealtimeStatus("connecting");
    const channel = sb
      .channel("openchain-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (payload) => {
        setProfilesTick((n) => n + 1);
        const next = payload.new as { id?: string; role?: string } | undefined;
        if (next?.id && next.id === userIdRef.current && next.role) {
          api.me().then((me) => {
            if (me.auth && me.role) {
              setUser({ userId: me.user_id ?? "", email: me.email ?? "", name: me.name ?? me.email ?? "", role: me.role as Role });
            }
          }).catch(() => {});
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "runs" }, (payload) => {
        setRunsTick((n) => n + 1);
        refreshCountsRef.current();
        const next = payload.new as { run_id?: string; status?: RunView["status"]; stage?: string; progress?: number } | undefined;
        if (next?.run_id && next.run_id === runIdRef.current) {
          if (next.status === "RUNNING") {
            setRun((prev) => (prev && prev.run_id === next.run_id
              ? { ...prev, stage: next.stage ?? prev.stage, progress: next.progress ?? prev.progress }
              : prev));
          } else {
            refreshRunRef.current();
          }
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => {
        setTasksTick((n) => n + 1);
        refreshCountsRef.current();
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "stock_counts" }, () => {
        setStockTick((n) => n + 1);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "saved_scenarios" }, () => {
        setScenariosTick((n) => n + 1);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "audit_events" }, () => {
        setAuditTick((n) => n + 1);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setRealtimeStatus("subscribed");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setRealtimeStatus("fallback");
      });

    return () => {
      sb.removeChannel(channel);
    };
  }, [authEnabled, user?.userId]);

  const liveSyncActive = realtimeStatus === "subscribed" && !!meta?.sync?.tables_ready;

  // Fallback polling when Supabase Realtime is inactive (offline demo mode or migration not yet applied)
  useEffect(() => {
    if (!apiReady || liveSyncActive) return;
    const t = setInterval(refreshCounts, 4000);
    return () => clearInterval(t);
  }, [apiReady, liveSyncActive, refreshCounts]);

  // Poll while a run is in progress (600 ms fallback, or 2 s safety check when Realtime is active)
  useEffect(() => {
    if (!run || run.status !== "RUNNING") return;
    const t = setInterval(refreshRun, liveSyncActive ? 2000 : 600);
    return () => clearInterval(t);
  }, [run, liveSyncActive, refreshRun]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const setRunId = useCallback((id: string | null) => { setRun(null); setRunIdRaw(id); }, [setRunIdRaw]);

  const value = useMemo<AppState>(() => ({
    role, setRole, dark, toggleDark: () => setDark(!dark),
    person: authEnabled ? (user?.name ?? "") : PEOPLE[role][0],
    initials: authEnabled ? initialsOf(user?.name || user?.email || "?") : PEOPLE[role][1],
    authEnabled, authReady, user, signOut,
    seed, setSeed, scenarioId, setScenarioId, runId, setRunId, run, refreshRun,
    runs, tasks, refreshCounts, realtimeStatus, runsTick, tasksTick, auditTick, profilesTick, stockTick, scenariosTick, meta,
    toast, showToast: setToast,
  }), [role, setRole, authEnabled, authReady, user, signOut, dark, setDark, seed, setSeed, scenarioId, setScenarioId, runId, setRunId, run, refreshRun, runs, tasks, refreshCounts, realtimeStatus, runsTick, tasksTick, auditTick, profilesTick, stockTick, scenariosTick, meta, toast]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
