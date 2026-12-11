import type {
  AuditEvent, EvalSummary, Limits, Meta, NetworkResponse, RunSummary, RunView, Scenario, Task,
} from "./types";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const body = await res.json();
      msg = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail ?? body);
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
    limits?: Limits; planner: string; role: string; with_baselines?: boolean }) =>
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
  auditCsvUrl: (runId?: string) => `/api/audit.csv${runId ? `?run_id=${runId}` : ""}`,
  evaluation: () => req<EvalSummary>("/api/evaluation"),
};
