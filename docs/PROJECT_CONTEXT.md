# OpenChAIn: full project context (business side)

This file holds everything decided in the planning chat that is NOT code: the problem, the solution,
the pitch, the numbers, the story, the roles and the workflow. Technical rules are in `CLAUDE.md`;
full requirements and design are in `docs/SRS_SDD.md`.

---

## 1. Hackathon problem statement (as given by the organisers)

**Track:** AI Agents for Resilient Supply Chain, Manufacturing

**Statement:** Develop a multi-agent supply-chain POC for a defined three-echelon network facing one
disruption: a seven-day shutdown of a critical supplier. Use a supplied or reproducible dataset
containing demand, inventory, capacity, lead time, transport cost, and service constraints. Demand,
inventory, supplier-risk, and logistics agents may propose actions, but a coordinator must reconcile
them using explicit business constraints and a mathematical optimization baseline. The system shall
recommend expediting, alternate sourcing, allocation, or rescheduling; explain trade-offs; and require
planner approval. Compare the agent solution with reorder rules and optimization-only planning over
identical scenarios.

**Background:** Supply-chain planning spans demand sensing, inventory, supplier risk, and logistics
across disconnected systems. Disruptions are detected late and responses are manual and siloed,
causing stockouts, excess inventory, and missed commitments.

**Deliverables:**
1. Reproducible network dataset, disruption scenarios, constraints, and cost assumptions.
2. Specialized agents with defined inputs, outputs, permissions, and shared schema.
3. Coordinator with conflict resolution, constraint validation, and planner approval.
4. Reorder-rule baseline and mathematical optimization baseline.
5. What-if interface showing recommendation, service/cost trade-offs, confidence, and rationale.
6. Evaluation using fill rate, backorders, total landed cost, recovery time, inventory days,
   constraint violations, runtime, and recommendation stability.
7. Failure, data-quality, and governance analysis.

---

## 2. Our project: OpenChAIn

**Name:** OpenChAIn
**Tagline:** AI proposes, mathematics validates, humans decide.
**Tags:** Multi-Agent AI, Supply Chain Resilience, Disruption Management, Supply Chain Optimization,
Artificial Intelligence, Predictive Analytics, Mathematical Optimization, Human-in-the-Loop

### 2.1 The problem (one line)
When a critical supplier suddenly shuts down, companies detect it late and respond manually in
separate teams, which causes stockouts, missed deliveries, higher costs and wasted planner time.

### 2.2 Why the problem happens
1. **Interdependent network:** suppliers, plants, warehouses and transport all depend on each other.
2. **Disconnected systems:** demand, inventory, procurement and logistics data sit in ERP, Excel, email.
3. **Late detection:** teams notice only when shipments stop or stock runs out.
4. **Manual, siloed response:** meetings, calls, spreadsheets; 2-3 days; actions conflict.
5. **Current tools fall short:**
   - Reorder rules react only after stock drops and are blind to disruptions.
   - Optimization tools are black boxes that planners don't trust and break on bad data.
   - AI chatbots alone can give wrong numbers and ignore business constraints.

**Impact:** stockouts and backorders, penalties, expensive last-minute air freight, excess inventory
from panic ordering afterwards, missed commitments, and about 128 planner hours (~Rs 97,000) per disruption.

**Problem statement (pitch version):**
> "Supply chains depend on many interconnected suppliers, plants and warehouses, but disruptions are
> detected late and handled manually in silos. A 7-day shutdown of one critical supplier can lead to
> stockouts, costly expediting, excess inventory and missed commitments, while planners spend days
> coordinating a response."

### 2.3 The solution (one line)
OpenChAIn is a multi-agent AI platform. It detects a supplier disruption, has specialized AI agents
propose recovery actions, uses mathematical optimization to choose the best feasible plan, and sends
it to a human planner for approval, all within minutes instead of days.

### 2.4 How it works (5 steps)
1. **Detect:** Supplier Risk Agent spots the shutdown, calculates shortage and stockout dates.
2. **Propose:** 4 agents (Demand, Supplier Risk, Inventory, Logistics) suggest actions.
3. **Reconcile:** Coordinator Agent finds conflicts and uses the optimization engine to pick the
   best feasible combination within all constraints.
4. **Explain:** 3 options (lowest cost / highest service / balanced) with trade-offs, confidence
   and plain-language reasons.
