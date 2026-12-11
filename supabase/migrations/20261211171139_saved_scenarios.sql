-- Shared What-If scenarios: replaces browser-only localStorage so planners and heads
-- can save, share, and replay custom disruption stress tests with Realtime sync.

create table if not exists public.saved_scenarios (
  id                  bigserial primary key,
  scenario_key        text not null unique,
  name                text not null,
  seed                integer not null default 42,
  params              jsonb not null,
  expedite_budget_inr double precision,
  fill_rate           double precision,
  extra_cost_inr      double precision,
  run_id              text references public.runs (run_id) on delete set null,
  created_by          text not null,
  created_by_id       uuid,
  role                text not null,
  created_at          timestamptz not null default now()
);

comment on table public.saved_scenarios is 'Shared OpenChAIn What-If scenario presets saved by planners for team replay and Realtime sync.';

create index if not exists saved_scenarios_created_at_idx on public.saved_scenarios (created_at desc);

alter table public.saved_scenarios enable row level security;

revoke all on table public.saved_scenarios from anon, authenticated;
grant select on table public.saved_scenarios to authenticated;

drop policy if exists "Planning and oversight roles read saved scenarios" on public.saved_scenarios;
create policy "Planning and oversight roles read saved scenarios"
  on public.saved_scenarios for select to authenticated
  using ((select private.my_role()) in ('Supply chain planner', 'Supply chain head', 'Super admin', 'Auditor'));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'saved_scenarios'
  ) then
    alter publication supabase_realtime add table public.saved_scenarios;
  end if;
end $$;
