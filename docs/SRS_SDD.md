# OpenChAIn: Software Requirements Specification and Software Design Document

Dec 11, 2026 · @Yaswanth jyothula

OpenChAIn is a multi-agent proof of concept (POC) that plans the recovery from a seven-day shutdown of a critical supplier in a three-echelon supply chain. Its operating principle is: AI proposes, mathematics validates, humans decide. Part A states what the system must do (SRS). Part B states how it will be built (SDD). The appendix traces every hackathon deliverable to its requirements and design sections.

## Document control

| Field | Value |
| --- | --- |
| Product | OpenChAIn: multi-agent AI for supply-chain resilience |
| Document type | SRS (Part A) and SDD (Part B), combined |
| Version | 1.0 (hackathon build baseline) |
| Status | Draft for team review |
| Challenge track | AI Agents for Resilient Supply Chain, Manufacturing |
| Audience | Hackathon team (developers, data, UI), judges, mentors |
| Requirement IDs | FR-xx functional, DR-xx data, IR-xx interface, NFR-xx non-functional, AC-xx acceptance |
| Priority scale | M = Must (needed for the demo), S = Should (strengthens the score), C = Could (only if time remains) |

**Conventions.** Currency is Indian rupees (₹). Time is in days for planning and seconds for runtime. Quantities are units of a finished good (FG) or a component (COMP). All money figures in the dataset are synthetic assumptions, not real company data.

# Part A: Software Requirements Specification (SRS)

## 1. Introduction

### 1.1 Purpose

This SRS defines the complete functional, data, interface and quality requirements of OpenChAIn. It is the single reference the team builds and tests against, and the reference judges can check deliverables against.

### 1.2 Problem statement

Supply-chain planning spans demand sensing, inventory, supplier risk and logistics, which sit in disconnected systems. A disruption at one critical supplier is usually detected late. The response is manual and siloed, which causes stockouts, excess inventory, costly expediting and missed customer commitments. By our estimate, a manual response consumes about 128 planner hours (about ₹97,000 of staff time) per disruption and takes 2 to 3 days to produce a first plan.

### 1.3 Scope

In scope:

- A reproducible, synthetic three-echelon network: 3 suppliers, 2 plants, 3 distribution centres (DCs), 2 finished goods, 1 critical component.
- One primary disruption: a 7-day shutdown of critical supplier S1, plus 4 variants for robustness testing.
- Four specialist agents (Demand Intelligence, Supplier Risk, Inventory, Logistics) and one Coordinator Agent.
- A mixed-integer linear programming (MILP) optimization engine.
- Two baselines: a reorder-rule policy and optimization-only planning.
- A daily discrete-time simulator that scores every plan with identical KPIs.
- A what-if web interface with planner approval and an audit log.
- An evaluation report covering 8 KPIs, plus failure, data-quality and governance analysis.

Out of scope:

- Live integration with a real ERP (SAP, Oracle) or real supplier portals.
- Automatic execution of purchase orders or shipments. The system only recommends.
- Stochastic optimization, multi-disruption cascades and pricing decisions.
- User accounts with production-grade authentication.

### 1.4 Definitions and acronyms

| Term | Meaning |
| --- | --- |
| Echelon | A tier of the network: suppliers, plants, DCs |
| DC | Distribution centre (warehouse serving customer demand) |
| FG | Finished good (ceiling fan models FG-A and FG-B) |
| COMP | Component (motor coil COMP-1, used by both FGs) |
| BOM | Bill of materials: 1 COMP-1 per FG unit |
| MOQ | Minimum order quantity |
| Lead time | Days between dispatch and arrival on a lane |
| Lane | A transport link between two nodes, with a mode (normal or express) |
| Fill rate | Share of demand delivered on the day it is due |
| Backorder | Demand not met on its due day, carried forward |
| Total landed cost | Purchase + transport + expedite + holding + backorder penalty |
| Recovery time | Days from disruption start until backlog returns to zero |
| Inventory days | Average on-hand inventory divided by average daily demand |
| (s, S) policy | Reorder rule: when stock falls to s or below, order up to S |
| MILP | Mixed-integer linear program |
| LLM | Large language model, used for reasoning and explanation |
| Proposal | A structured action suggested by an agent, in the shared schema |
| Plan option | A full set of actions chosen by the coordinator and solver |
| Planner | The human user who approves, modifies or rejects plans |
| POC | Proof of concept |

### 1.5 References

- Hackathon problem statement: “AI Agents for Resilient Supply Chain, Manufacturing” (deliverables 1 to 7).
- OpenChAIn abstract and pitch material prepared by the team.
- Library documentation: PuLP or Google OR-Tools, HiGHS solver, Pydantic, Streamlit, Plotly.

### 1.6 Document overview

Sections 2 to 7 form the SRS. Sections B1 to B9 form the SDD. The appendix maps each deliverable to requirement IDs and design sections.

## 2. Overall description

### 2.1 Product perspective

OpenChAIn is a standalone decision-support POC that sits beside existing planning systems. In the POC it reads CSV and JSON files that stand in for ERP, supplier, warehouse and transport data. Its shared schema is designed so that real ERP extracts can replace the files later without changing the agents.

### 2.2 Product functions (summary)

1. Generate a reproducible network dataset and disruption scenarios from a seed.
2. Validate data quality before any planning run.
3. Detect the disruption and quantify the shortage and stockout dates.
4. Let 4 specialist agents produce proposals in a shared schema.
5. Let the coordinator detect conflicts and reconcile proposals through the MILP.
6. Validate every action against explicit business constraints.
7. Present 3 plan options (lowest cost, highest service, balanced) with trade-offs, confidence and rationale.
8. Record the planner’s approve, modify or reject decision in an audit log.
9. Run reorder-rule and optimization-only baselines on the same scenarios.
10. Simulate all plans day by day and compute 8 KPIs.
11. Offer a what-if interface for changing scenario parameters and comparing methods.

### 2.3 User classes

| User | Goal | Permissions | Frequency |
| --- | --- | --- | --- |
| Supply-chain planner (primary) | Get an approved recovery plan fast | Run scenarios, view proposals, approve, modify, reject | Every disruption, daily during it |
| Supply-chain manager | Oversee cost and service trade-offs | View plans, KPIs, audit log | Weekly, or on escalation |
| Analyst or evaluator (judge) | Compare methods and verify claims | Run evaluation, view reports | During the demo |
| System administrator (team) | Configure data, costs, LLM key | Edit config files, regenerate data | Setup only |

### 2.4 Operating environment

- Python 3.11 or later on Windows, macOS or Linux, with 8 GB RAM.
- Open-source HiGHS or CBC solver bundled through PuLP or OR-Tools.
- An LLM API reachable over HTTPS. The system must still run in a “no-LLM” mode with template explanations if the API fails.
- A modern browser (Chrome, Edge, Firefox) for the Streamlit interface on localhost:8501.

### 2.5 Design and implementation constraints

- **C1.** The LLM must never compute quantities, costs or KPIs. Tools and the solver compute all numbers.
- **C2.** Agents may only propose. Only the coordinator assembles plans. Only the planner approves.
- **C3.** All three methods must run on identical data, scenarios and simulator.
- **C4.** Results must be reproducible from a seed and a config file.
- **C5.** The full build must fit a 24 to 36 hour hackathon with a team of about 4.
- **C6.** Only free or open-source libraries, plus one LLM API.

### 2.6 Assumptions and dependencies

| ID | Assumption | Effect if wrong |
| --- | --- | --- |
| AS-1 | Lead times are deterministic within a scenario | Variance is tested through seeds and the noisy-data variant |
| AS-2 | One COMP-1 per FG unit; no other component constrains output | Extra BOM levels would need a richer model |
| AS-3 | Alternate supplier S2 is qualified and can start in 2 days | Agent confidence drops if S2 needs qualification |
| AS-4 | Daily planning buckets are fine-grained enough | Hourly scheduling is out of scope |
| AS-5 | Cost parameters in costs.csv are realistic orders of magnitude | Absolute rupee results shift, relative ranking holds |
| AS-6 | The LLM API is available during the demo | Fallback template explanations are used |

## 3. Functional requirements

The system has 52 functional requirements in 11 groups. Priority M items are the minimum for a complete demo.