5. **Decide:** human planner approves, modifies or rejects; every decision is in the audit log.

**Solution statement (pitch version):**
> "OpenChAIn is a multi-agent AI platform for supply-chain disruptions. Four specialized agents analyse
> demand, supplier risk, inventory and logistics and propose recovery actions. A coordinator resolves
> conflicts using mathematical optimization and business constraints, and presents explainable
> trade-offs to a human planner for approval. It cuts response time from days to minutes and is proven
> against reorder rules and optimization-only planning on identical scenarios. AI proposes,
> mathematics validates, humans decide."

### 2.5 USP
| Existing approach | Weakness | OpenChAIn |
|---|---|---|
| Manual planning | Slow, siloed, expert-dependent | Coordinated in minutes |
| Reorder rules (ERP default) | Blind to disruptions, reacts after stockout | Acts before the stockout |
| Optimization-only tools | Black box, needs clean data, no explanation | Same rigour + explanations, confidence, data checks |
| AI chatbot only | Hallucinated numbers, breaks constraints | LLM never calculates; tools and solver do |

USPs:
1. Hybrid intelligence: LLM reasoning + mathematical optimization.
2. Zero hallucinated numbers: every quantity and cost comes from tools and the solver.
3. Explainable trade-offs: planners see why, not just what.
4. Human-in-the-loop governance: nothing executes without approval; full audit trail.
5. Proven by comparison against reorder rules and optimization-only on identical scenarios.

---

## 3. Abstract (submitted text, improved version)

> **OpenChAIn: AI proposes, mathematics validates, humans decide.**
>
> Modern supply chains depend on tightly linked suppliers, plants, warehouses and transport networks.
> When a critical supplier fails, the impact spreads quickly, and manual, siloed responses lead to
> stockouts, excess inventory, higher costs and missed commitments.
>
> OpenChAIn is a multi-agent AI platform that helps planners respond to disruptions faster and with
> full transparency. We model a three-echelon network of suppliers, plants and distribution centres
> using a reproducible, seeded dataset of demand, inventory, capacity, lead times, transport costs and
> service targets, and test it against a seven-day shutdown of a critical supplier and its variants.
>
> Four specialized agents (Demand Intelligence, Supplier Risk, Inventory and Logistics) analyse the
> disruption from their own perspective and propose actions such as alternate sourcing, expediting,
> inventory reallocation, production rescheduling and customer prioritization. Agents can only propose.
> They share a common schema, and every quantity and cost comes from deterministic tools, not the
> language model. A Coordinator Agent detects conflicts and resolves them with a mathematical
> optimization engine that enforces capacity, lead-time, transport, inventory, service-level and cost
> constraints. It then presents ranked options with trade-offs, confidence scores and plain-language
> rationale. A human planner approves, modifies or rejects each plan, and every decision is recorded
> in an audit log.
>
> A what-if interface lets planners test disruption scenarios and compares OpenChAIn with reorder-rule
> and optimization-only planning on identical scenarios, measuring fill rate, backorders, total landed
> cost, recovery time, inventory days, constraint violations, runtime and recommendation stability.
> We also report failure modes, data-quality handling and governance controls.

