-- Command Center + CRO page: GHL delivery log, CRO change log, per ad set / ad funnel numbers,
-- subscription list. Additive only: no existing table or column changes.

create table if not exists public.ghl_log (
  id text primary key default gen_random_uuid()::text,
  created_at timestamptz not null default now(),
  customer_id text,
  event text not null,
  ok boolean not null default false,
  status integer,
  payload jsonb not null default '{}'::jsonb,
  resend_of text
);
create index if not exists ghl_log_customer on public.ghl_log (customer_id, created_at desc);
alter table public.ghl_log enable row level security;

create table if not exists public.cro_changes (
  id text primary key default gen_random_uuid()::text,
  created_at timestamptz not null default now(),
  live_on date not null,
  page text not null,
  change text not null,
  why text,
  result text
);
alter table public.cro_changes enable row level security;

-- Let the srv_* gateway reach the two new tables.
create or replace function private.check_table(p_table text)
 returns void language plpgsql immutable set search_path to '' as $function$
begin
  if p_table not in ('events','customers','orders','subscriptions','bookings','webhook_events','ghl_log','cro_changes') then
    raise exception 'table not allowed' using errcode = '42501';
  end if;
end $function$;

-- Signups: same as before plus the customer id and every GHL delivery for that person.
create or replace function public.funnel_people(p_from timestamptz, p_to timestamptz, p_limit integer default 500, p_live boolean default true)
 returns jsonb language sql stable set search_path to 'public' as $function$
  select coalesce(jsonb_agg(p order by p->>'created_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', c.id, 'created_at', c.created_at, 'name', c.name, 'email', c.email, 'phone', c.phone,
      'utm_source', c.utm_source, 'utm_campaign', c.utm_campaign, 'utm_content', c.utm_content,
      'city', c.geo_city, 'region', c.geo_region, 'country', c.geo_country,
      'products', coalesce((select jsonb_agg(o.product order by o.created_at) from orders o
                            where o.livemode = p_live and o.customer_id = c.id and o.kind = 'initial'), '[]'::jsonb),
      'paid_cents', coalesce((select sum(o.amount_cents - o.refunded_cents) from orders o where o.livemode = p_live and o.customer_id = c.id), 0),
      'refunded', exists (select 1 from orders o where o.livemode = p_live and o.customer_id = c.id and o.refunded_cents > 0),
      'subscription', (select s.status from subscriptions s where s.customer_id = c.id order by s.created_at desc limit 1),
      'booked', exists (select 1 from bookings b where b.customer_id = c.id or (c.session_id is not null and b.session_id = c.session_id)),
      'ghl', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'event', g.event, 'ok', g.ok, 'status', g.status, 'at', g.created_at) order by g.created_at)
                       from ghl_log g where g.customer_id = c.id), '[]'::jsonb)
    ) as p
    from customers c
    where c.created_at >= p_from and c.created_at < p_to
    order by c.created_at desc
    limit least(greatest(coalesce(p_limit, 500), 1), 2000)
  ) x;
$function$;

-- Extra numbers for the Command Center and CRO page.
create or replace function public.command_center(p_from timestamptz, p_to timestamptz, p_live boolean default true)
 returns jsonb language sql stable set search_path to 'public' as $function$
with ev as (select * from events where created_at >= p_from and created_at < p_to),
ord as (
  select o.*, c.utm_term, c.utm_content from orders o left join customers c on c.id = o.customer_id
  where o.livemode = p_live and o.created_at >= p_from and o.created_at < p_to
),
by_key as (
  select k.lvl, k.key,
    count(distinct e.session_id) filter (where e.step = 'blueprint' and e.name = 'page_view') as visitors,
    count(distinct e.session_id) filter (where e.name = 'checkout_start') as checkout_starts
  from ev e cross join lateral (values ('adset', e.utm_term), ('ad', e.utm_content)) k(lvl, key)
  where k.key is not null group by 1, 2
),
buy_key as (
  select k.lvl, k.key,
    count(distinct o.customer_id) filter (where o.product = 'blueprint' and o.kind = 'initial') as buyers,
    count(distinct o.customer_id) filter (where o.product = 'bcommerce' and o.kind = 'initial') as bcommerce,
    count(distinct o.customer_id) filter (where o.product = 'setup' and o.kind = 'initial') as setup,
    count(distinct o.customer_id) filter (where o.product = 'design' and o.kind = 'initial') as design,
    coalesce(sum(o.amount_cents - o.refunded_cents) filter (where o.kind = 'initial'), 0) as net_cents
  from ord o cross join lateral (values ('adset', o.utm_term), ('ad', o.utm_content)) k(lvl, key)
  where k.key is not null group by 1, 2
),
keys as (
  select coalesce(v.lvl, b.lvl) as lvl, jsonb_build_object('key', coalesce(v.key, b.key),
    'visitors', coalesce(v.visitors, 0), 'checkout_starts', coalesce(v.checkout_starts, 0),
    'buyers', coalesce(b.buyers, 0), 'bcommerce', coalesce(b.bcommerce, 0), 'setup', coalesce(b.setup, 0),
    'design', coalesce(b.design, 0), 'net_cents', coalesce(b.net_cents, 0)) as j
  from by_key v full join buy_key b on b.lvl = v.lvl and b.key = v.key
),
subs as (
  select s.id, s.status, s.price_cents, s.created_at, s.canceled_at, c.name, c.email
  from subscriptions s left join customers c on c.id = s.customer_id
)
select jsonb_build_object(
  'adsets', coalesce((select jsonb_agg(j) from keys where lvl = 'adset'), '[]'::jsonb),
  'ads', coalesce((select jsonb_agg(j) from keys where lvl = 'ad'), '[]'::jsonb),
  'payment_errors', (select count(distinct session_id) from ev where name = 'payment_error'),
  'subscriptions', jsonb_build_object(
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from subs group by 1) x), '{}'::jsonb),
    'new_in_range', (select count(*) from subs where created_at >= p_from and created_at < p_to),
    'canceled_in_range', (select count(*) from subs where canceled_at >= p_from and canceled_at < p_to),
    'mrr_cents', (select coalesce(sum(price_cents), 0) from subs where status in ('active', 'trialing')),
    'list', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'email', email, 'status', status, 'price_cents', price_cents,
                       'created_at', created_at, 'canceled_at', canceled_at) order by created_at desc) from (select * from subs order by created_at desc limit 200) x), '[]'::jsonb)),
  'ghl', jsonb_build_object(
    'sent', (select count(*) from ghl_log where created_at >= p_from and created_at < p_to and ok),
    'failed', (select count(*) from ghl_log where created_at >= p_from and created_at < p_to and not ok)),
  'changes', coalesce((select jsonb_agg(to_jsonb(c) order by c.live_on desc, c.created_at desc) from cro_changes c), '[]'::jsonb)
);
$function$;

create or replace function public.srv_command_center(p_key text, p_from timestamptz, p_to timestamptz, p_live boolean default true)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  perform private.check_key(p_key);
  return public.command_center(p_from, p_to, p_live);
end $function$;

revoke all on function public.command_center(timestamptz, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.command_center(timestamptz, timestamptz, boolean) to service_role;
revoke all on function public.srv_command_center(text, timestamptz, timestamptz, boolean) from public;
grant execute on function public.srv_command_center(text, timestamptz, timestamptz, boolean) to anon;
