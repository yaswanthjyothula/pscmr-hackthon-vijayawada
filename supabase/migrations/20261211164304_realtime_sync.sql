-- OpenChAIn real-time sync tables: runs, execution tasks, and audit events.
-- Writes go through the FastAPI server (using SUPABASE_SECRET_KEY) so role checks,
-- MILP validation, and hash-chained audit logging remain enforced server-side.
-- Authenticated clients read and subscribe to live changes via Supabase Realtime.

create table if not exists public.runs (
  run_id      text primary key,
  status      text not null,
  stage       text not null default 'Queued',
  progress    double precision not null default 0,
  seed        integer not null,
  scenario_id text not null,
  scenario    jsonb,
  planner     text not null,
  role        text not null,
  revision    integer not null default 1,
  decision    jsonb,
  options     jsonb,
  recommended text,
  request     jsonb,
  result      jsonb,
  error       jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  finished_at timestamptz
);

comment on table public.runs is 'OpenChAIn disruption analysis runs, synced from FastAPI for persistence and Realtime updates.';

create table if not exists public.tasks (
  task_id    text primary key,
  run_id     text not null references public.runs (run_id) on delete cascade,
  option     text not null,
  team       text not null,
  what       text not null,
  start_day  integer not null,
  end_day    integer not null,
  qty        double precision not null default 0,
  cost       double precision not null default 0,
  status     text not null default 'OPEN' check (status in ('OPEN', 'IN_PROGRESS', 'DONE', 'BLOCKED')),
  created_by text not null,
  updated_by text,
  note       text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.tasks is 'OpenChAIn execution tasks created when a recovery plan is approved.';

create table if not exists public.audit_events (
  id          bigserial primary key,
  ts          timestamptz not null,
  planner     text not null,
  role        text not null default '',
  event       text not null,
  run_id      text,
  scenario    text,
  seed        integer,
  option_id   text,
  decision    text,
  reason      text,
  kpis        jsonb not null default '{}'::jsonb,
  config_hash text,
  data_hash   text,
  detail      jsonb not null default '{}'::jsonb,
  prev_hash   text not null,
  created_at  timestamptz not null default now()
);

comment on table public.audit_events is 'Append-only mirror of OpenChAIn audit events for persistence and Realtime.';

create index if not exists runs_created_at_idx on public.runs (created_at desc);
create index if not exists tasks_run_id_idx on public.tasks (run_id);
create index if not exists audit_events_run_id_idx on public.audit_events (run_id);
create index if not exists audit_events_ts_idx on public.audit_events (ts desc);

alter table public.runs enable row level security;
alter table public.tasks enable row level security;
alter table public.audit_events enable row level security;

revoke all on table public.runs from anon, authenticated;
revoke all on table public.tasks from anon, authenticated;
revoke all on table public.audit_events from anon, authenticated;

grant select on table public.runs to authenticated;
grant select on table public.tasks to authenticated;
grant select on table public.audit_events to authenticated;

drop policy if exists "Authenticated users read runs" on public.runs;
create policy "Authenticated users read runs"
  on public.runs for select to authenticated
  using (true);

drop policy if exists "Authenticated users read tasks" on public.tasks;
create policy "Authenticated users read tasks"
  on public.tasks for select to authenticated
  using (true);

drop policy if exists "Authenticated users read audit events" on public.audit_events;
create policy "Authenticated users read audit events"
  on public.audit_events for select to authenticated
  using (true);

drop trigger if exists runs_touch_updated_at on public.runs;
create trigger runs_touch_updated_at
  before update on public.runs
  for each row execute function private.touch_updated_at();

drop trigger if exists tasks_touch_updated_at on public.tasks;
create trigger tasks_touch_updated_at
  before update on public.tasks
  for each row execute function private.touch_updated_at();

-- Enable Supabase Realtime change streams on profiles, runs, tasks, and audit_events.
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'runs', 'tasks', 'audit_events'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