### 3.1 Dataset and scenarios (Deliverable 1)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-01 | Generate the full network dataset from one integer seed and one config file (config.yaml). | M |
| FR-02 | Produce 8 files: nodes.csv, demand.csv, inventory.csv, capacity.csv, lanes.csv, suppliers.csv, costs.csv, service.csv. | M |
| FR-03 | Running the generator twice with the same seed must produce byte-identical files. | M |
| FR-04 | Generate daily demand for a 42-day horizon per DC and FG: base × weekly pattern × festival uplift + Gaussian noise, never negative. | M |
| FR-05 | Store scenarios in scenarios.json, each with id, name, description, disruption list and parameter overrides. | M |
| FR-06 | Provide 5 scenarios: SC-0 no disruption, SC-1 S1 shut days 10 to 16, SC-2 SC-1 + 20% demand spike, SC-3 SC-1 + S2 capacity halved, SC-4 SC-1 + noisy or missing data. | M |
| FR-07 | Allow a custom scenario from the UI: disrupted supplier, start day, duration (1 to 14), demand shock (−30% to +50%), S2 capacity factor (0 to 1.5). | S |
| FR-08 | Document every cost and constraint assumption in assumptions.md, generated with the data. | M |

### 3.2 Data quality (supports Deliverable 7)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-09 | Validate all input files against the schemas in Section 4 before every run. | M |
| FR-10 | Detect: missing required fields, negative quantities, unknown node IDs, lanes with zero lead time, demand outliers above 4 standard deviations, stale inventory (last\_updated older than 2 days). | M |
| FR-11 | Classify each issue as BLOCKING (run stops with a message) or WARNING (run continues, confidence lowered). | M |
| FR-12 | Pass data-quality warnings to every agent and show them in the UI. | M |

### 3.3 Disruption detection

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-13 | Read supplier status events (supplier, start day, end day, capacity factor) from the scenario. | M |
| FR-14 | Compute for each plant: daily component shortage, projected stockout day and total shortfall over the disruption window. | M |
| FR-15 | Raise a disruption alert in the UI within 5 seconds of loading the scenario. | M |

### 3.4 Specialist agents (Deliverable 2)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-16 | Each agent has a defined input contract, tool list, output contract and permission set (Section B2). | M |
| FR-17 | Every agent output must validate against the shared Proposal schema; invalid outputs are rejected and logged. | M |
| FR-18 | **Demand Intelligence Agent:** forecast demand for the horizon with a low/high band, list demand at risk, rank customers by priority class. | M |
| FR-19 | **Supplier Risk Agent:** quantify shortage, propose alternate sourcing (S2, S3), order splits and supplier expediting, respecting MOQ and capacity in its proposal. | M |
| FR-20 | **Inventory Agent:** project on-hand stock per node and day, find stockout dates, propose DC-to-DC reallocation and safety-stock release. | M |
| FR-21 | **Logistics Agent:** propose express modes, rerouting and inter-DC transfers, with cost and lead time from lanes.csv. | M |
| FR-22 | Each proposal carries est\_cost, est\_units\_protected, confidence (0 to 1), rationale and assumptions. | M |
| FR-23 | Agents cannot write to plans, the audit log or data files. | M |
| FR-24 | Each agent must finish within 20 seconds or return an empty proposal list with a timeout flag. | S |

### 3.5 Coordinator (Deliverable 3)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-25 | Collect all proposals into one proposal pool with unique IDs. | M |
| FR-26 | Detect conflicts: shared-capacity over-claims (supplier, lane, plant, storage), contradictory actions on the same stock, duplicate actions. | M |
| FR-27 | Reconcile by passing proposals as candidate actions to the MILP, which selects and sizes them. | M |
| FR-28 | Apply priority rules when the solver ties: key-account demand first, then lowest cost per protected unit. | S |
| FR-29 | Validate the final plan against every hard constraint and list any violation with its constraint ID. | M |
| FR-30 | Produce 3 plan options: A lowest cost, B highest service, C balanced (maximise fill rate subject to cost ≤ cost\_A + 60% of the gap to cost\_B). | M |
| FR-31 | For each option, show total cost, fill rate, backorders, recovery day, confidence and a plain-language rationale. | M |
| FR-32 | Record accepted and rejected proposals with the reason for rejection. | M |

### 3.6 Optimization engine and baselines (Deliverable 4)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-33 | Implement the MILP in Section B3 over the full 42-day horizon. | M |
| FR-34 | Use penalised slack on service and demand so the model is always feasible, and report the slack used. | M |
| FR-35 | Solve the base scenario in under 30 seconds with a 1% optimality gap. | M |
| FR-36 | Reorder-rule baseline: (s, S) policy per node from the usual supplier, unaware of disruptions in advance. | M |
| FR-37 | Optimization-only baseline: the same MILP with full disruption knowledge, no agents, no explanation. | M |

### 3.7 Simulator

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-38 | Execute any plan day by day with the same event order (Section B5). | M |
| FR-39 | Enforce capacities and lead times during simulation regardless of what the plan says, counting each violation. | M |
| FR-40 | Output a daily state log (inventory, shipments, backorders) and a KPI record per run. | M |

### 3.8 Planner approval and audit (Deliverable 3)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-41 | No plan is marked final without an explicit planner action: Approve, Modify or Reject. | M |
| FR-42 | Modify lets the planner cap the expedite budget, exclude a supplier or lane, or change the service target, then re-run the coordinator. | S |
| FR-43 | Reject requires a reason from a list (too costly, too risky, data doubt, other) plus free text. | M |
| FR-44 | Write every run, plan option, decision and reason to an append-only audit log (JSON Lines) with timestamp and user name. | M |

### 3.9 What-if interface (Deliverable 5)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-45 | Let the user pick a scenario or build a custom one (FR-07). | M |
| FR-46 | Show the network map with the disrupted node highlighted. | M |
| FR-47 | Show each agent’s proposals as cards, and the conflicts found. | M |
| FR-48 | Show plan options with a cost vs fill-rate trade-off chart, confidence and rationale. | M |
| FR-49 | Show a comparison table of the 3 methods on the 8 KPIs, and inventory-over-time charts. | M |

### 3.10 Evaluation (Deliverable 6)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-50 | Run all 3 methods on all 5 scenarios across 20 seeds with one command (evaluate.py). | M |
| FR-51 | Export results to results.csv and a summary report (mean, standard deviation per KPI and method). | M |

### 3.11 Explanations

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-52 | Generate explanations only from solver output and proposal fields. Every number in an explanation must match the plan data; a checker rejects mismatches and falls back to a template. | M |

## 4. Data requirements

All inputs are CSV (UTF-8, comma-separated, header row) except scenarios.json and config.yaml. Days are integers 0 to 41. Node IDs are uppercase strings.

### 4.1 Input entities

| ID | File | Key | Fields (type, unit) | Validation rules |
| --- | --- | --- | --- | --- |
| DR-01 | nodes.csv | node\_id | node\_id (str), type (SUPPLIER, PLANT, DC), name (str), city (str), lat, lon (float) | Unique IDs; type in the allowed list |
| DR-02 | demand.csv | day, dc\_id, sku | day (int), dc\_id (str), sku (FG-A, FG-B), customer\_class (KEY, STANDARD), qty (int, units) | qty ≥ 0; dc\_id exists with type DC |
| DR-03 | inventory.csv | node\_id, sku | node\_id, sku, on\_hand (int), safety\_stock (int), max\_storage (int), last\_updated (int day) | 0 ≤ on\_hand ≤ max\_storage; safety\_stock ≤ max\_storage |
| DR-04 | capacity.csv | node\_id, sku | node\_id, sku, daily\_capacity (int, units/day) | > 0 for active nodes |
| DR-05 | lanes.csv | lane\_id | lane\_id, from\_id, to\_id, sku, mode (NORMAL, EXPRESS), lead\_time (int days), cost\_per\_unit (₹), daily\_capacity (units) | lead\_time ≥ 1; EXPRESS cost > NORMAL cost on the same pair |
| DR-06 | suppliers.csv | supplier\_id | supplier\_id, sku, unit\_cost (₹), moq (units), reliability (0 to 1), is\_alternate (bool), activation\_days (int), activation\_cost (₹) | unit\_cost > 0; moq ≥ 0 |
| DR-07 | costs.csv | parameter | parameter, value, unit, description | All parameters in 4.3 present |
| DR-08 | service.csv | customer\_class | customer\_class, fill\_rate\_target (0 to 1), backorder\_penalty (₹ per unit per day) | Target between 0.5 and 1 |
| DR-09 | scenarios.json | id | id, name, description, seed, disruptions \[supplier\_id, start\_day, end\_day, capacity\_factor\], demand\_shock, s2\_capacity\_factor, noise | end\_day ≥ start\_day; capacity\_factor 0 to 1 |

### 4.2 Base network values (seed 42)

