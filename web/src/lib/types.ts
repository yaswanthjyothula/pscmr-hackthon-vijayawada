// Shapes returned by the FastAPI server (api/server.py). Numbers are always computed server-side.

export type Role =
  | "SAP admin" | "Super admin" | "Supply chain head" | "Auditor" | "Supply chain planner"
  | "Execution – Procurement" | "Execution – Logistics" | "Execution – Warehouse" | "Execution – Plant" | "Viewer";

export interface KPIs {
  fill_rate: number; fill_rate_key: number; fill_rate_standard: number; backorders: number;
  total_landed_cost: number; recovery_time: number | null; inventory_days: number; constraint_violations: number;
  runtime_s: number; lost_sales_units: number; cost_breakdown: Record<string, number>;
}

export interface Scenario {
  id: string; name: string; description: string;
  disruptions: { supplier_id: string; start_day: number; end_day: number; capacity_factor: number }[];
  demand_shock?: { start_day: number; end_day: number; factor: number } | null;
  s2_capacity_factor?: number; noise?: Record<string, unknown> | null;
  notice_day?: number | null;
}

export interface DQIssue {
  rule: string; severity: "BLOCKING" | "WARNING"; file: string; node_id?: string | null;
  row?: number | null; message: string; handling: string;
}

export interface PlantShortage {
  plant: string; cover_days: number; stockout_day: number | null; shortfall_units: number; short_days: number[];
}

export interface Shortage {
  disrupted_supplier: string | null; start_day: number | null; end_day: number | null; lost_supply_units: number;
  total_shortfall_units: number; plants: PlantShortage[]; need_end_day: number | null;
  replacement_need_units: number; replacement_by_plant: Record<string, number>; catch_up_capacity_units: number;
  assumptions: string[];
}

export interface Proposal {
  proposal_id: string; agent: string; action: string; sku: string; from_node: string | null; to_node: string | null;
  lane_id: string | null; qty: number; start_day: number; end_day: number; est_cost: number;
  est_units_protected: number; confidence: number; rationale: string; assumptions: string[]; dq_flags: string[];
}

export interface AgentResult {
  agent: string; proposals: Proposal[]; tool_results: Record<string, unknown>; used_llm: boolean; timed_out: boolean;
  corrections: string[]; rejected_outputs: string[]; runtime_s: number;
}

export interface Conflict {
  conflict_id: string; rule: string; title: string; proposal_ids: string[]; detail: string; resolution: string;
}

export interface Action {
  what: string; team: string; start_day: number; end_day: number; qty: number; cost: number;
  lane_id: string | null; kind: string; mode?: string; proposal_id?: string;
}

export interface Violation { constraint_id: string; node?: string | null; day?: number | null; amount: number; detail: string }

export interface PlanOption {
  option: "A" | "B" | "C"; label: string; kpis: KPIs; extra_cost_inr: number; units_protected: number;
  confidence: number; rationale: string; rationale_source: "llm" | "template";
  top_actions: { text: string; qty: number; cost: number; kind: string; proposal_ids: string[] }[];
  actions: Action[]; accepted_proposals: string[];
  rejected_proposals: { proposal_id: string; reason: string }[]; violations: Violation[];
  solver: { solver: string; status: string; objective: number; runtime_s: number; gap: number; note: string;
    service_slack: Record<string, number> };
  dq_flags: string[]; needs_head_approval: boolean;
  plan: { plan_id: string; lines: { day: number; kind: string; sku: string; from_node: string | null;
    to_node: string | null; lane_id: string | null; qty: number }[] };
}

export interface Series {
  day: number[]; backlog: number[]; served: number[]; demand: number[]; dc_inventory: number[];
  by_dc: Record<string, number[]>; backlog_by_dc: Record<string, number[]>; comp: Record<string, number[]>;
}

export interface MethodView { label: string; kpis: KPIs; series: Series }

export interface NetNode { id: string; type: "SUPPLIER" | "PLANT" | "DC"; name: string; city: string; lat: number; lon: number }
export interface Lane {
  lane_id: string; from_id: string; to_id: string; sku: string; mode: string; lead_time: number;
  cost_per_unit: number; daily_capacity: number;
}
export interface NetworkView {
  nodes: NetNode[]; lanes: Lane[];
  suppliers: { id: string; unit_cost: number; moq: number; reliability: number; is_alternate: boolean;
    activation_days: number; activation_cost: number; base_capacity: number; capacity_by_day: number[] }[];
  inventory: { node: string; sku: string; on_hand: number; safety_stock: number; max_storage: number; last_updated: number }[];
  plant_capacity: Record<string, number>; plant_usage: Record<string, number>;
  demand_plan_by_dc: Record<string, number[]>;
}

export type RunStatus = "RUNNING" | "AWAITING_APPROVAL" | "AWAITING_HEAD" | "APPROVED" | "REJECTED" | "BLOCKED" | "FAILED";

