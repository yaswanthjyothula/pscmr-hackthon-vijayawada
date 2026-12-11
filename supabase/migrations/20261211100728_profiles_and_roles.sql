-- OpenChAIn sign-in: one profile per Supabase Auth user, carrying the app role.
-- New accounts start as Viewer (least privilege). Only SAP admin / Super admin can change roles.

create schema if not exists private;

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '',
  role        text not null default 'Viewer' check (role in (
                'SAP admin', 'Super admin', 'Supply chain head', 'Auditor', 'Supply chain planner',
                'Execution – Procurement', 'Execution – Logistics', 'Execution – Warehouse', 'Execution – Plant',
                'Viewer')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.profiles is 'OpenChAIn user profile and role. Role changes only by SAP admin or Super admin.';

alter table public.profiles enable row level security;

-- Admin check lives in a schema the Data API does not expose; security definer avoids RLS recursion.
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('SAP admin', 'Super admin')
  );
$$;

revoke all on function private.is_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

-- Column-level privileges: clients may only ever change full_name and role (and RLS limits who).
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, role) on table public.profiles to authenticated;

create policy "Users read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "Admins read all profiles"
  on public.profiles for select to authenticated
  using ((select private.is_admin()));

create policy "Admins update profiles"
  on public.profiles for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- Keep updated_at current.
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function private.touch_updated_at();

-- Create the profile when someone signs up. Role is always Viewer; signup metadata cannot set it.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80));
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