| Node | Type | Key values |
| --- | --- | --- |
| S1 Pune | Supplier, critical | COMP-1 at ₹400, 900 units/day, MOQ 0, lead time to P1 1 day, to P2 2 days |
| S2 Coimbatore | Supplier, alternate | COMP-1 at ₹500 (+25%), 200 units/day, MOQ 500, activation 2 days, activation cost ₹15,000 |
| S3 Ahmedabad | Supplier, backup | COMP-1 at ₹460, 100 units/day, MOQ 200 |
| P1 Nashik | Plant | 650 FG/day, starting COMP-1 stock 1,800 (about 3 days) |
| P2 Hosur | Plant | 450 FG/day, starting COMP-1 stock 2,700 (about 6 days) |
| DC1 Mumbai | DC | Base demand 420 FG/day, starting stock 2,000 |
| DC2 Delhi | DC | Base demand 380 FG/day, starting stock 1,900 |
| DC3 Kolkata | DC | Base demand 200 FG/day, starting stock 1,800 (800 above need) |

Total base demand is 1,000 FG per day, split 60% FG-A and 40% FG-B. A festival uplift of 20% applies on days 14 to 27. Key accounts are 30% of demand at each DC.

### 4.3 Cost assumptions (costs.csv)

| Parameter | Value | Unit |
| --- | --- | --- |
| holding\_cost\_fg | 2.0 | ₹ per FG unit per day |
| holding\_cost\_comp | 0.8 | ₹ per component per day |
| backorder\_penalty\_key | 150 | ₹ per unit per day |
| backorder\_penalty\_standard | 60 | ₹ per unit per day |
| lost\_sale\_cost | 900 | ₹ per unit unmet at horizon end |
| transport\_normal\_road | 18 to 45 | ₹ per unit by lane |
| transport\_express\_road | 1.8× normal | multiplier |
| transport\_air | 5× normal | multiplier, lead time 1 day |
| production\_cost | 250 | ₹ per FG unit (excluding component) |
| interdc\_transfer | 30 to 55 | ₹ per unit by lane |

### 4.4 Output entities

| ID | File | Contents |
| --- | --- | --- |
| DR-10 | proposals.json | All proposals per run in the shared schema |
| DR-11 | plan\_options.json | 3 options with actions, KPIs, confidence, rationale |
| DR-12 | sim\_log.csv | Day, node, sku, on\_hand, inbound, outbound, backorder, per method |
| DR-13 | results.csv | scenario, seed, method, 8 KPI columns, runtime |
| DR-14 | audit\_log.jsonl | One JSON object per event: timestamp, user, event\_type, run\_id, option\_id, decision, reason |
| DR-15 | dq\_report.json | Data-quality issues with severity, file, row, rule |

## 5. External interface requirements

### 5.1 User interface

| ID | Requirement |
| --- | --- |
| IR-01 | A single-page Streamlit app with a left sidebar for scenario controls and 5 main tabs: Overview, Agents, Plan Options, Compare, Audit. |
| IR-02 | Every number shown carries its unit (₹, units, days, %). |
| IR-03 | Colour meaning is consistent: red = disrupted or violated, amber = warning, green = within target. Colour is never the only signal; each state also has a text label. |
| IR-04 | Approve, Modify and Reject buttons sit directly under the plan option they act on. |
| IR-05 | Long-running steps show a progress indicator with the current stage name (validating data, running agents, solving, simulating). |
| IR-06 | The app must be usable at 1366 × 768 resolution without horizontal scrolling. |

### 5.2 Software interfaces

| ID | Interface | Direction | Details |
| --- | --- | --- | --- |
| IR-07 | LLM API | Outbound HTTPS | Chat-completion style call with JSON output; model name, temperature (0.2) and max tokens set in config.yaml; API key from an environment variable, never in code |
| IR-08 | MILP solver | In-process | PuLP with HiGHS (or CBC) via Python API; time limit and gap from config |
| IR-09 | File system | Read/write | data/ for inputs, runs/\<run\_id>/ for outputs, logs/audit\_log.jsonl append-only |
| IR-10 | Internal Python API | In-process | Function contracts between modules as listed in Section B7 |

### 5.3 Hardware and communication interfaces

- No special hardware. Runs on a single laptop.
- The only network call is to the LLM API. The system must work offline in template mode (NFR-09).

## 6. Non-functional requirements

| ID | Category | Requirement | Measure |
| --- | --- | --- | --- |
| NFR-01 | Performance | One full agent run (data check, 4 agents, coordinator, solver, simulation) completes quickly | ≤ 60 s on a laptop; ≤ 30 s target |
| NFR-02 | Performance | MILP alone solves the base scenario | ≤ 30 s at 1% gap |
| NFR-03 | Performance | Full evaluation (3 methods × 5 scenarios × 20 seeds = 300 runs) | ≤ 45 min, LLM calls cached |
| NFR-04 | Reproducibility | Same seed + config gives identical dataset, solver plan and KPIs | 100% identical across 3 reruns |
| NFR-05 | Reproducibility | LLM explanations may vary in wording but never in numbers | Number-checker pass rate 100% |
| NFR-06 | Correctness | Approved plans contain no hard-constraint violations | 0 violations in simulation |
| NFR-07 | Explainability | Every plan option has a rationale naming its top 3 actions, their cost and the units they protect | Present for 100% of options |
| NFR-08 | Explainability | Every rejected proposal has a stated reason | 100% |
| NFR-09 | Reliability | System completes a run if the LLM API is down, using template text | Tested by disabling the key |
| NFR-10 | Reliability | Solver failure or timeout returns the best feasible plan found, or the reorder plan with a warning | No crash |
| NFR-11 | Security | API keys read from environment variables; never logged or shown | Code review |
| NFR-12 | Security | LLM receives only the data its agent is allowed to see (Section B2 permissions) | Prompt builder unit test |
| NFR-13 | Governance | Audit log is append-only and records user, time, run, option, decision, reason | Every decision present |
| NFR-14 | Governance | No action executes automatically; all outputs are recommendations | No write to external systems |
| NFR-15 | Usability | A new user can run a scenario and approve a plan without help | ≤ 3 minutes in a hallway test |
| NFR-16 | Maintainability | Modules are independent and testable; each agent is one file | Unit tests per module |
| NFR-17 | Maintainability | All tunable numbers live in config.yaml or costs.csv, not in code | Code review |
| NFR-18 | Portability | Runs with pip install -r requirements.txt on Windows, macOS, Linux | Tested on 2 OSes |
| NFR-19 | Cost | LLM spend per agent run stays low | ≤ 10 LLM calls per run; tokens logged |

## 7. KPIs, evaluation and acceptance criteria

### 7.1 KPI definitions

| KPI | Formula | Unit | Better |
| --- | --- | --- | --- |
| Fill rate | Units delivered on their due day ÷ total demand | % | Higher |
| Backorders | Sum over days of units in backlog at end of day | unit-days | Lower |
| Total landed cost | Purchase + production + transport + expedite + activation + holding + backorder penalty + lost-sale cost | ₹ | Lower |
| Recovery time | First day ≥ disruption start on which backlog = 0 and stays 0 for 3 days, minus disruption start | days | Lower |
| Inventory days | Average daily on-hand FG and COMP (in FG equivalents) ÷ average daily demand | days | Close to target (5 to 8) |
| Constraint violations | Count of capacity, lead-time, MOQ or storage breaches caught by the simulator | count | 0 |
| Runtime | Wall-clock seconds from scenario load to plan options shown | s | Lower |
| Recommendation stability | Mean over seed pairs of 1 − (sum of absolute quantity differences per action ÷ sum of quantities), with demand perturbed ±5% | 0 to 1 | Higher |

### 7.2 Evaluation protocol

1. Generate data with seeds 1 to 20.
2. For each seed, run SC-0 to SC-4 with all 3 methods: reorder rule, optimization-only, OpenChAIn.
3. For OpenChAIn, auto-select option C (balanced) in batch mode, so planner choice does not bias results.
4. Simulate every plan with the same simulator and record the 8 KPIs.
5. Report mean and standard deviation per method and scenario, plus a paired comparison against the reorder rule.

### 7.3 Acceptance criteria

