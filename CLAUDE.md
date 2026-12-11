# OpenChAIn: project context for Claude Code

This file hands over everything decided in the planning chat. Read it fully before writing code.
Business context (problem, solution, pitch, costs, story, roles, workflow): `PROJECT_CONTEXT.md`.
Full requirements and design: `docs/SRS_SDD.md`.

## 1. What we are building
Hackathon POC, track "AI Agents for Resilient Supply Chain, Manufacturing".
A multi-agent system that plans recovery from a 7-day shutdown of a critical supplier in a
three-echelon supply chain (suppliers -> plants -> distribution centres).
Principle: **AI proposes, mathematics validates, humans decide.**

Compare 3 methods on identical scenarios, using one simulator:
1. Reorder-rule baseline ((s, S) policy, reactive)
2. Optimization-only baseline (MILP with full disruption knowledge, no agents)
3. OpenChAIn (4 specialist agents + coordinator + MILP + planner approval)

## 2. Hackathon deliverables (all required)
1. Reproducible dataset, disruption scenarios, constraints, cost assumptions
2. Specialized agents with defined inputs, outputs, permissions, shared schema
3. Coordinator with conflict resolution, constraint validation, planner approval
4. Reorder-rule baseline and mathematical optimization baseline
5. What-if interface: recommendation, service/cost trade-offs, confidence, rationale
6. Evaluation: fill rate, backorders, total landed cost, recovery time, inventory days,
   constraint violations, runtime, recommendation stability
7. Failure, data-quality and governance analysis

## 3. Hard rules
- The LLM NEVER computes numbers. Deterministic tools and the solver compute all quantities,
  costs and KPIs. A number-checker verifies every number in LLM text against tool output.
- Agents only PROPOSE. Coordinator builds plans. Only the human planner approves.
- Same seed + config => identical data, plans and KPIs.
- Must run without the LLM (template explanations) if the API key is missing.
- All tunable numbers live in `config.yaml` / `costs.csv`, not in code.
- Nothing is written to any external system (ERP etc.). Recommendations only.

## 4. Network (seed 42), demo story "VoltEdge Appliances" (ceiling fans, fictional)
- Products: FG-A (60% of demand), FG-B (40%); 1 component COMP-1 (motor coil) per FG.
- Suppliers:
  - S1 Pune (critical): COMP-1 Rs 400, 900/day, MOQ 0
  - S2 Coimbatore (alternate): Rs 500 (+25%), 200/day, MOQ 500, activation 2 days, Rs 15,000
  - S3 Ahmedabad (backup): Rs 460, 100/day, MOQ 200
- Plants: P1 Nashik 650 FG/day, COMP-1 stock 1,800 (~3 days); P2 Hosur 450 FG/day, stock 2,700 (~6 days)
- DCs: DC1 Mumbai 420 FG/day demand, stock 2,000; DC2 Delhi 380/day, stock 1,900;
  DC3 Kolkata 200/day, stock 1,800 (800 surplus)
- Total base demand 1,000 FG/day; festival uplift x1.20 on days 14-27; key accounts = 30% of demand.
- Horizon 42 days, daily buckets.

Lanes (lead time days, Rs/unit, capacity/day):
S1-P1 N 1/15/1000; S1-P2 N 2/25/1000; S2-P1 N 4/30/400; S2-P1 EXPRESS 2/54/400; S2-P1 AIR 1/150/400;
S2-P2 N 1/12/400; S3-P1 N 2/20/300; S3-P2 N 3/28/300;
P1-DC1 N 1/18/1200; P1-DC2 N 3/40/800; P1-DC3 N 3/42/600;
P2-DC1 N 2/32/800; P2-DC2 N 3/45/800; P2-DC3 N 3/40/600;
DC3-DC1 N 3/45/600; DC3-DC2 N 2/35/600; DC1-DC2 N 2/38/600.
Every plant-to-DC NORMAL lane also has EXPRESS at 1.8x cost, lead time -1 (min 1).

Costs: holding FG Rs 2/unit/day; holding COMP Rs 0.8; backorder penalty KEY Rs 150/unit/day,
STANDARD Rs 60; lost sale Rs 900/unit at horizon end; production Rs 250/FG.
Service targets: KEY 98%, STANDARD 92%.

## 5. Scenarios
- SC-0 normal
- SC-1 S1 capacity 0 on days 10-16 (main demo; expect P1 stockout ~day 13, P2 ~day 16, shortfall ~4,900)
- SC-2 SC-1 + demand x1.20 days 10-23
- SC-3 SC-1 + S2 capacity x0.5
- SC-4 SC-1 + bad data (P2 inventory 3 days stale, 5% demand rows missing, 1 outlier at 6x)

## 6. Agents (5)
| Agent | Reads | Proposes |
|---|---|---|
| Demand Intelligence | demand, service | PRIORITIZE_DEMAND, DEFER_DEMAND |
| Supplier Risk | suppliers, capacity, disruptions | ALT_SOURCE, SPLIT_ORDER, EXPEDITE_SUPPLIER |
| Inventory | inventory + demand forecast | REALLOCATE_STOCK, RELEASE_SAFETY_STOCK, RESCHEDULE_PRODUCTION |
| Logistics | lanes, transport costs | EXPEDITE_SHIPMENT, REROUTE, TRANSFER |
| Coordinator | all proposals, data, solver | Plan options A (lowest cost), B (highest service), C (balanced) |

