# OpenChAIn

Multi-agent disruption response for supply-chain planners. Hackathon proof of concept, track
"AI Agents for Resilient Supply Chain, Manufacturing".

**AI proposes, mathematics validates, humans decide.** When the critical supplier of the fictional
ceiling-fan maker VoltEdge Appliances shuts down for 7 days, four specialist agents propose recovery
actions, a coordinator resolves conflicts and a MILP builds three costed options (A lowest cost,
B highest service, C balanced). A planner approves, modifies or rejects; spend above the limit goes
to the supply chain head; approved plans become tasks. Nothing is written to any external system.

Business context: [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md). Requirements and design:
[docs/SRS_SDD.md](docs/SRS_SDD.md).

## Run it

Python 3.11+ and Node 18+.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
cd web; npm install; npm run build; cd ..
cd landing; npm install; npm run build; cd ..   # 3D landing page served at /
.venv\Scripts\python -m uvicorn api.server:app --port 8000
```

Open http://localhost:8000. For frontend development run `npm run dev` in `web/` (port 5173,
proxies `/api` to port 8000).

The LLM is optional. Set `LLM_API_KEY` to let Claude write the rationale text; without it, template
explanations are used and every number is identical either way. The key is read from the environment
only and is never stored or logged.

### Sign-in (optional, Supabase)

Copy `.env.example` to `.env` and set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (both are public values;
`.env` is git-ignored). With them set, the React app shows an email and password sign-in, every API call needs a
Supabase session, and each person's role is read from the `public.profiles` table, so the role picker is gone and
a browser cannot claim a role. Without them the app runs offline in demo mode with the role picker.

- Database setup: `supabase/migrations/20261211100728_profiles_and_roles.sql` (profiles table, row-level security,
  a trigger that gives every new account the Viewer role).
- Roles are changed by an SAP admin or Super admin on Administration > Users and roles. Promote the first admin
  once, in the Supabase SQL editor: `update public.profiles set role = 'Super admin' where email = '<you>';`
- In Supabase, Authentication > URL Configuration: set Site URL to `http://localhost:8000` (or your deployed URL)
  so email confirmation links come back to the app.
- Every sign-in is written to the audit log (`SIGNED_IN`).
- Demo staff (one account per role, same names as the demo people): add `SUPABASE_SECRET_KEY` to `.env`, then run
  `.venv\Scripts\python scripts\seed_accounts.py`. Passwords are generated on your machine, printed once and saved to
  the git-ignored `demo_accounts.local.csv`. The list lives in `supabase/seed_accounts.json`;
  `tests/test_seed_accounts.py` keeps it in sync with the roles in the server, the database and the frontend.

Other entry points:

| Command | What it does |
|---|---|
| `python run_scenario.py --scenario SC-1 --no-llm` | One run in the terminal: shortage, options, baselines, rationale |
| `python evaluate.py --seeds 20` | 3 methods x 5 scenarios x 20 seeds -> `results/results.csv`, `results/summary.json` |
| `python -m pytest -q` | Acceptance tests T-01 to T-14 (no API key needed) |
| `.venv\Scripts\python -m streamlit run app.py` | Streamlit front end (port 8501) over the same pipeline: Overview, Agents, Plan options, Compare, Data quality, Audit; dark mode in the sidebar |

### Design system

Both front ends use one palette: charcoal for human actions, teal for anything produced by AI, warm greys for
surfaces, and status colours only for meaning (red = disruption, stockout, violation or Reject; amber = data
warning or low confidence; green = success; plum = info). There is no blue. Streamlit tokens live only in
`src/ui/theme.py` (plus the Plotly template `openchain`), with CSS in `src/ui/styles.py` and components in
`src/ui/components.py`. React tokens live in `web/src/styles/openchain.css`. Status is never shown by colour alone:
every pill, KPI status and chart series also has text, a dot, a label or a dash pattern.

## How it is built

```
config.yaml            every tunable number (network, costs, targets, limits)
src/data/              seeded generator, loader, 8 data-quality rules
src/tools/             deterministic tools the agents call (shortage, options, lanes, stock)
src/agents/            demand, supplier risk, inventory, logistics agents + LLM client
src/coordinator/       conflicts CF-1..CF-5, MILP, validator, explainer + number-checker
src/baselines/         reorder rule (s, S) and optimization-only (perfect foresight)
src/sim/               daily simulator and KPIs, shared by every method
src/governance/        append-only, SHA-256 hash-chained audit log
api/server.py          FastAPI: runs, decisions, head approval, modify, tasks, audit
web/                   React + Vite UI built from the OpenChAIn design
```

Order of work per run: data checks -> shortage sizing -> Demand agent -> Supplier Risk, Inventory and
Logistics agents in parallel -> coordinator (conflicts, MILP options, validation, simulation,
explanation) -> planner decision.

## Decisions that differ from the handoff