| ID | Criterion | Pass condition |
| --- | --- | --- |
| AC-01 | Reproducible data | Same seed gives identical files (FR-03) |
| AC-02 | Disruption detected | Alert with stockout days for P1 and P2 shown on load of SC-1 |
| AC-03 | All 4 agents produce valid proposals | Schema validation passes on SC-1 |
| AC-04 | Conflicts found and resolved | At least 1 conflict detected and resolved on SC-1, shown in UI |
| AC-05 | Feasible plans | 0 constraint violations for OpenChAIn on all scenarios |
| AC-06 | Better than reorder rule | OpenChAIn fill rate higher and backorders lower than reorder rule on SC-1 to SC-3 (mean over 20 seeds) |
| AC-07 | Close to optimization-only | OpenChAIn total landed cost within 5% of optimization-only on SC-1 |
| AC-08 | Robust to bad data | On SC-4, OpenChAIn flags issues, lowers confidence and still returns a feasible plan |
| AC-09 | Human approval enforced | No plan is marked final without a logged decision |
| AC-10 | Explanations grounded | 100% of numbers in explanations match plan data |
| AC-11 | Performance | NFR-01 and NFR-02 met |

AC-07 is a target, not a guarantee. If optimization-only wins on cost, the report states it and shows where OpenChAIn adds value: detection, explanation, stability and data handling.

# Part B: Software Design Document (SDD)

## B1. System architecture

OpenChAIn has 6 layers. Data flows one way, from files to agents to the coordinator and solver to the planner; only the planner’s decision writes back to the audit log.

&#91;embedded content: OpenChAIn architecture · 6 layers, 5 agents\]

Agents see data only through the tools. The coordinator’s options are scored by the simulator and sent to the planner, whose decision is logged; Modify sends new limits back to the coordinator.

### B1.1 Layers

| Layer | Components | Responsibility |
| --- | --- | --- |
| 1. Data | Generator, loaders, data-quality checker | Create, load and validate the network data and scenarios |
| 2. Tools | Forecast, projection, shortage, lane-cost and capacity calculators | Deterministic calculations; the only source of numbers |
| 3. Agents | Demand Intelligence, Supplier Risk, Inventory, Logistics | Read their data slice, call tools, return proposals |
| 4. Coordination | Coordinator, conflict detector, MILP engine, constraint validator, explainer | Reconcile proposals into 3 feasible, explained plan options |
| 5. Evaluation | Reorder baseline, optimization-only baseline, simulator, KPI calculator | Score every method identically |
| 6. Presentation and governance | Streamlit UI, approval workflow, audit logger | Show results, capture decisions, keep the record |

### B1.2 Sequence of one disruption run

1. The planner selects SC-1 in the sidebar and presses Run.
2. The loader reads data files and applies scenario overrides (S1 capacity = 0 on days 10 to 16).
3. The data-quality checker returns issues. BLOCKING stops the run; WARNINGS go into the shared context.
4. The detection tool computes shortages and stockout days, and the UI shows the alert.
5. The orchestrator builds a context object (scenario, data slices, warnings) and calls the 4 agents in parallel.
6. Each agent calls its tools, asks the LLM to choose and justify actions, and returns proposals. The schema validator accepts or rejects each one.
7. The coordinator pools proposals and runs the conflict detector.
8. The MILP engine solves 3 times (objectives A, B, C) using proposals as candidate actions.
9. The constraint validator checks each solution; the simulator runs each option and computes KPIs.
10. The explainer writes rationale from solver output, and the number-checker verifies it.
11. The UI shows the 3 options. The planner approves, modifies (go back to step 8 with new limits) or rejects.
12. The audit logger writes the run, options and decision to audit\_log.jsonl.

### B1.3 Technology stack

| Concern | Choice | Reason |
| --- | --- | --- |
| Language | Python 3.11 | Team skill, library support |
| Data | pandas, NumPy | Fast tabular work |
| Schemas | Pydantic v2 | Validates agent outputs and data rows |
| Optimization | PuLP + HiGHS (fallback CBC) | Free, fast MILP |
| Agents | Plain Python orchestration, concurrent.futures for parallel calls | Simple and debuggable; LangGraph optional |
| LLM | Any chat model with JSON output | Reasoning and explanation only |
| UI | Streamlit + Plotly | Fast to build, interactive charts |
| Config | YAML | Human-editable |
| Tests | pytest | Standard |

## B2. Agent design

OpenChAIn has 5 agents: 4 specialists and 1 coordinator. Every specialist follows the same 4-step loop: read its data slice, call its tools, ask the LLM to select and justify actions from the tool results, then return validated proposals.

### B2.1 Agent specifications

| Agent | Reads (permission) | Tools | Proposes (action types) | Cannot |
| --- | --- | --- | --- | --- |
| Demand Intelligence | demand.csv, service.csv | forecast\_demand, demand\_at\_risk, rank\_customers | PRIORITIZE\_DEMAND, DEFER\_DEMAND | See costs or supplier data; write anything |
| Supplier Risk | suppliers.csv, capacity.csv (suppliers), scenario disruptions | compute\_shortage, supplier\_options, check\_moq\_capacity | ALT\_SOURCE, SPLIT\_ORDER, EXPEDITE\_SUPPLIER | Change lanes or DC stock |
| Inventory | inventory.csv, demand forecast from Demand agent | project\_inventory, stockout\_dates, surplus\_finder | REALLOCATE\_STOCK, RELEASE\_SAFETY\_STOCK, RESCHEDULE\_PRODUCTION | Order from suppliers |
| Logistics | lanes.csv, costs.csv (transport rows) | lane\_options, expedite\_cost, transfer\_cost | EXPEDITE\_SHIPMENT, REROUTE, TRANSFER | Change purchase quantities |
| Coordinator | All proposals, all data, solver | detect\_conflicts, solve\_milp, validate\_plan, explain\_plan | Plan options A, B, C | Mark a plan final; execute anything |

### B2.2 Shared Proposal schema (Pydantic)

```python
class Proposal(BaseModel):
    proposal_id: str            # e.g. "SR-003"
    agent: Literal["demand", "supplier_risk", "inventory", "logistics"]
    action: Literal["PRIORITIZE_DEMAND", "DEFER_DEMAND", "ALT_SOURCE", "SPLIT_ORDER",
                    "EXPEDITE_SUPPLIER", "REALLOCATE_STOCK", "RELEASE_SAFETY_STOCK",
                    "RESCHEDULE_PRODUCTION", "EXPEDITE_SHIPMENT", "REROUTE", "TRANSFER"]
    sku: str                    # "COMP-1", "FG-A", "FG-B"
    from_node: str | None
    to_node: str | None
    lane_id: str | None
    qty: int                    # >= 0, upper bound the solver may use
    start_day: int              # 0..41
    end_day: int                # >= start_day
    est_cost: float             # INR, from tools
    est_units_protected: int    # from tools
    confidence: float           # 0..1
    rationale: str              # <= 400 characters
    assumptions: list[str]
    dq_flags: list[str] = []    # data-quality warnings that affected it
```

### B2.3 Context object passed to agents

```python
class AgentContext(BaseModel):
    run_id: str
    scenario: Scenario
    data_slice: dict            # only the tables the agent may read
    shortage_summary: ShortageSummary
    dq_warnings: list[DQIssue]
    peer_outputs: dict          # e.g. Inventory receives the Demand forecast
```

### B2.4 Execution order

Demand Intelligence runs first because Inventory needs its forecast. Supplier Risk and Logistics run in parallel with Inventory. Typical wall time is 3 agent “waves” of about 5 seconds each.

### B2.5 Prompt template (all specialists)

```text
SYSTEM: You are the {agent_name} for a supply-chain recovery system.
You never calculate numbers. Use ONLY the numbers in TOOL_RESULTS.
Choose up to 5 actions from ALLOWED_ACTIONS that best reduce shortage
at lowest cost. Return JSON matching the Proposal schema. If data
warnings affect a proposal, list them in dq_flags and lower confidence.

USER:
SCENARIO: {scenario_summary}
TOOL_RESULTS: {tool_results_json}
DATA_WARNINGS: {dq_warnings}
ALLOWED_ACTIONS: {allowed_actions}
```

Temperature is 0.2. After the response, a validator checks that every qty, est\_cost and est\_units\_protected exists in TOOL\_RESULTS (within ±1 unit or ₹1). Any mismatch replaces the value with the tool value and logs a correction.

### B2.6 Confidence scoring

Confidence starts at the LLM’s value and is capped by rules: −0.15 per data-quality warning on the inputs used, −0.10 if the action depends on an alternate supplier with reliability below 0.9, and a maximum of 0.95. Plan-option confidence is the quantity-weighted mean of the confidences of the proposals it uses.

### B2.7 Example proposals on SC-1