export interface Decision {
  option: string; decision: string; by: string; role: string; reason?: string | null; note?: string | null; at: string;
  status: string; head_by?: string; head_at?: string; head_reason?: string | null;
}

export interface RunView {
  run_id: string; status: RunStatus; stage?: string; progress?: number; error?: { message: string; issues?: DQIssue[] };
  seed: number; scenario: Scenario; config_hash: string; data_hash: string;
  llm: { mode: string; model: string | null; calls: number; cache_hits: number; errors: string[]; tokens: Record<string, number> };
  stages: Record<string, number>; runtime_s: number; dq_issues: DQIssue[]; shortage: Shortage;
  agents: AgentResult[]; proposals: Proposal[]; conflicts: Conflict[]; options: PlanOption[];
  option_rule: string; option_rule_text: string; limits: Limits;
  methods: Record<string, MethodView>; days: { day: number; label: string }[]; network: NetworkView;
  decision: Decision | null; revision: number; planner: string; created: string; recommended: "A" | "B" | "C";
  request?: Record<string, unknown>;
}

export interface Limits {
  expedite_budget_inr?: number | null; excluded_suppliers?: string[]; excluded_lanes?: string[];
  service_targets?: Record<string, number>;
}

export interface NetworkResponse {
  seed: number; scenario: Scenario; data_hash: string; config_hash: string; network: NetworkView;
  days: { day: number; label: string }[]; dq_issues: DQIssue[]; shortage: Shortage;
}

export interface Meta {
  company: string; calendar_start: string; horizon_days: number; default_seed: number; config_hash: string;
  roles: Record<string, number>; can_decide: string[]; can_head_approve: string[]; can_run: string[];
  spend_limit_inr: number; service_targets: Record<string, number>; llm_available: boolean; llm_model: string;
  effort_model: Record<string, Record<string, number>>; costs: Record<string, number>;
  solver: Record<string, unknown>;
  auth?: { enabled: boolean; url: string; publishable_key: string };
  sync?: { enabled: boolean; tables_ready: boolean };
}

export interface AuditEvent {
  ts: string; planner: string; role: string; event: string; run_id?: string | null; scenario?: string | null;
  seed?: number | null; option_id?: string | null; decision?: string | null; reason?: string | null;
  kpis: Record<string, unknown>; config_hash?: string | null; data_hash?: string | null; detail: Record<string, unknown>;
  prev_hash: string;
}

export interface Task {
  task_id: string; run_id: string; option: string; team: string; what: string; start_day: number; end_day: number;
  qty: number; cost: number; status: "OPEN" | "IN_PROGRESS" | "DONE" | "BLOCKED"; created: string; created_by: string;
  updated?: string; updated_by?: string; note?: string | null;
}

export interface RunSummary {
  run_id: string; status: RunStatus; stage: string; progress: number; created: string; planner: string; revision: number;
  scenario?: Scenario; decision?: Decision | null;
  options?: { option: string; label: string; extra_cost_inr: number; fill_rate: number; confidence: number;
    needs_head_approval: boolean }[];
}

export interface EvalSummary {
  available: boolean; hint?: string; generated?: string; seeds?: number[]; scenarios?: string[];
  runtime_s?: number; stability_perturbation?: number;
  summary?: Record<string, Record<string, Record<string, { mean: number | null; sd: number | null; n: number } | number | null>>>;
}

export interface StockCount {
  count_id: string; batch_id: string; node_id: string; sku: string; counted: number; blocked: number; on_hand: number;
  previous: number | null; counted_at: string; counted_by: string; counted_by_id?: string | null; role: string;
  source: "form" | "csv"; note: string | null; flags: string[]; age_days?: number;
}
export interface StockRow {
  node_id: string; node_name: string; node_type: "DC" | "PLANT"; sku: string; dataset_on_hand: number;
  safety_stock: number; max_storage: number; count: StockCount | null; on_hand: number; source: "count" | "dataset";
}
export interface StockPosition { rows: StockRow[]; stale_after_days: number; my_nodes: string[] | null }
export interface StockSaved { batch_id: string; saved: number; flagged: number; rows: StockCount[] }

export interface AdminUser {
  id: string; email: string; full_name: string; role: Role; active: boolean; created_at: string;
  last_sign_in_at?: string | null; invited?: boolean; confirmed?: boolean;
}

export interface SavedWhatIf {
  scenario_key: string; name: string; seed: number;
  params: { supplier: string; start_day: number; duration: number; capacity_factor: number;
    demand_shock_pct: number; s2_capacity_factor: number };
  expedite_budget_inr: number | null; fill_rate?: number | null; extra_cost_inr?: number | null;
  run_id?: string | null; created_by: string; role: string; created_at: string;
}
