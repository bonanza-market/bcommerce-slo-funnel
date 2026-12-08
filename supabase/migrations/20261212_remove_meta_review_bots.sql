-- 500 automated sessions (Meta ad review) on 2026-12-08 17:00-19:00 UTC: every one opened checkout
-- 12-15s after landing, Meta reported 23 link clicks for the whole day. Copied to a backup table, then
-- removed from events. Undo: insert into public.events select * from public.events_removed_bots;
create table if not exists public.events_removed_bots (like public.events including all);
alter table public.events_removed_bots enable row level security;
with s as (
  select session_id from public.events where created_at >= '2026-12-08T08:00:00Z' and name='page_view' and step='blueprint' and utm_source='facebook'
  group by 1 having min(created_at) >= '2026-12-08T17:00:00Z' and min(created_at) < '2026-12-08T19:00:00Z'),
moved as (delete from public.events e where e.session_id in (select session_id from s)
  and not exists (select 1 from public.customers c where c.session_id = e.session_id) returning e.*)
insert into public.events_removed_bots select * from moved;