| ID | Agent | Action | Detail | Est. cost (₹) | Units protected |
| --- | --- | --- | --- | --- | --- |
| DM-001 | Demand | PRIORITIZE\_DEMAND | Key accounts at DC1 Mumbai, days 10 to 20 | 0 | 1,260 |
| SR-001 | Supplier Risk | ALT\_SOURCE | S2 to P1, 200/day, days 10 to 16 | 1,55,000 | 1,400 |
| SR-002 | Supplier Risk | ALT\_SOURCE | S3 to P2, 100/day, days 10 to 16 | 42,000 | 700 |
| IN-001 | Inventory | REALLOCATE\_STOCK | 500 FG from DC3 Kolkata to DC1 Mumbai, day 11 | 22,500 | 500 |
| LG-001 | Logistics | EXPEDITE\_SHIPMENT | S2 to P1 express road, lead 2 days | 18,000 | 0 (enables SR-001) |
| LG-002 | Logistics | TRANSFER | DC3 to DC1, normal road, 3 days | 22,500 | 500 |

Estimated costs are incremental over normal sourcing (for SR-001: ₹100 premium × 1,400 units + ₹15,000 activation). IN-001 and LG-002 describe the same movement, and both claim the DC3-to-DC1 lane. The conflict detector merges them (Section B3.1).

## B3. Coordinator and optimization model

The coordinator never invents actions. It turns agent proposals into candidate decisions, lets the MILP choose and size them, validates the result, and explains it. Normal operations (regular purchases from active suppliers, normal-mode shipments, production) are always available to the solver; disruption-response actions are available only if an agent proposed them.

### B3.1 Conflict detection rules

| Rule | Conflict type | Detection | Resolution |
| --- | --- | --- | --- |
| CF-1 | Capacity over-claim | Sum of proposal qty on a supplier, lane, plant or DC storage exceeds capacity on any day | Solver enforces capacity; excess dropped, reason logged |
| CF-2 | Duplicate action | Same action type, sku, from, to and overlapping days | Merge into one candidate; keep the higher confidence and both IDs |
| CF-3 | Contradiction | One proposal moves stock out of a node another wants to protect (for example REALLOCATE from DC1 while PRIORITIZE\_DEMAND at DC1) | Solver decides with priority-weighted penalties; flag shown in UI |
| CF-4 | Dependency missing | ALT\_SOURCE without a lane able to carry it in time | Link to a matching EXPEDITE\_SHIPMENT if proposed, else normal lane; if none arrives before the stockout, reject with reason |
| CF-5 | Out-of-window | Action dates fall outside horizon or after the need | Reject with reason |

### B3.2 MILP: sets and indices

| Symbol | Meaning |
| --- | --- |
| S | Suppliers {S1, S2, S3}; S\_alt = {S2, S3} |
| P | Plants {P1, P2} |
| D | DCs {DC1, DC2, DC3} |
| K | Finished goods {FG-A, FG-B} |
| C | Customer classes {KEY, STANDARD} |
| L\_c, L\_f | Component lanes (supplier to plant) and FG lanes (plant to DC, DC to DC), each with a mode |
| T | Days {0, ..., 41} |
| A | Candidate actions from proposals; each a ∈ A has a lane or supplier, qty bound q\_a, window \[t1\_a, t2\_a\] |

### B3.3 Parameters

| Symbol | Meaning | Source |
| --- | --- | --- |
| dem(d,k,c,t) | Demand | demand.csv |
| cap\_s(s,t) | Supplier capacity × availability (0 during shutdown) | capacity.csv + scenario |
| cap\_p(p) | Plant FG capacity per day | capacity.csv |
| cap\_l(l) | Lane capacity per day | lanes.csv |
| LT(l) | Lead time of lane l | lanes.csv |
| moq(s), act(s) | Minimum order, activation cost | suppliers.csv |
| c\_buy(s), c\_tr(l), c\_prod, h, pen(c), lost | Unit costs | suppliers.csv, lanes.csv, costs.csv |
| fr(c) | Fill-rate target per class | service.csv |
| I0, maxI | Starting and maximum inventory | inventory.csv |

### B3.4 Decision variables

| Variable | Type | Meaning |
| --- | --- | --- |
| x(l,t) | continuous ≥ 0 | Components shipped on lane l ∈ L\_c on day t |
| m(p,k,t) | continuous ≥ 0 | FG produced |
| y(l,k,t) | continuous ≥ 0 | FG shipped on lane l ∈ L\_f |
| u(d,k,c,t) | continuous ≥ 0 | Demand served |
| Ic(p,t), If(n,k,t) | continuous ≥ 0 | Component and FG inventory |
| B(d,k,c,t) | continuous ≥ 0 | Backlog at end of day |
| z(s) | binary | Alternate supplier s activated |
| e(c) | continuous ≥ 0 | Service slack below target |

### B3.5 Objective (option A, lowest cost)

```latex
\min \; \sum_{l \in L_c,t} \big(c_{buy}(s_l) + c_{tr}(l)\big)\, x_{l,t} + \sum_{p,k,t} c_{prod}\, m_{p,k,t} + \sum_{l \in L_f,k,t} c_{tr}(l)\, y_{l,k,t} + \sum_{s \in S_{alt}} act(s)\, z_s + \sum_{n,k,t} h\, If_{n,k,t} + \sum_{p,t} h_c\, Ic_{p,t} + \sum_{d,k,c,t} pen(c)\, B_{d,k,c,t} + \sum_{d,k,c} lost\, B_{d,k,c,41} + M \sum_c e_c
```

M = ₹10,00,000 per unit of slack, so slack is used only when the target is impossible.

### B3.6 Constraints

Supplier capacity, with shutdown and activation:

```latex
\sum_{l \in L_c: s_l = s} x_{l,t} \le cap_s(s,t) \quad \forall s,t \qquad \sum_{l: s_l = s} x_{l,t} \le cap_s(s,t)\, z_s \quad \forall s \in S_{alt}, t
```

Minimum order quantity over the campaign:

```latex
\sum_{l: s_l = s,\, t} x_{l,t} \ge moq(s)\, z_s \quad \forall s \in S_{alt}
```

Component balance at plants (1 component per FG):

```latex
Ic_{p,t} = Ic_{p,t-1} + \sum_{l \in L_c: to_l = p} x_{l,\,t-LT(l)} - \sum_k m_{p,k,t} \quad \forall p,t
```

Plant capacity:

```latex
\sum_k m_{p,k,t} \le cap_p(p) \quad \forall p,t
```

FG balance at plants and DCs:

```latex
If_{n,k,t} = If_{n,k,t-1} + [n \in P]\, m_{n,k,t} + \sum_{l: to_l = n} y_{l,k,t-LT(l)} - \sum_{l: from_l = n} y_{l,k,t} - [n \in D] \sum_c u_{n,k,c,t}
```

Backlog dynamics:

```latex
B_{d,k,c,t} = B_{d,k,c,t-1} + dem_{d,k,c,t} - u_{d,k,c,t} \quad \forall d,k,c,t
```

Lane and storage capacity:

```latex
\sum_k y_{l,k,t} \le cap_l(l) \qquad If_{n,k,t} \le maxI_{n,k}
```

Service target with slack:

```latex
\sum_{d,k,t} u_{d,k,c,t} \ge fr(c) \sum_{d,k,t} dem_{d,k,c,t} - e_c \quad \forall c
```

Candidate-action gating (OpenChAIn method only). Every response lane or alternate supplier r is usable only inside proposed windows and quantities:

```latex
\sum_{t} x_{r,t} \le \sum_{a \in A_r} q_a, \qquad x_{r,t} = 0 \;\; \text{if } t \notin \bigcup_{a \in A_r} [t1_a, t2_a]
```

For the optimization-only baseline, the gating constraint is removed: the solver may use any lane or supplier at any time.

### B3.7 Generating the 3 options

1. **Option A (lowest cost):** solve the objective above. Record cost\_A.
2. **Option B (highest service):** minimise total backlog ΣB; then fix ΣB at its optimum + 1% and minimise cost. Record cost\_B.
3. **Option C (balanced):** minimise ΣB subject to total cost ≤ cost\_A + 0.6 × (cost\_B − cost\_A).

Solver settings: HiGHS, time limit 30 s, relative gap 1%, warm start from option A for B and C.

### B3.8 Constraint validator

After each solve, the validator re-checks every constraint on the rounded integer solution with a tolerance of 0.5 units. Quantities are rounded down to whole units; any shortfall created by rounding is added to backlog. Violations are listed with constraint ID, node, day and amount.

### B3.9 Explainer

The explainer receives a JSON summary: top actions by units protected, their cost, rejected proposals with reasons, KPIs, binding constraints (dual values or slack = 0), and data warnings. The LLM writes at most 120 words per option. A number-checker extracts every number from the text with a regex and confirms it appears in the summary; on failure the template explanation is used:

