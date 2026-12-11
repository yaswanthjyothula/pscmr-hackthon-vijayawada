"""Shared Pydantic models. Modules talk to each other only through these (SDD B7)."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

AgentName = Literal["demand", "supplier_risk", "inventory", "logistics"]
ActionType = Literal[
    "PRIORITIZE_DEMAND", "DEFER_DEMAND", "ALT_SOURCE", "SPLIT_ORDER", "EXPEDITE_SUPPLIER",
    "REALLOCATE_STOCK", "RELEASE_SAFETY_STOCK", "RESCHEDULE_PRODUCTION",
    "EXPEDITE_SHIPMENT", "REROUTE", "TRANSFER",
]
ALLOWED_ACTIONS: dict[str, list[str]] = {
    "demand": ["PRIORITIZE_DEMAND", "DEFER_DEMAND"],
    "supplier_risk": ["ALT_SOURCE", "SPLIT_ORDER", "EXPEDITE_SUPPLIER"],
    "inventory": ["REALLOCATE_STOCK", "RELEASE_SAFETY_STOCK", "RESCHEDULE_PRODUCTION"],
    "logistics": ["EXPEDITE_SHIPMENT", "REROUTE", "TRANSFER"],
}
Severity = Literal["BLOCKING", "WARNING"]
Method = Literal["reorder", "opt_only", "openchain"]
OptionId = Literal["A", "B", "C", "-"]


class Disruption(BaseModel):
    supplier_id: str
    start_day: int = Field(ge=0)
    end_day: int = Field(ge=0)
    capacity_factor: float = Field(ge=0.0, le=1.0)

    @model_validator(mode="after")
    def _order(self) -> "Disruption":
        if self.end_day < self.start_day:
            raise ValueError("end_day must be >= start_day")
        return self


class DemandShock(BaseModel):
    start_day: int
    end_day: int
    factor: float = Field(gt=0.0)


class Noise(BaseModel):
    stale_node: Optional[str] = None
    missing_share: float = 0.0
    outliers: int = 0


class Scenario(BaseModel):
    id: str
    name: str
    description: str = ""
    disruptions: list[Disruption] = []
    demand_shock: Optional[DemandShock] = None
    s2_capacity_factor: float = Field(default=1.0, ge=0.0, le=1.5)
    noise: Optional[Noise] = None
    notice_day: Optional[int] = None

    @property
    def start_day(self) -> Optional[int]:
        return min((d.start_day for d in self.disruptions), default=None)

    @property
    def end_day(self) -> Optional[int]:
        return max((d.end_day for d in self.disruptions), default=None)

    @property
    def known_day(self) -> int:
        if self.notice_day is not None:
            return self.notice_day
        return self.start_day if self.start_day is not None else 0


class DQIssue(BaseModel):
    rule: str
    severity: Severity
    file: str
    row: Optional[int] = None
    node_id: Optional[str] = None
    message: str
    handling: str = ""


class PlantShortage(BaseModel):
    plant: str
    cover_days: float
    stockout_day: Optional[int]
    shortfall_units: int
    short_days: list[int] = []


class ShortageSummary(BaseModel):
    disrupted_supplier: Optional[str]
    start_day: Optional[int]
    end_day: Optional[int]
    lost_supply_units: int
    total_shortfall_units: int
    plants: list[PlantShortage]
    need_end_day: Optional[int] = None
    replacement_need_units: int = 0               # coils that must come from other suppliers
    replacement_by_plant: dict[str, int] = {}
    catch_up_capacity_units: int = 0
    assumptions: list[str] = []


class Proposal(BaseModel):
    proposal_id: str
    agent: AgentName
    action: ActionType
    sku: str
    from_node: Optional[str] = None
    to_node: Optional[str] = None
    lane_id: Optional[str] = None
    qty: int = Field(ge=0)
    start_day: int = Field(ge=0, le=41)
    end_day: int = Field(ge=0, le=41)
    est_cost: float
    est_units_protected: int = Field(ge=0)
    confidence: float = Field(ge=0.0, le=1.0)
    rationale: str = Field(max_length=400)
    assumptions: list[str] = []
    dq_flags: list[str] = []

    @model_validator(mode="after")
    def _window(self) -> "Proposal":
        if self.end_day < self.start_day:
            raise ValueError("end_day must be >= start_day")
        return self


class AgentContext(BaseModel):
    run_id: str
    scenario: Scenario
    data_slice: dict
    shortage_summary: ShortageSummary
    dq_warnings: list[DQIssue]
    peer_outputs: dict = {}


class AgentResult(BaseModel):
    agent: AgentName
    proposals: list[Proposal]
    tool_results: dict
    used_llm: bool = False
    timed_out: bool = False
    corrections: list[str] = []
    rejected_outputs: list[str] = []
    runtime_s: float = 0.0


class Conflict(BaseModel):
    conflict_id: str
    rule: Literal["CF-1", "CF-2", "CF-3", "CF-4", "CF-5"]
    title: str
    proposal_ids: list[str]
    detail: str
    resolution: str


class Candidate(BaseModel):
    """A response resource the solver may use, unlocked by one or more proposals."""
    candidate_id: str
    kind: Literal["SUPPLY", "LANE", "POLICY"]
    supplier: Optional[str] = None
    from_node: Optional[str] = None
    to_node: Optional[str] = None
    lane_ids: list[str] = []
    qty_bound: int = 0
    start_day: int = 0
    end_day: int = 41
    proposal_ids: list[str] = []
    confidence: float = 0.0


class Limits(BaseModel):
    expedite_budget_inr: Optional[float] = Field(default=None, ge=0)
    excluded_suppliers: list[str] = []
    excluded_lanes: list[str] = []
    service_targets: dict[str, float] = {}


class PlanLine(BaseModel):
    day: int
    kind: Literal["PURCHASE", "PRODUCE", "SHIP", "PRIORITY"]
    sku: str
    from_node: Optional[str] = None
    to_node: Optional[str] = None
    lane_id: Optional[str] = None
    qty: int = Field(ge=0)
    source_proposal_ids: list[str] = []


class Plan(BaseModel):
    plan_id: str
    method: Method
    option: OptionId = "-"
    lines: list[PlanLine] = []
    est_kpis: dict = {}
    confidence: Optional[float] = None
    rationale: Optional[str] = None


class SolverInfo(BaseModel):
    solver: str
    status: str
    objective: Optional[float] = None
    runtime_s: float = 0.0
    gap: Optional[float] = None
    service_slack: dict[str, float] = {}
    note: str = ""


class Violation(BaseModel):
    constraint_id: str
    node: Optional[str] = None
    day: Optional[int] = None
    amount: float
    detail: str


class KPIs(BaseModel):
    fill_rate: float
    fill_rate_key: float
    fill_rate_standard: float
    backorders: float
    total_landed_cost: float
    recovery_time: Optional[int]
    inventory_days: float
    constraint_violations: int
    runtime_s: float = 0.0
    lost_sales_units: int = 0
    cost_breakdown: dict[str, float] = {}


class RejectedProposal(BaseModel):
    proposal_id: str
    reason: str


class PlanOption(BaseModel):
    option: Literal["A", "B", "C"]
    label: str
    plan: Plan
    kpis: KPIs
    extra_cost_inr: float
    units_protected: int
    confidence: float
    rationale: str
    rationale_source: Literal["llm", "template"]
    top_actions: list[dict]
    actions: list[dict] = []          # executable task list: what, team, days, qty, cost
    accepted_proposals: list[str]
    rejected_proposals: list[RejectedProposal]
    violations: list[Violation]
    solver: SolverInfo
    dq_flags: list[str] = []
    needs_head_approval: bool = False
    status: Literal["DRAFT", "APPROVED", "REJECTED", "REVOKED"] = "DRAFT"


class AuditEvent(BaseModel):
    ts: str
    planner: str
    role: str = "Supply chain planner"
    event: str
    run_id: Optional[str] = None
    scenario: Optional[str] = None
    seed: Optional[int] = None
    option_id: Optional[str] = None
    decision: Optional[str] = None
    reason: Optional[str] = None
    kpis: dict = {}
    config_hash: Optional[str] = None
    data_hash: Optional[str] = None
    detail: dict = {}

    @field_validator("planner")
    @classmethod
    def _planner(cls, v: str) -> str:
        v = (v or "").strip()
        return v or "Planner"