Order: Demand first; then Supplier Risk, Inventory, Logistics in parallel; then Coordinator.
Shared Proposal schema (Pydantic): proposal_id, agent, action, sku, from_node, to_node, lane_id,
qty, start_day, end_day, est_cost (incremental Rs), est_units_protected, confidence (0-1),
rationale (<=400 chars), assumptions, dq_flags.
Confidence: -0.15 per data-quality warning used, -0.10 if alternate supplier reliability < 0.9, cap 0.95.

## 7. Coordinator + MILP
Conflict rules: CF-1 capacity over-claim, CF-2 duplicate, CF-3 contradiction, CF-4 missing dependency,
CF-5 out of window. Proposals become candidate actions; MILP selects and sizes them.
MILP (PuLP + HiGHS, 30 s limit, 1% gap): variables component flows x, production m, FG flows y,
served u, inventories, backlog B, binary activation z per alternate supplier, service slack e.
Constraints: supplier capacity (0 during shutdown, x z for alternates), MOQ, component balance,
plant capacity, FG balance at plants/DCs with lead times, backlog dynamics, lane and storage capacity,
service target with slack (big-M penalty), and candidate-action gating (OpenChAIn only; removed for
optimization-only baseline).
Options: A = min cost; B = min backlog then min cost; C = min backlog s.t. cost <= cost_A + 0.6*(cost_B - cost_A).
Batch evaluation uses option C.

## 8. Simulator (daily, identical for all methods)
receive arrivals -> supplier dispatch (capped) -> produce (min of plan, capacity, components)
-> ship (capped) -> serve demand (backlog first, KEY before STANDARD) -> update backlog
-> check storage -> accrue costs -> log. Remaining backlog at day 41 charged as lost sales.
Reorder baseline: plants (s=3 days, S=6 days) from S1; switch to S2 if S1 order is 2 days late;
never uses S3, express or transfers. DCs (s=3, S=7) from nearest plant.

## 9. KPIs
fill rate; backorders (unit-days); total landed cost; recovery time (days until backlog 0 for 3 days);
inventory days; constraint violations; runtime (s); recommendation stability (across seeds, demand +/-5%).
Evaluation: 3 methods x 5 scenarios x 20 seeds -> results.csv.

## 10. UI (Streamlit, app.py)
Sidebar: scenario, seed, custom disruption (supplier, start day, duration, demand shock, S2 capacity),
expedite budget cap, LLM on/off, planner name, Run.
Tabs: Overview (alert, network map, shortage chart, data warnings) | Agents (proposal cards, conflicts)
| Plan Options (A/B/C, cost vs fill-rate chart, Approve / Modify / Reject) | Compare (KPI table,
inventory over time, cost breakdown) | Audit (append-only log, CSV download).

## 11. Roles (for slides and audit log)
SAP admin, Super admin (level 0); Supply chain head, Auditor (1); Planner (2, main user);
Execution team: procurement, logistics, warehouse, plant (3); Coordinator agent (3);
4 specialist agents (4); Viewer (5). One planner runs the system; ~3 people per disruption.
Estimated effort: manual ~128 planner hours (~Rs 97,000) vs OpenChAIn ~9 hours (~Rs 7,500) per disruption
(assumption-based model, label as estimate).

## 12. Repository layout
```
openchain/
  config.yaml  requirements.txt  app.py  run_scenario.py  evaluate.py
  data/  runs/  logs/audit_log.jsonl
  src/schemas.py
  src/data/{generate_data,loader,quality}.py
  src/tools/{demand,supply,inventory,logistics}_tools.py
  src/agents/{base,demand_agent,supplier_risk_agent,inventory_agent,logistics_agent,llm_client}.py
  src/coordinator/{coordinator,conflicts,milp,validator,explainer}.py
  src/baselines/{reorder,opt_only}.py
  src/sim/{simulator,kpis}.py
  src/governance/audit.py
  tests/
```
requirements: pandas numpy pydantic>=2 pulp highspy pyyaml streamlit plotly requests pytest
LLM key from env var LLM_API_KEY (never hard-coded or logged).

## 13. Build order (about 30 hours, team of 4)
1. schemas, config, generator, loader, data-quality check  (tests: same seed -> same hash)
2. simulator, KPIs, reorder baseline, MILP, optimization-only baseline
3. tools, 4 agents, LLM client with cache + template fallback, conflicts, gating, validator, explainer
4. Streamlit UI, approval flow, audit log
5. evaluate.py, results, charts, failure/governance write-up
6. slides and demo rehearsal

## 14. First task for Claude Code
Start with step 1: create the repo skeleton, `src/schemas.py`, `config.yaml` with the values above,
and `src/data/generate_data.py`, then a pytest that checks reproducibility. Then move to step 2.