```text
Option {id} protects {units} units at an extra cost of ₹{cost}.
Main actions: {action_1}; {action_2}; {action_3}.
Fill rate {fill}% (target {target}%), recovery on day {day}.
Rejected: {rejected_summary}. Confidence {conf}.
```

## B4. Data design

All data is generated by generate\_data.py from config.yaml and a seed. File schemas are in SRS Section 4; this section defines how values are produced and how scenarios are applied.

### B4.1 Generator algorithm

1. Read config.yaml (nodes, base demand, capacities, costs, horizon = 42) and set numpy.random.default\_rng(seed).
2. Write nodes.csv from the config node list.
3. Demand per DC, FG and day: base\_dc × sku\_share × weekday\_factor(t) × festival(t) × (1 + N(0, 0.08)), rounded and floored at 0. Weekday factors Mon to Sun: 1.00, 0.95, 0.95, 1.00, 1.10, 1.20, 0.80. Festival = 1.20 on days 14 to 27, else 1.00.
4. Split each demand row into KEY (30%) and STANDARD (70%) with integer rounding that preserves the total.
5. Inventory: plants hold days\_of\_cover × daily usage of COMP-1 (P1 3 days, P2 6 days); DCs hold 5 days of their demand, plus 800 surplus FG at DC3.
6. Lanes: for every supplier–plant and plant–DC pair, a NORMAL and an EXPRESS row; DC–DC transfer lanes for all ordered pairs. Lead times and costs from config, scaled by distance band.
7. Write costs.csv, service.csv and suppliers.csv from config.
8. Write assumptions.md listing every parameter, its value and why it was chosen.
9. Compute a SHA-256 hash of all files and store it in manifest.json for the reproducibility check.

### B4.2 Lane table (base values)

| From | To | Mode | Lead time (days) | Cost (₹/unit) | Capacity (units/day) |
| --- | --- | --- | --- | --- | --- |
| S1 | P1 | NORMAL | 1 | 15 | 1,000 |
| S1 | P2 | NORMAL | 2 | 25 | 1,000 |
| S2 | P1 | NORMAL | 4 | 30 | 400 |
| S2 | P1 | EXPRESS | 2 | 54 | 400 |
| S2 | P2 | NORMAL | 1 | 12 | 400 |
| S3 | P1 | NORMAL | 2 | 20 | 300 |
| S3 | P2 | NORMAL | 3 | 28 | 300 |
| P1 | DC1 | NORMAL | 1 | 18 | 1,200 |
| P1 | DC2 | NORMAL | 3 | 40 | 800 |
| P1 | DC3 | NORMAL | 3 | 42 | 600 |
| P2 | DC1 | NORMAL | 2 | 32 | 800 |
| P2 | DC2 | NORMAL | 3 | 45 | 800 |
| P2 | DC3 | NORMAL | 3 | 40 | 600 |
| DC3 | DC1 | NORMAL | 3 | 45 | 600 |
| DC3 | DC2 | NORMAL | 2 | 35 | 600 |
| DC1 | DC2 | NORMAL | 2 | 38 | 600 |

Every NORMAL plant-to-DC lane also has an EXPRESS row at 1.8× cost and lead time minus 1 day (minimum 1). An AIR row exists for S2 to P1 at 5× cost and 1 day.

### B4.3 Scenario definitions (scenarios.json)

| ID | Name | Disruption | Overrides |
| --- | --- | --- | --- |
| SC-0 | Normal operations | None | None |
| SC-1 | Critical supplier shutdown | S1 capacity 0, days 10 to 16 | None |
| SC-2 | Shutdown + demand spike | As SC-1 | Demand × 1.20 on days 10 to 23 |
| SC-3 | Shutdown + weak alternate | As SC-1 | S2 capacity × 0.5 |
| SC-4 | Shutdown + bad data | As SC-1 | P2 inventory last\_updated = day −3; 5% of demand rows set to missing; 1 outlier row at 6× demand |

```json
{
  "id": "SC-1",
  "name": "Critical supplier shutdown",
  "description": "Fire at S1 coil line; zero output for 7 days",
  "disruptions": [{"supplier_id": "S1", "start_day": 10, "end_day": 16, "capacity_factor": 0.0}],
  "demand_shock": null,
  "s2_capacity_factor": 1.0,
  "noise": null
}
```

### B4.4 Expected shortage on SC-1

During days 10 to 16 the network needs about 1,000 to 1,200 COMP-1 per day. Available supply is S2 (200) + S3 (100) = 300 per day. The gap is about 700 to 900 per day, or roughly 4,900 to 6,300 components over 7 days before plant stock is used. P1 (3 days of cover) runs out around day 13; P2 (6 days) around day 16.

## B5. Baselines and simulator design

All 3 methods output the same Plan object, and one simulator executes it. That is what makes the comparison fair.

### B5.1 Common Plan object

```python
class PlanLine(BaseModel):
    day: int
    kind: Literal["PURCHASE", "PRODUCE", "SHIP", "PRIORITY"]
    sku: str
    from_node: str | None
    to_node: str | None
    lane_id: str | None
    qty: int
    source_proposal_ids: list[str] = []

class Plan(BaseModel):
    plan_id: str
    method: Literal["reorder", "opt_only", "openchain"]
    option: Literal["A", "B", "C", "-"]
    lines: list[PlanLine]
    est_kpis: dict
    confidence: float | None
    rationale: str | None
```

### B5.2 Reorder-rule baseline

The reorder rule is a reactive policy executed inside the simulator, day by day.

- Plants: COMP-1 policy (s, S) with s = 3 days of usage and S = 6 days. When the inventory position (on hand + on order) ≤ s, order S − position from S1 (the usual supplier).
- If S1 does not deliver an order by its due day + 2, the rule switches that plant to S2 for the next order (a typical manual escalation). It never uses S3, express lanes or DC transfers.
- Production: each plant produces min(capacity, components on hand), split across FGs in proportion to DC demand.
- Distribution: each DC has (s, S) on FG with s = 3 days and S = 7 days, replenished from its nearest plant by NORMAL lane.
- Demand: served first-come by class order KEY then STANDARD.

### B5.3 Optimization-only baseline

The MILP of Section B3 with gating removed and option A objective, solved once at day 0 with full knowledge of the disruption. It has no agents, no explanation and no data-quality handling: on SC-4 it uses the noisy data as given. This baseline represents the best a perfect-foresight optimizer can do.

### B5.4 OpenChAIn method

Agents run at the day the disruption becomes known (day 10 by default, or the scenario’s notice day). Before that, the plan follows normal operations. Option C is used in batch evaluation; in the UI, the planner chooses.

### B5.5 Simulator loop (daily, identical for all methods)

For each day t from 0 to 41, in this exact order:

1. **Receive** all shipments whose arrival day = t (dispatch day + lane lead time).
2. **Supplier dispatch:** release planned purchases, capped at cap\_s(s,t). Any capped quantity is logged as a violation if the plan exceeded capacity, and the shortfall is lost.
3. **Produce** at each plant: min(planned qty, plant capacity, components on hand). Consume components 1:1.
4. **Ship** FG on planned lanes, capped by lane capacity and on-hand stock.
5. **Serve demand** at each DC: existing backlog first (oldest first), then today’s demand; KEY before STANDARD unless the plan has PRIORITY lines saying otherwise.
6. **Update backlog** with unserved demand.
7. **Check storage:** stock above max\_storage is counted as a violation and charged holding at 2×.
8. **Accrue costs:** purchase, transport, production, holding, backorder penalty.
9. **Log** the day’s state to sim\_log.csv.

At the end of day 41, remaining backlog is charged lost\_sale\_cost per unit.

### B5.6 KPI calculator

```python
def compute_kpis(sim_log, costs, disruption_start):
    fill_rate = on_time_served / total_demand
    backorders = sim_log.backlog.sum()          # unit-days
    total_landed_cost = sum(cost_components)
    recovery_time = first_day_backlog_zero_for_3_days(sim_log, disruption_start) - disruption_start
    inventory_days = avg_on_hand_fg_equiv / avg_daily_demand
    violations = len(violation_log)
    return KPIs(...)
```

Recommendation stability is computed in evaluate.py across seeds, not per run (SRS 7.1).

## B6. User interface design

The UI is one Streamlit app (app.py) with a sidebar and 5 tabs. A planner can go from scenario to approved plan in 4 clicks: pick scenario, Run, review Option C, Approve.

### B6.1 Sidebar controls