**Cover image feedback (team's isometric illustration):** label the central red gear "Coordinator
Agent"; rename "Supplier Risk" to "Supplier Risk Agent"; show where Manufacturing Data goes; optionally
add baselines/evaluation and audit log. Use the illustration as the cover slide and a clean block
diagram for the technical slide.

---

## 4. Before vs after

| Area | Before (manual + reorder rules) | After (OpenChAIn) |
|---|---|---|
| Disruption detection | Days, when shipments stop | Immediately, when supplier status changes |
| Time to response plan | 1-3 days of meetings and Excel | Minutes |
| People involved | 4-5 teams | 1 planner reviews and approves |
| Decision basis | Gut feeling, separate views | Whole-network optimized plan |
| Explanation | "We always do it this way" | Trade-offs, confidence, reasons |
| Constraint mistakes | Common | Validated automatically, target zero |
| Expediting | Panic air freight | Planned early, cheaper mode |
| Audit and learning | Lost in emails | Every decision logged |

---

## 5. Human time and cost model (ASSUMPTIONS, label as estimates)

Hourly loaded cost: Demand planner Rs 800, Supply planner Rs 800, Procurement exec Rs 700,
Inventory planner Rs 600, Logistics coordinator Rs 600, Supply chain manager Rs 1,500.

### Before (manual), per disruption
| Task | Who | Hours | Cost (Rs) |
|---|---|---|---|
| Detect, confirm, assess impact | Procurement 4h + Supply planner 4h | 8 | 6,000 |
| Each team analyses own data | Demand, Inventory, Procurement, Logistics, 6h each | 24 | 16,200 |
| Find and negotiate alternate supplier | Procurement | 8 | 5,600 |
| Coordination meetings (3 x 2h x 6 people) | All 6 roles | 36 | 30,000 |
| Build combined plan and approval | Planner 6h + Manager 4h | 10 | 10,800 |
| Daily re-planning, 7 days | 4 people x 1.5h x 7 | 42 | 28,350 |
| **Total** | | **128 h** | **~Rs 97,000** |
Time to first plan: 2-3 days.

### After (OpenChAIn), per disruption
| Task | Who | Hours | Cost (Rs) |
|---|---|---|---|
| Detection and impact | Agents; planner reads alert | 0.25 | 200 |
| Team analysis | 4 agents | 0 | 0 |
| Confirm alternate supplier | Procurement | 2 | 1,400 |
| One 30-min review | Planner + Manager + Procurement | 1.5 | 1,500 |
| Review options, approve | Planner 1h + Manager 0.5h | 1.5 | 1,550 |
| Daily what-if re-run, 7 days | Planner 0.5h x 7 | 3.5 | 2,800 |
| **Total** | | **~9 h** | **~Rs 7,500** |
Time to first plan: ~1 hour.

### Summary
| Metric | Before | After | Reduction |
|---|---|---|---|
| Human hours per disruption | 128 | ~9 | ~93% |
| Human cost per disruption | ~Rs 97,000 | ~Rs 7,500 | ~92% |
| Time to first plan | 2-3 days | ~1 hour | ~95%+ |
| People involved | 6 | 3 | 50% |

Per year (12 disruptions assumed): 1,536 h -> ~105 h (saves ~1,430 h); ~Rs 11.6 lakh -> ~Rs 0.9 lakh
(saves ~Rs 10.7 lakh). Subtract LLM API and hosting cost measured in testing.

Bigger savings than labour (measured in simulation, fill in real numbers):
fewer backorder penalties and lost sales; cheaper planned expediting instead of air freight;
less excess inventory; fewer planner hours.

Pitch line template:
> "OpenChAIn cuts planner effort from ~128 hours to ~9 hours per disruption (~Rs 97K -> ~Rs 7.5K in
> labour, by our assumptions), and in simulation it reduces backorders and total landed cost by X%
> compared with reorder rules."
Tip: make hourly rates sliders in the UI so judges can change assumptions live.

---

## 6. Demo story: VoltEdge Appliances (fictional, illustrative numbers)

**Setup:** ceiling-fan maker. S1 Pune supplies 70% of motor coils; S2 Coimbatore alternate (25%
costlier, MOQ 500, 200/day); S3 small backup. Plants P1 Nashik, P2 Hosur. DCs Mumbai, Delhi, Kolkata.
Demand ~1,000 fans/day, +20% before Diwali (two weeks away). Key retail chain with 98% on-time contract
and penalties. **Disruption:** Monday morning, fire at S1 coil line, shut 7 days.

### Without OpenChAIn
- Mon: email to busy procurement contact sits unread; plants run on buffer.
- Tue: procurement reads it; manager calls meeting for Wednesday.
- Wed: 6 people, 6 Excel sheets, numbers disagree; after 2 hours decide to call S2.
- Thu: S2 capacity already booked by competitors, earliest next Monday. Nashik line stops.
  ERP reorder rule sends a PO to S1, which is shut.
- Fri-Sat: Mumbai DC stocks out; key customer short; penalties; panic air freight at ~5x cost.
  Nobody notices Kolkata has 800 extra fans.
- Next week: S1 reopens; everyone over-orders; excess stock after Diwali.
- Result: ~78% on time, ~4,000 fans late/lost, penalties, air freight, ~128 planner hours.

### With OpenChAIn
- Mon 9:00: Supplier Risk Agent flags shortage ~4,900 coils; Nashik out Thursday, Hosur Saturday.
- 9:02: Demand: +20% Diwali, prioritise key chain. Inventory: move 500 fans Kolkata -> Mumbai; Hosur
  has 6 days of coils. Supplier Risk: book S2 200/day from Wed + S3 100/day. Logistics: road express
  for S2 coils (2 days), truck Kolkata -> Mumbai.
