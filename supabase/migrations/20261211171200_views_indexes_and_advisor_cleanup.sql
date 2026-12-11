-- Reporting views (security_invoker = true), composite query indexes, and RLS policy cleanup.

-- 1. Consolidate public.profiles SELECT policies into a single permissive policy (fixes advisor 0006).
drop policy if exists "Users read their own profile" on public.profiles;
drop policy if exists "Admins read all profiles" on public.profiles;
drop policy if exists "Users read own profile or admins read all" on public.profiles;
create policy "Users read own profile or admins read all"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id or (select private.is_admin()));

-- 2. Composite indexes aligned with Control Tower, Approvals, Tasks, and Audit queries.
create index if not exists runs_status_created_idx on public.runs (status, created_at desc);
create index if not exists tasks_status_team_idx on public.tasks (status, team);
create index if not exists audit_events_run_id_id_idx on public.audit_events (run_id, id desc);
create index if not exists saved_scenarios_run_id_idx on public.saved_scenarios (run_id);

-- 3. Latest physical stock count per site & SKU (respects caller RLS via security_invoker).
create or replace view public.latest_stock_positions
with (security_invoker = true) as
select distinct on (sc.node_id, sc.sku)
  sc.count_id,
  sc.batch_id,
  sc.node_id,
  sc.sku,
  sc.counted,
  sc.blocked,
  sc.on_hand,
  sc.previous,
  sc.counted_at,
  sc.counted_by,
  sc.role,
  sc.source,
  sc.note,
  sc.flags
from public.stock_counts sc
order by sc.node_id, sc.sku, sc.counted_at desc, sc.id desc;

comment on view public.latest_stock_positions is 'Latest physical stock count per site and SKU (security_invoker = true).';

-- 4. Run summary paired with execution task completion counts.
create or replace view public.run_overview
with (security_invoker = true) as
select
  r.run_id,
  r.status,
  r.stage,
  r.progress,
  r.seed,
  r.scenario_id,
  r.scenario ->> 'name' as scenario_name,
  r.planner,
  r.role,
  r.revision,
  r.recommended,
  r.decision ->> 'option' as decided_option,
  r.decision ->> 'status' as decision_status,
  count(t.task_id)::integer as total_tasks,
  count(t.task_id) filter (where t.status = 'OPEN')::integer as open_tasks,
  count(t.task_id) filter (where t.status = 'IN_PROGRESS')::integer as in_progress_tasks,
  count(t.task_id) filter (where t.status = 'DONE')::integer as done_tasks,
  count(t.task_id) filter (where t.status = 'BLOCKED')::integer as blocked_tasks,
  r.created_at,
  r.finished_at
from public.runs r
left join public.tasks t on t.run_id = r.run_id
group by r.run_id;

comment on view public.run_overview is 'OpenChAIn run status with execution task rollup (security_invoker = true).';

revoke all on public.latest_stock_positions from anon, authenticated;
grant select on public.latest_stock_positions to authenticated;

revoke all on public.run_overview from anon, authenticated;
grant select on public.run_overview to authenticated;