| Control | Widget | Values | Default |
| --- | --- | --- | --- |
| Scenario | selectbox | SC-0 to SC-4, Custom | SC-1 |
| Seed | number\_input | 1 to 9999 | 42 |
| Disrupted supplier (Custom) | selectbox | S1, S2, S3 | S1 |
| Start day | slider | 1 to 30 | 10 |
| Duration (days) | slider | 1 to 14 | 7 |
| Demand shock | slider | −30% to +50% | 0% |
| Alternate supplier capacity | slider | 0× to 1.5× | 1.0× |
| Expedite budget cap | number\_input | ₹0 to ₹20,00,000 | none |
| LLM mode | toggle | LLM / Template only | LLM |
| Planner name | text\_input | free text | “Planner” |
| Run | button | starts the run |  |
| Run full evaluation | button | runs evaluate.py in the background |  |

### B6.2 Tabs and panels

| Tab | Panels | Content |
| --- | --- | --- |
| 1. Overview | Disruption alert banner; network map; shortage chart; data-quality box | Red banner: “S1 shut days 10 to 16. P1 stockout day 13, P2 day 16. Shortfall 4,900 COMP-1.” Plotly map of 8 nodes with lanes, S1 in red. Line chart of projected component stock per plant with and without action. DQ warnings in amber. |
| 2. Agents | 4 agent columns; conflicts table | One card per proposal: action, qty, days, est. cost, units protected, confidence bar, rationale, assumptions, DQ flags. Below: table of conflicts with rule ID and resolution. |
| 3. Plan Options | Options A, B, C side by side; trade-off chart; action list; approval bar | Each option card: total cost, extra cost vs no-disruption, fill rate, backorders, recovery day, confidence, rationale. Scatter chart: cost (x) vs fill rate (y) for A, B, C, reorder and opt-only. Expandable table of plan lines. Buttons: Approve, Modify, Reject. |
| 4. Compare | KPI table; inventory over time; cost breakdown | 8 KPIs × 3 methods with best value highlighted; line chart of DC inventory and backlog by day per method; stacked bar of cost components per method. |
| 5. Audit | Log table; download | Every event with time, planner, run, option, decision, reason; download as CSV. |

### B6.3 Approval flow

1. Planner reviews an option and clicks **Approve**. A confirmation dialog asks for an optional note. On confirm, the option is marked APPROVED and an audit event is written.
2. **Modify** opens a form: expedite budget cap, excluded suppliers, excluded lanes, service target per class. Submit re-runs the coordinator only (agents are not re-run), and new options appear with a “revision 2” label.
3. **Reject** requires a reason (too costly, too risky, data doubt, other) and free text. The option is marked REJECTED; the planner can modify or re-run.
4. Only one option per run can be APPROVED. Approving another first asks to revoke the earlier approval, which is also logged.

### B6.4 States and messages

| State | Message shown |
| --- | --- |
| Running | Progress bar with stage: Validating data, Running agents (n of 4), Resolving conflicts, Solving option A, B, C, Simulating, Writing explanations |
| Blocking data error | Red box listing file, row and rule; Run disabled until fixed |
| LLM unavailable | Amber note: “Explanations generated from templates. Numbers are unaffected.” |
| Solver time limit | Amber note: “Best plan found in 30 s, gap X%.” |
| No feasible full recovery | Amber note naming the unmet units and the slack used |

## B7. Module and code structure

The codebase has 7 packages. Each agent is one file, and modules talk only through the Pydantic models in schemas.py.

### B7.1 Repository layout

```text
openchain/
├── config.yaml
├── requirements.txt
├── app.py                      # Streamlit UI
├── run_scenario.py             # CLI: one scenario, one method
├── evaluate.py                 # CLI: full evaluation
├── data/                       # generated inputs + manifest.json
├── runs/<run_id>/              # proposals, options, sim logs
├── logs/audit_log.jsonl
├── src/
│   ├── schemas.py              # all Pydantic models
│   ├── data/
│   │   ├── generate_data.py
│   │   ├── loader.py
│   │   └── quality.py
│   ├── tools/
│   │   ├── demand_tools.py
│   │   ├── supply_tools.py
│   │   ├── inventory_tools.py
│   │   └── logistics_tools.py
│   ├── agents/
│   │   ├── base.py             # BaseAgent: run(), validate()
│   │   ├── demand_agent.py
│   │   ├── supplier_risk_agent.py
│   │   ├── inventory_agent.py
│   │   ├── logistics_agent.py
│   │   └── llm_client.py       # API wrapper, cache, fallback
│   ├── coordinator/
│   │   ├── coordinator.py
│   │   ├── conflicts.py
│   │   ├── milp.py
│   │   ├── validator.py
│   │   └── explainer.py
│   ├── baselines/
│   │   ├── reorder.py
│   │   └── opt_only.py
│   ├── sim/
│   │   ├── simulator.py
│   │   └── kpis.py
│   └── governance/
│       └── audit.py
└── tests/
```

### B7.2 Key function contracts

| Module | Function | Input | Output |
| --- | --- | --- | --- |
| generate\_data | generate(seed, config\_path, out\_dir) | int, path, path | Manifest |
| loader | load\_network(data\_dir, scenario) | path, Scenario | Network |
| quality | check(network) | Network | list\[DQIssue\] |
| supply\_tools | compute\_shortage(network) | Network | ShortageSummary |
| base | BaseAgent.run(ctx) | AgentContext | list\[Proposal\] |
| conflicts | detect(proposals, network) | list\[Proposal\], Network | list\[Conflict\], list\[Candidate\] |
| milp | solve(network, candidates, objective, limits) | Network, list\[Candidate\], "A" \| "B" \| "C", Limits | Plan, SolverInfo |
| validator | validate(plan, network) | Plan, Network | list\[Violation\] |
| explainer | explain(plan, summary, llm\_on) | Plan, dict, bool | str |
| coordinator | run(network, proposals, limits) | Network, list\[Proposal\], Limits | list\[PlanOption\] |
| reorder | build\_policy(network) | Network | ReorderPolicy (executed in sim) |
| opt\_only | plan(network) | Network | Plan |
| simulator | simulate(network, plan\_or\_policy) | Network, Plan \| ReorderPolicy | SimResult |
| kpis | compute(sim\_result) | SimResult | KPIs |
| audit | log\_event(event) | AuditEvent | None (appends line) |

### B7.3 config.yaml (excerpt)

```yaml
seed: 42
horizon_days: 42
festival: {start: 14, end: 27, uplift: 1.20}
demand_noise_sd: 0.08
solver: {name: HIGHS, time_limit_s: 30, gap: 0.01}
llm:
  model: <your-model-name>
  temperature: 0.2
  max_tokens: 800
  api_key_env: LLM_API_KEY
  cache_dir: .llm_cache
option_c_cost_share: 0.6
confidence: {dq_penalty: 0.15, low_reliability_penalty: 0.10, cap: 0.95}
reorder: {plant_s_days: 3, plant_S_days: 6, dc_s_days: 3, dc_S_days: 7, escalate_after_days: 2}
evaluation: {seeds: 20, scenarios: [SC-0, SC-1, SC-2, SC-3, SC-4]}
```

### B7.4 requirements.txt

```text
pandas
numpy
pydantic>=2
pulp
highspy
pyyaml
streamlit
plotly
requests
pytest
```

## B8. Error handling, data quality, failure modes and governance

Every failure has a defined fallback, so a run never ends in a crash or a silent wrong answer. This section is the basis of Deliverable 7.

### B8.1 Data-quality rules

| Rule | Check | Severity | Handling |
| --- | --- | --- | --- |
| DQ-01 | Required column missing | BLOCKING | Stop; show file and column |
| DQ-02 | Unknown node ID in a reference | BLOCKING | Stop; show row |
| DQ-03 | Negative quantity or cost | BLOCKING | Stop; show row |
| DQ-04 | Missing demand value | WARNING | Impute with the 7-day moving average for that DC and SKU; flag |
| DQ-05 | Demand outlier (> 4 SD from the 14-day mean) | WARNING | Cap at mean + 3 SD for planning; flag; keep raw value for simulation |
| DQ-06 | Stale inventory (last\_updated older than 2 days) | WARNING | Use value; lower confidence of affected proposals by 0.15; ask planner to verify |
| DQ-07 | Lead time = 0 | WARNING | Set to 1; flag |
| DQ-08 | On hand above max storage | WARNING | Cap at max; flag |
| DQ-09 | Staff stock count moves more than 50% and at least 200 units from the previous figure | WARNING | Use value; planner confirms with the site |

### B8.2 Failure modes and mitigations