- 9:05: Coordinator finds conflicts (same truck claimed twice; S2 capacity double-counted); optimizer
  gives options: A lowest cost 90% / +Rs 1.2 lakh; B highest service 98% / +Rs 3.5 lakh;
  C balanced 96% / +Rs 2.1 lakh; confidence 82%; warns Hosur data is 3 days old.
- 9:30: planner verifies Hosur stock, caps expedite budget, approves Option C.
- 11:00: procurement books S2 before competitors (3 days earlier than without).
- Week: 30 min/day what-if; Nashik slows but never stops; key customer fully served.
- Next week: normal ordering, no panic stock.
- Result: ~96% on time, no penalties, no air freight, no excess stock, ~9 planner hours.

| | Without | With |
|---|---|---|
| Detected | Tuesday | Monday 9:00 |
| First plan | Wednesday | 9:30 Monday |
| Alternate supplier booked | Too late | Monday 11:00 |
| Plant line stopped | Yes | No |
| Air freight | Yes | No |
| Kolkata surplus used | No | Yes |
| On-time delivery | ~78% | ~96% |
| Penalty | Yes | No |
| Excess stock after Diwali | Yes | No |
| Planner effort | ~128 h | ~9 h |

Pitch line: "Same fire, same supplier, same Diwali rush. Without OpenChAIn, VoltEdge learned about it on
Tuesday and lost the Diwali week. With OpenChAIn, they knew by 9 AM Monday, had an approved plan by
9:30, and booked the backup supplier before anyone else could."

---

## 7. Gaps and how we fill them

### Industry gaps
| Gap | How OpenChAIn fills it |
|---|---|
| Late detection | Supplier Risk Agent projects stockout dates immediately |
| Siloed teams | Shared proposal schema + Coordinator, one combined plan |
| Reorder rules can't handle disruptions | Forward-looking planning over the disruption window |
| Optimizers are black boxes | LLM explains solver decisions with trade-offs |
| Optimizers break on bad data | Data-quality checks, lowered confidence |
| AI can't be trusted with decisions | Agents propose, solver validates, human approves |
| No proof AI helps | Fair comparison on identical scenarios and KPIs |

### Our own project gaps (be honest with judges)
| Our gap | How we handle it |
|---|---|
| Synthetic data | Reproducible seeded generator; schema maps to ERP fields later |
| One disruption type | Variants: demand spike, weak alternate supplier, noisy data, start days |
| Fixed lead times | Many seeds, report mean and spread; stochastic optimization = future work |
| Agents may not beat optimizer on cost | Position value: speed, explanation, stability, governance, near-optimal cost |
| LLM latency and cost | LLM only for reasoning/explanation; cache results |
| Wrong or conflicting proposals | Coordinator + solver reject infeasible actions; logged |
| No real ERP integration | Schema designed for SAP/Oracle mapping; next step |
| Over-trust in AI | Mandatory approval, confidence, audit log, no auto-execution |

---

## 8. Agents: 5 in total
1. Demand Intelligence Agent: demand at risk, customer priority
2. Supplier Risk Agent: detects shutdown, shortage, alternate sourcing
3. Inventory Agent: stock projection, stockout dates, reallocation
4. Logistics Agent: expediting, rerouting, transfers
5. Coordinator Agent: collects proposals, resolves conflicts with optimizer, validates, explains

Not agents: optimization engine (MILP), data-quality checker, simulator, human planner.
Future addition if asked: Production Scheduling Agent.

---

## 9. Company systems (what "ERP and other systems" means)
- **ERP** (e.g. SAP, Oracle): sales orders, purchase orders, inventory, finance.
- **WMS** (Warehouse Management System): live stock in each warehouse.
- **TMS** (Transport Management System): trucks, routes, shipments.
- **MES** (Manufacturing Execution System): factory production schedule.
- **Supplier feed:** supplier alerts such as a shutdown.

OpenChAIn reads from these systems (read-only service account set up by the SAP admin). Agents plan,
humans decide, and humans execute approved actions back in the same systems with their own access.
For the hackathon, CSV files stand in for these systems; nothing is written to a real ERP.

---

## 10. Roles hierarchy: from SAP admin to lowest role

