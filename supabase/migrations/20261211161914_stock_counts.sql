-- Physical stock counts entered by warehouse and plant staff (Stock update page, CSV upload).
-- Writes go through the FastAPI server (SUPABASE_SECRET_KEY), which checks that each person only
-- updates the sites their role covers, validates the numbers and writes an audit event.
-- Signed-in users can read the counts and receive live changes through Realtime.
-- Append-only: a new count is a new row; the latest row per site and product is the current position.

create table if not exists public.stock_counts (
  id            bigserial primary key,
  count_id      text not null unique,
  batch_id      text not null,
  node_id       text not null,
  sku           text not null,
  counted       double precision not null check (counted >= 0),
  blocked       double precision not null default 0 check (blocked >= 0),
  on_hand       double precision not null check (on_hand >= 0),
  previous      double precision,
  counted_at    timestamptz not null,
  counted_by    text not null,
  counted_by_id uuid,
  role          text not null,
  source        text not null check (source in ('form', 'csv')),
  note          text,
  flags         text[] not null default '{}',
  created_at    timestamptz not null default now(),
  constraint stock_counts_blocked_le_counted check (blocked <= counted)
);

comment on table public.stock_counts is 'OpenChAIn physical stock counts (usable on hand = counted - blocked), append-only.';

create index if not exists stock_counts_node_sku_idx on public.stock_counts (node_id, sku, counted_at desc);
create index if not exists stock_counts_counted_at_idx on public.stock_counts (counted_at desc);

alter table public.stock_counts enable row level security;

revoke all on table public.stock_counts from anon, authenticated;
grant select on table public.stock_counts to authenticated;

drop policy if exists "Authenticated users read stock counts" on public.stock_counts;
create policy "Authenticated users read stock counts"
  on public.stock_counts for select to authenticated
  using (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'stock_counts'
  ) then
    alter publication supabase_realtime add table public.stock_counts;
  end if;
end $$;