| ID | Failure | Detection | Mitigation |
| --- | --- | --- | --- |
| FM-01 | LLM invents or alters a number | Number-checker against tool results | Replace with tool value; log correction; template fallback for explanations |
| FM-02 | LLM returns invalid JSON | Pydantic validation | One retry with the error message; then use rule-based proposals from tool results |
| FM-03 | LLM API down or slow (> 20 s) | Timeout | Template mode for all agents; UI note |
| FM-04 | Agent proposes an impossible action | Conflict rules CF-1 to CF-5, solver | Action rejected with reason |
| FM-05 | MILP infeasible | Solver status | Cannot occur by design (slack); if it does, relax service targets and report |
| FM-06 | MILP hits time limit | Solver status | Use best incumbent; show gap |
| FM-07 | Agents disagree on priority | CF-3 | Solver resolves with class penalties; shown in UI |
| FM-08 | Plan unstable across small data changes | Stability KPI | Report; add a small penalty on deviation from the previous approved plan (future work) |
| FM-09 | Planner approves a plan built on bad data | DQ flags on option | Warning shown on the option card before approval |
| FM-10 | Rounding creates small shortfalls | Validator | Added to backlog; reported |

### B8.3 Governance controls

| Control | Design |
| --- | --- |
| Separation of duties | Agents propose; coordinator plans; planner decides. Enforced in code: agents receive read-only data copies and have no access to audit.py or plan storage |
| Human in the loop | Plans have status DRAFT until a planner action; nothing is sent to any external system |
| Audit trail | audit\_log.jsonl is append-only (opened in "a" mode only); each event has timestamp (ISO 8601), planner, run\_id, scenario, seed, option\_id, decision, reason, config hash, data manifest hash |
| Traceability | Every plan line lists the proposal IDs it came from; every rejected proposal lists the rule that rejected it |
| Reproducibility | Seed, config hash and data hash stored per run, so any decision can be replayed |
| Data minimisation | Each agent’s prompt contains only its permitted tables (B2.1) |
| Secrets | API key read from environment; redacted from logs |
| Transparency | Confidence and data warnings shown next to every option |

### B8.4 Audit event example

```json
{"ts": "2026-12-12T10:42:05+05:30", "planner": "Planner", "event": "DECISION",
 "run_id": "run-0007", "scenario": "SC-1", "seed": 42, "option_id": "C",
 "decision": "APPROVED", "reason": "Balanced cost and key-account service",
 "kpis": {"fill_rate": 0.96, "total_cost_inr": 2100000},
 "config_hash": "9f2c...", "data_hash": "a71b..."}
```

The KPI values in this example are placeholders; real values come from the run.

## B9. Testing, deployment, build plan and risks

The build is split into 6 phases over about 30 hours for a team of 4, with the simulator and baselines first because every result depends on them.

### B9.1 Test plan

| ID | Level | Test | Expected result |
| --- | --- | --- | --- |
| T-01 | Unit | Generate data twice with seed 42 | Identical manifest hashes |
| T-02 | Unit | quality.check on SC-4 data | DQ-04, DQ-05, DQ-06 raised; no BLOCKING |
| T-03 | Unit | compute\_shortage on SC-1 | P1 stockout day 13 ± 1, P2 day 16 ± 1 |
| T-04 | Unit | Proposal schema rejects qty < 0 and unknown action | ValidationError |
| T-05 | Unit | Number-checker on a text containing a made-up number | Rejected; template used |
| T-06 | Unit | MILP on SC-0 | Zero backlog, zero slack |
| T-07 | Unit | MILP on SC-1 with S1 capacity 0 days 10 to 16 | No purchase from S1 on those days |
| T-08 | Unit | conflicts.detect with two claims on DC3-DC1 lane | CF-1 or CF-2 raised |
| T-09 | Unit | Simulator with a plan exceeding lane capacity | Shipment capped; 1 violation logged |
| T-10 | Unit | KPI calculator on a hand-made 5-day log | Matches hand calculation |
| T-11 | Integration | Full OpenChAIn run on SC-1, LLM on | 3 options, 0 violations, ≤ 60 s |
| T-12 | Integration | Same run with LLM key removed | Completes in template mode |
| T-13 | Integration | Approve, Modify, Reject in UI | 3 audit events with correct fields |
| T-14 | System | evaluate.py on 5 scenarios × 20 seeds | results.csv with 300 rows |
| T-15 | Acceptance | AC-01 to AC-11 | All pass or documented |

### B9.2 Deployment

1. git clone the repository; create a virtual environment; pip install -r requirements.txt.
2. Set LLM\_API\_KEY in the environment (optional; template mode without it).
3. python -m src.data.generate\_data --seed 42
4. streamlit run app.py and open http://localhost:8501
5. For the full evaluation: python evaluate.py (results in results/).

Optional: deploy app.py to Streamlit Community Cloud with the key stored as a secret, so judges can open a link.

### B9.3 Build plan (about 30 hours)

1. **Hours 0 to 4: Foundation.** schemas.py, config.yaml, generate\_data.py, loader.py, quality.py. Exit: T-01, T-02 pass.
2. **Hours 4 to 9: Simulator and baselines.** simulator.py, kpis.py, reorder.py, milp.py, opt\_only.py. Exit: T-06, T-07, T-09, T-10 pass; reorder and opt-only KPIs on SC-1.
3. **Hours 9 to 16: Agents and coordinator.** Tools, 4 agents, llm\_client with cache and fallback, conflicts.py, gating in milp.py, validator.py, explainer.py. Exit: T-03 to T-05, T-08, T-11, T-12 pass.
4. **Hours 16 to 22: UI and governance.** app.py with 5 tabs, approval flow, audit.py. Exit: T-13 passes.
5. **Hours 22 to 27: Evaluation.** evaluate.py, results table, charts, stability KPI, failure analysis write-up. Exit: T-14, T-15.
6. **Hours 27 to 30: Demo.** Slides, the VoltEdge story run live, 3-minute rehearsal twice.

### B9.4 Team roles (4 people)

| Role | Owns | Phases |
| --- | --- | --- |
| Data and simulation lead | generate\_data, loader, quality, simulator, kpis | 1, 2, 5 |
| Optimization lead | milp, opt\_only, reorder, validator | 2, 3 |
| AI agents lead | tools, agents, llm\_client, conflicts, explainer, coordinator | 3 |
| UI and evaluation lead | app.py, audit, evaluate.py, charts, slides | 4, 5, 6 |

### B9.5 Project risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| MILP too slow on 42 days | Medium | High | Aggregate to 2-day buckets, or shorten horizon to 28 days |
| LLM output unreliable | Medium | Medium | Tools compute everything; schema retries; template fallback |
| Agents add little over opt-only | Medium | Medium | Position value as speed, explanation, data handling, governance; report honestly |
| UI takes longer than planned | High | Medium | Build Plan Options and Compare tabs first; others are simpler |
| Integration bugs late | Medium | High | Freeze schemas.py at hour 4; integrate every 4 hours |
| Wi-Fi or API failure at demo | Medium | High | Pre-computed runs cached in runs/; template mode |

## Appendix: Requirements traceability matrix

Every one of the 7 hackathon deliverables maps to at least one requirement, design section and test.

| Deliverable | Requirements | Design sections | Tests and acceptance |
| --- | --- | --- | --- |
| 1. Reproducible dataset, scenarios, constraints, cost assumptions | FR-01 to FR-08, DR-01 to DR-09 | B4.1 to B4.4, SRS 4.2, 4.3 | T-01, AC-01 |
| 2. Specialized agents with inputs, outputs, permissions, shared schema | FR-16 to FR-24 | B2.1 to B2.7 | T-04, T-05, AC-03 |
| 3. Coordinator with conflict resolution, constraint validation, planner approval | FR-25 to FR-32, FR-41 to FR-44 | B3.1, B3.7 to B3.9, B6.3, B8.3 | T-08, T-11, T-13, AC-04, AC-05, AC-09 |
| 4. Reorder-rule and optimization baselines | FR-33 to FR-37 | B3.2 to B3.6, B5.2, B5.3 | T-06, T-07, AC-06, AC-07 |
| 5. What-if interface with recommendation, trade-offs, confidence, rationale | FR-07, FR-45 to FR-49, FR-52 | B6.1 to B6.4, B2.6, B3.9 | T-13, AC-10 |
| 6. Evaluation on 8 KPIs | FR-38 to FR-40, FR-50, FR-51 | B5.5, B5.6, SRS 7.1, 7.2 | T-10, T-14, AC-11 |
| 7. Failure, data-quality and governance analysis | FR-09 to FR-12, NFR-09 to NFR-14 | B8.1 to B8.4 | T-02, T-12, AC-08 |