| Handoff | Here | Why |
|---|---|---|
| Streamlit UI | FastAPI + React, plus a Streamlit app (`app.py`) | React was chosen at kickoff for the multi-page design and role-based views; the Streamlit app is a second, planner-only front end over the same pipeline |
| HiGHS solver | HiGHS when it loads, else CBC (bundled with PuLP) | Windows Smart App Control blocks the HiGHS DLL on the dev machine; same model, same gap and time limit |
| pandas | csv + numpy | Same DLL policy; nothing needed pandas |
| LLM temperature 0 | not sent | Current Claude models reject sampling parameters; determinism comes from low effort, a strict JSON schema, the response cache and the number-checker |
| Option rule A = min cost, C = cost cap | Spend-based rule when the cost rule is degenerate | Backorder penalties make the min-cost plan also the min-backlog plan, so A = B = C. Then A = min cost with added spend <= planner limit, B = min backlog, C = min backlog with spend <= A + 0.6 (B - A). The UI states which rule was used |
| Recovery = backlog 0 for 3 days | backlog 0 from some day to the end of the horizon (at least 3 days) | A brief zero before stock runs out is not a recovery |

## Results (20 seeds, OpenChAIn scored on option C)

| Scenario | Method | Fill rate | Key-account fill | Backorders (unit-days) | Landed cost (₹ lakh) | Stability |
|---|---|---|---|---|---|---|
| SC-0 normal | Reorder rule | 78.9% | 87.9% | 27,889 | 313.1 | 0.97 |
| | Optimization only | 100% | 100% | 0 | 255.5 | 0.96 |
| | OpenChAIn | 100% | 100% | 0 | 255.5 | 0.97 |
| SC-1 S1 shut 7 days | Reorder rule | 49.0% | 63.8% | 219,047 | 480.7 | 0.92 |
| | Optimization only | 100% | 100% | 0 | 259.7 | 0.96 |
| | OpenChAIn | 70.6% | 100% | 31,174 | 282.2 | 0.96 |
| SC-2 + demand x1.2 | Reorder rule | 43.7% | 58.1% | 305,552 | 585.4 | 0.91 |
| | Optimization only | 90.3% | 100% | 7,516 | 293.2 | 0.93 |
| | OpenChAIn | 65.4% | 100% | 79,487 | 337.4 | 0.96 |
| SC-3 + S2 at 50% | Reorder rule | 42.7% | 54.3% | 280,716 | 529.8 | 0.83 |
| | Optimization only | 100% | 100% | 0 | 259.8 | 0.92 |
| | OpenChAIn | 68.3% | 100% | 39,935 | 287.8 | 0.96 |
| SC-4 + bad data | Reorder rule | 48.0% | 63.2% | 228,855 | 492.0 | 0.91 |
| | Optimization only | 56.0% | 97.3% | 41,938 | 291.3 | 0.96 |
| | OpenChAIn | 66.4% | 97.6% | 39,794 | 293.0 | 0.94 |

Zero constraint violations everywhere. OpenChAIn takes about 2 s per run to reach its options. In
the disrupted scenarios only optimization-only clears its backlog within the 42 days, and not in SC-4.
In SC-4, optimization-only trusts the bad data and falls below OpenChAIn, which flags it and plans
around it. Full numbers: `results/summary.json`.

## Reading the results

- Optimization-only knows the whole disruption from day 0 and can activate the alternate supplier
  before the alert, so it is an upper bound. OpenChAIn plans only from the alert.
- The reorder rule struggles even in SC-0: S1's 900 coils/day are below festival demand and the rule
  never uses the backup supplier, express lanes or transfers, as the handoff specifies.
- Effort figures (128 h vs 9 h per disruption) come from an assumption-based model in `config.yaml`
  and are labelled as estimates everywhere they appear.

## Stock counts (Stock update page)

Warehouse staff count the distribution centres and plant staff count the plants (Super admin and SAP admin can
correct any site). Each count records counted and blocked units; usable stock is counted minus blocked. Counts are
checked before saving: whole numbers only, blocked no more than counted, within the storage limit, and only for the
person's own sites (the server takes the role from the session, not the browser). One bad row rejects the whole
submission or CSV file. Counts are append-only in `logs/stock_counts.jsonl`, mirrored to the Supabase table
`stock_counts` (`supabase/migrations/20261211161914_stock_counts.sql`), and every save is an audit event.

A planner run with "Stock counts on" freezes the latest counts when it starts and plans from them. The run stores
the snapshot (`runs/<id>/stock_snapshot.json`) and its data hash covers it, so the plan stays traceable. A count
older than the stale limit raises DQ-06 and lowers agent confidence; a large change raises DQ-09 for the planner.
Without counts, or with the switch off, runs use the generated inventory as before, so evaluation is unchanged.

## Governance

- The LLM never computes numbers; tools and the solver do. A number-checker rejects any figure in
  LLM text that does not match tool output, and the system falls back to templates.
- Agents only propose. Only a human planner (or the head, above the spend limit) approves.
- Every run, decision, modification and task update is logged with config and data hashes.
- Same seed + config gives identical data, plans and KPIs.

## Going live with real users

1. In `.env` on the server set `OPENCHAIN_ENV=production`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and
   `SUPABASE_SECRET_KEY`. The API refuses to start in production without them, and the Streamlit app refuses to run at all.
2. Supabase dashboard → Authentication: turn **off** "Allow new users to sign up" (people join by invitation from
   Admin → Users), turn **on** leaked-password protection, and add `https://<your-domain>/reset-password` to the
   allowed redirect URLs.
3. Apply every file in `supabase/migrations/` in order.
4. Build `web/` and `landing/`, then `docker build -t openchain .` and run it behind HTTPS with a volume for `/app/state`.
5. Point monitoring at `GET /api/health/ready`; it returns 503 if sign-in, the database, the audit chain or the audit
   outbox needs attention.
6. Back up the Supabase database (daily) and the `/app/state` volume.