| Level | Role | Type | Can | Cannot |
|---|---|---|---|---|
| 0 | SAP admin (ERP owner) | Human, ERP control | Maintain ERP master data (suppliers, materials, BOM, lead times); create read-only service account for OpenChAIn; control readable tables; give execution team SAP rights; watch integration logs | Run, change or approve plans |
| 0 | Super admin (OpenChAIn system owner, IT) | Human, system control | Create users and roles; connect WMS, TMS, MES; manage LLM keys; set costs and config; switch agents on/off | Approve plans; change SAP data |
| 1 | Supply chain head / manager | Human | Set policies (spend limit, service targets, approved suppliers); approve plans above limit; view all KPIs and audit | Change config, users, SAP data |
| 1 | Auditor (compliance) | Human | Read/export audit log; replay decisions; match approvals to SAP POs | Run, change or approve plans |
| 2 | Supply chain planner (main user) | Human | Run scenarios and what-ifs; review proposals; approve/modify/reject within limit; assign actions | Approve above limit; edit costs, data, SAP |
| 3 | Execution team: Procurement exec (PO in SAP), Logistics coordinator (trucks in TMS), Warehouse manager (stock counts, transfers in WMS/SAP), Plant manager (reschedule in MES) | Human | Execute approved actions with own system rights | Approve plans; change other teams' actions |
| 3 | Coordinator agent | AI, reports to planner | Collect proposals; detect conflicts; run optimizer; build options A/B/C; explain | Approve, execute, write to SAP |
| 4 | Demand, Supplier Risk, Inventory, Logistics agents | AI, report to coordinator | Read own data slice; propose only | See other data; write; execute |
| 5 | Viewer (sales, customer service, analysts) | Human, lowest | View dashboards, approved plans, delivery dates | Run scenarios, see audit log, approve |

Totals: **9 human roles + 5 AI agents.**
Design points for judges: super admin cannot approve plans (separation of duties); AI agents have the
fewest permissions; SAP is read-only for OpenChAIn; all changes in SAP are made by people with their
own SAP access.

### How many humans are needed to run it
| Situation | People | Who |
|---|---|---|
| Run the system daily | 1 | Supply chain planner |
| Handle one disruption | 3 | Planner + Manager (high spend only) + Procurement exec |
| Execute a big disruption | up to 6 | + Logistics coordinator, Warehouse manager, Plant manager |
| Setup and maintenance | 2 part-time | SAP admin + Super admin |
| Oversight | 1 part-time | Auditor |
| Hackathon demo | 1 | A team member plays the planner |

No new hires: all roles already exist. Pitch line: "One planner runs OpenChAIn. Three people handle a
typical disruption, compared with six people in meetings for 2-3 days today."

---

## 11. Full workflow (10 steps, who does what)
| # | Actor | Step | Example time |
|---|---|---|---|
| 1 | System | Supplier feed reports S1 shut 7 days; ERP, WMS, TMS, MES data loaded | 9:00 |
| 2 | System | Data-quality check (e.g. Hosur stock 3 days stale) | 9:00 |
| 3 | AI | Supplier Risk agent: shortage ~4,900 coils; Nashik out Thu, Hosur Sat | 9:01 |
| 4 | AI | Demand, Inventory, Logistics agents propose actions | 9:02 |
| 5 | AI | Coordinator: conflicts, optimizer, options A/B/C with cost, fill rate, confidence, reasons | 9:05 |
| 6 | System | Simulator scores options vs reorder rules and optimization-only | 9:05 |
| 7 | Human | Planner verifies flagged data; approves, modifies (back to 5) or rejects | 9:30 |
| 8 | Human | Manager approves if over spend limit | 9:45 |
| 9 | Humans | Procurement books S2 (SAP), logistics books trucks (TMS), warehouse transfers (WMS), plant reschedules (MES) | 11:00 |
| 10 | System | Audit log; planner re-runs what-if ~30 min daily | Daily |

---

## 12. 30-second pitch
> "When a key supplier shuts down, companies react late and in silos, and that leads to stockouts,
> panic air freight and lost customers. OpenChAIn uses four AI agents to detect the disruption and
> propose actions, a coordinator with mathematical optimization to pick the best feasible plan, and a
> human planner to approve it. Tested on identical scenarios against reorder rules and
> optimization-only planning, it delivers near-optimal cost with higher fill rate than reorder rules,
> zero constraint violations, and explanations planners can trust. AI proposes, mathematics
> validates, humans decide."
