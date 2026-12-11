import type {
  AuditEvent, EvalSummary, Limits, Meta, NetworkResponse, RunSummary, RunView, SavedWhatIf, Scenario, StockCount,
  StockPosition, StockSaved, Task, AdminUser,
} from "./types";
import { accessToken } from "./auth";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function headers(extra?: HeadersInit): HeadersInit {
  const t = accessToken();
  return { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(extra || {}) };
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: headers(init?.headers) });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const body = await res.json();
      const d = body.detail;
      msg = typeof d === "string" ? d
        : d && typeof d.message === "string" ? [d.message, ...(Array.isArray(d.errors) ? d.errors : [])].join("\n")
        : JSON.stringify(d ?? body);
    } catch {
      /* keep statusText */
    }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

const post = <T>(path: string, body: unknown) => req<T>(path, { method: "POST", body: JSON.stringify(body) });

export interface CustomDisruption {
  supplier: string; start_day: number; duration: number; capacity_factor: number;
  demand_shock_pct: number; s2_capacity_factor: number;
}

export const api = {
  meta: () => req<Meta>("/api/meta"),
  scenarios: (seed: number) => req<Scenario[]>(`/api/scenarios?seed=${seed}`),
  network: (seed: number, scenario: string) =>
    req<NetworkResponse>(`/api/network?seed=${seed}&scenario_id=${encodeURIComponent(scenario)}`),
  dataSources: (seed: number) =>
    req<{ seed: number; data_hash: string; dir: string; files: { file: string; sha256: string; rows: number | null; bytes: number | null }[] }>(
      `/api/data-sources?seed=${seed}`),
  startRun: (body: { seed: number; scenario_id: string; custom?: CustomDisruption | null; llm: boolean;
    limits?: Limits; planner: string; role: string; with_baselines?: boolean; use_stock_counts?: boolean }) =>
    post<{ run_id: string }>("/api/runs", body),
  runs: () => req<RunSummary[]>("/api/runs"),
  run: (id: string) => req<RunView>(`/api/runs/${id}`),
  decide: (id: string, body: { option: string; decision: "APPROVE" | "REJECT"; planner: string; role: string;
    reason?: string | null; note?: string | null }) =>
    post<{ status: string; audit: AuditEvent; tasks?: Task[] }>(`/api/runs/${id}/decision`, body),
  headDecide: (id: string, body: { decision: "APPROVE" | "REJECT"; planner: string; role: string; reason?: string | null }) =>
    post<{ status: string; audit: AuditEvent }>(`/api/runs/${id}/head-decision`, body),
  modify: (id: string, body: { option: string; planner: string; role: string; limits: Limits; note?: string | null; llm: boolean }) =>
    post<{ revision: number }>(`/api/runs/${id}/modify`, body),
  tasks: (runId?: string) => req<Task[]>(`/api/tasks${runId ? `?run_id=${runId}` : ""}`),
  updateTask: (id: string, body: { status: Task["status"]; planner: string; role: string; note?: string }) =>
    post<Task>(`/api/tasks/${encodeURIComponent(id)}`, body),
  audit: (runId?: string) =>
    req<{ events: AuditEvent[]; chain: { ok: boolean; events: number; broken_at: number | null } }>(
      `/api/audit${runId ? `?run_id=${runId}` : ""}`),
  /** Fetched with the session token (a plain link cannot send it), returned as a Blob to save. */
  auditCsv: async (runId?: string) => {
    const res = await fetch(`/api/audit.csv${runId ? `?run_id=${runId}` : ""}`, { headers: headers() });
    if (!res.ok) throw new ApiError(res.status, res.statusText);
    return res.blob();
  },
  me: () => req<{ auth: boolean; user_id?: string; email?: string; name?: string; role?: string }>("/api/me"),
  session: () => post<{ ok: boolean }>("/api/session", {}),
  evaluation: () => req<EvalSummary>("/api/evaluation"),
  adminUsers: () => req<AdminUser[]>("/api/admin/users"),
  inviteUser: (body: { email: string; full_name: string; role: string }) => post<AdminUser>("/api/admin/users/invite", body),
  setUserRole: (id: string, role: string) => post<AdminUser>(`/api/admin/users/${id}/role`, { role }),
  setUserActive: (id: string, active: boolean) => post<AdminUser & { warning?: string }>(`/api/admin/users/${id}/active`, { active }),
  stock: () => req<StockPosition>("/api/stock"),
  stockHistory: (limit = 50) => req<StockCount[]>(`/api/stock/history?limit=${limit}`),
  saveStock: (body: { entries: { node_id: string; sku: string; counted: number; blocked: number; note?: string | null }[];
    planner: string; role: string }) => post<StockSaved>("/api/stock", body),
  uploadStockCsv: (body: { csv: string; planner: string; role: string }) => post<StockSaved>("/api/stock/csv", body),
  savedWhatIf: () => req<SavedWhatIf[]>("/api/what-if/scenarios"),
  saveWhatIf: (body: { name: string; seed: number; params: CustomDisruption; expedite_budget_inr: number | null;
    fill_rate?: number | null; extra_cost_inr?: number | null; run_id?: string | null; planner: string; role: string }) =>
    post<SavedWhatIf>("/api/what-if/scenarios", body),
  deleteWhatIf: (key: string) => req<{ ok: boolean }>(`/api/what-if/scenarios/${encodeURIComponent(key)}`, { method: "DELETE" }),
};

/** Save the audit CSV (optionally for one run) through the browser's download. */
export async function downloadAuditCsv(runId?: string) {
  const url = URL.createObjectURL(await api.auditCsv(runId));
  const a = document.createElement("a");
  a.href = url; a.download = runId ? `audit_${runId}.csv` : "audit_log.csv"; a.click();
  URL.revokeObjectURL(url);
}
