-- Hardening for real users.
-- 1. Deactivation: profiles.active. A deactivated person is refused by the API and reads nothing.
-- 2. Read access follows the role matrix in the database too, not only in the browser and the API:
--      runs             everyone active and signed in (each role has a dashboard built on runs)
--      tasks            planner, head, super admin, execution teams
--      stock_counts     planner, head, super admin, execution teams, SAP admin
--      audit_events     planner, head, super admin, auditor, SAP admin
-- 3. Role changes: nobody can change their own role, and the last active Super admin cannot be
--    demoted or deactivated (the system would have nobody left to manage roles).
-- 4. Remove public EXECUTE on public.rls_auto_enable() (flagged by the Supabase security advisor).

alter table public.profiles add column if not exists active boolean not null default true;
grant update (active) on table public.profiles to authenticated;

create or replace function private.my_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid()) and active;
$$;
revoke all on function private.my_role() from public, anon;
grant execute on function private.my_role() to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and active and role in ('SAP admin', 'Super admin')
  );
$$;

drop policy if exists "Authenticated users read runs" on public.runs;
create policy "Active users read runs" on public.runs for select to authenticated
  using ((select private.my_role()) is not null);

drop policy if exists "Authenticated users read tasks" on public.tasks;
create policy "Planning and execution roles read tasks" on public.tasks for select to authenticated
  using ((select private.my_role()) in ('Supply chain planner', 'Supply chain head', 'Super admin',
    'Execution – Procurement', 'Execution – Logistics', 'Execution – Warehouse', 'Execution – Plant'));

drop policy if exists "Authenticated users read stock counts" on public.stock_counts;
create policy "Planning, execution and SAP roles read stock counts" on public.stock_counts for select to authenticated
  using ((select private.my_role()) in ('Supply chain planner', 'Supply chain head', 'Super admin', 'SAP admin',
    'Execution – Procurement', 'Execution – Logistics', 'Execution – Warehouse', 'Execution – Plant'));

drop policy if exists "Authenticated users read audit events" on public.audit_events;
create policy "Oversight roles read audit events" on public.audit_events for select to authenticated
  using ((select private.my_role()) in ('Supply chain planner', 'Supply chain head', 'Super admin', 'Auditor', 'SAP admin'));

create or replace function private.guard_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- the server (service role) and SQL run by the owner have no auth.uid(); people always do
  if (select auth.uid()) is not null and new.id = (select auth.uid())
     and (new.role is distinct from old.role or new.active is distinct from old.active) then
    raise exception 'You cannot change your own role or deactivate yourself';
  end if;
  if old.role = 'Super admin' and old.active
     and (new.role <> 'Super admin' or not new.active)
     and (select count(*) from public.profiles where role = 'Super admin' and active and id <> old.id) = 0 then
    raise exception 'This is the last active Super admin; make someone else Super admin first';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_profile_change() from public, anon, authenticated;

drop trigger if exists profiles_guard_change on public.profiles;
create trigger profiles_guard_change
  before update on public.profiles
  for each row execute function private.guard_profile_change();

do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- 5. Append-only for real: audit events and stock counts can never be edited or deleted, not even
--    with the secret key (triggers run for every role). Corrections are new rows.
create or replace function private.forbid_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only: rows cannot be changed or deleted', tg_table_name;
end;
$$;
revoke all on function private.forbid_change() from public, anon, authenticated;

drop trigger if exists audit_events_append_only on public.audit_events;
create trigger audit_events_append_only
  before update or delete on public.audit_events
  for each row execute function private.forbid_change();

drop trigger if exists stock_counts_append_only on public.stock_counts;
create trigger stock_counts_append_only
  before update or delete on public.stock_counts
  for each row execute function private.forbid_change();
