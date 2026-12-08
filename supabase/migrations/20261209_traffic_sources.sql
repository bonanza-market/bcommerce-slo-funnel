-- Traffic sources: every visit and every buyer gets one source (Meta ads, Bonanza, Email, Search, Other, Direct),
-- the dashboard can filter everything by it, and funnel_metrics returns a per-source table.
-- Backward compatible: the new p_source argument is optional (null = all traffic).

-- Host of the page that sent the visitor ("android-app://com.google.android.gm/" -> "com.google.android.gm").
create or replace function public.ref_host(p_meta jsonb)
 returns text language sql immutable set search_path to '' as $function$
  select nullif(lower(split_part(split_part(split_part(coalesce(p_meta->>'ref', ''), '://', 2), '/', 1), ':', 1)), '')
$function$;

-- One source per visit, from its tags first and its referring site second.
create or replace function public.traffic_source(p_src text, p_med text, p_fbclid text, p_ref text)
 returns text language sql immutable set search_path to '' as $function$
  select case
    when lower(coalesce(p_med, '')) like '%email%'
      or lower(coalesce(p_src, '')) in ('email', 'ghl', 'gohighlevel', 'newsletter', 'klaviyo', 'mailchimp')
      or coalesce(p_ref, '') ~* '^(com\.google\.android\.gm|mail\.google\.com|outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|mail\.yahoo\.com|mail\.aol\.com)$'
      then 'email'
    when lower(coalesce(p_src, '')) in ('fb', 'ig', 'an', 'msg', 'th', 'facebook', 'instagram', 'meta', 'threads', 'messenger')
      or coalesce(p_fbclid, '') <> ''
      or coalesce(p_ref, '') ~* '(^|\.)(facebook|instagram)\.com$'
      then 'meta'
    when lower(coalesce(p_src, '')) like 'bonanza%' or coalesce(p_ref, '') ~* '(^|\.)bonanza\.com$' then 'bonanza'
    when lower(coalesce(p_src, '')) in ('google', 'bing', 'youtube', 'duckduckgo', 'yahoo')
      or coalesce(p_ref, '') ~* '(^|\.)(google|bing|duckduckgo|yahoo|youtube)\.[a-z.]+$'
      then 'search'
    when coalesce(p_src, '') <> '' then 'other'
    when coalesce(p_ref, '') <> '' and p_ref !~* '(^|\.)bcommerce360\.com$' then 'other'
    else 'direct'
  end
$function$;

-- Source of each visitor seen in the range, from the first page they ever opened.
create or replace function public.session_sources(p_from timestamptz, p_to timestamptz)
 returns table(session_id text, source text) language sql stable set search_path to 'public' as $function$
  select distinct on (e.session_id) e.session_id, traffic_source(e.utm_source, e.utm_medium, e.fbclid, ref_host(e.meta))
  from events e
  where e.name = 'page_view'
    and e.session_id in (select x.session_id from events x where x.created_at >= p_from and x.created_at < p_to)
  order by e.session_id, e.created_at
$function$;

-- Source of a buyer: the first page their browser opened, else the tags saved at checkout.
create or replace function public.customer_source(p_session text, p_src text, p_med text, p_fbclid text)
 returns text language sql stable set search_path to 'public' as $function$
  select coalesce(
    (select traffic_source(e.utm_source, e.utm_medium, e.fbclid, ref_host(e.meta)) from events e
      where e.session_id = p_session and e.name = 'page_view' order by e.created_at limit 1),
    traffic_source(p_src, p_med, p_fbclid, null))
$function$;

create index if not exists events_session_created on public.events (session_id, created_at);

drop function if exists public.srv_funnel_metrics(text, timestamptz, timestamptz, boolean);
drop function if exists public.srv_command_center(text, timestamptz, timestamptz, boolean);
drop function if exists public.funnel_metrics(timestamptz, timestamptz, boolean);
drop function if exists public.funnel_people(timestamptz, timestamptz, integer, boolean);
drop function if exists public.command_center(timestamptz, timestamptz, boolean);

create function public.funnel_metrics(p_from timestamptz, p_to timestamptz, p_live boolean default true, p_source text default null)
 returns jsonb language sql stable set search_path to 'public' as $function$
with ss as (select * from session_sources(p_from, p_to)),
ev_all as (
  select e.*, coalesce(ss.source, 'direct') as source from events e left join ss on ss.session_id = e.session_id
  where e.created_at >= p_from and e.created_at < p_to
),
ev as (select * from ev_all where p_source is null or source = p_source),
ord_all as (
  select o.*, c.utm_campaign, c.utm_content, customer_source(c.session_id, c.utm_source, c.utm_medium, c.fbclid) as source
  from orders o left join customers c on c.id = o.customer_id
  where o.livemode = p_live and o.created_at >= p_from and o.created_at < p_to
),
ord as (select * from ord_all where p_source is null or source = p_source),
steps as (
  select step,
         count(distinct session_id) filter (where name = 'page_view') as visitors,
         count(distinct session_id) filter (where name = 'checkout_start') as checkout_starts,
         count(distinct session_id) filter (where name = 'decline') as declines,
         count(distinct session_id) filter (where name = 'video_play') as video_plays
  from ev group by step
),
prod as (
  select product,
         count(distinct customer_id) filter (where kind = 'initial') as buyers,
         coalesce(sum(amount_cents) filter (where kind = 'initial'),0) as initial_cents,
         coalesce(sum(amount_cents) filter (where kind = 'renewal'),0) as renewal_cents,
         coalesce(sum(refunded_cents),0) as refunded_cents,
         count(*) filter (where refunded_cents > 0) as refunds
  from ord group by product
),
daily as (
  select d::date as day,
    (select count(distinct session_id) from ev where step='blueprint' and name='page_view'
       and (created_at at time zone 'America/Los_Angeles')::date = d::date) as visitors,
    (select count(*) from ord where product='blueprint' and kind='initial'
       and (created_at at time zone 'America/Los_Angeles')::date = d::date) as buyers,
    (select coalesce(sum(amount_cents - refunded_cents),0) from ord
       where (created_at at time zone 'America/Los_Angeles')::date = d::date) as net_cents
  from generate_series((p_from at time zone 'America/Los_Angeles')::date,
                       ((p_to - interval '1 second') at time zone 'America/Los_Angeles')::date,
                       interval '1 day') d
),
camp as (
  select coalesce(utm_campaign,'(none)') as campaign,
         count(distinct customer_id) filter (where product='blueprint' and kind='initial') as buyers,
         count(distinct customer_id) filter (where product='bcommerce' and kind='initial') as bcommerce,
         count(distinct customer_id) filter (where product='setup' and kind='initial') as setup,
         count(distinct customer_id) filter (where product='design' and kind='initial') as design,
         coalesce(sum(amount_cents - refunded_cents),0) as net_cents
  from ord group by 1
),
camp_visits as (
  select coalesce(utm_campaign,'(none)') as campaign, count(distinct session_id) as visitors
  from ev where step='blueprint' and name='page_view' group by 1
),
-- Per-source table: always over all traffic, so the sources can be compared side by side.
src_v as (
  select source,
         count(distinct session_id) filter (where step = 'blueprint' and name = 'page_view') as visitors,
         count(distinct session_id) filter (where name = 'checkout_start') as checkout_starts
  from ev_all group by 1
),
src_o as (
  select source,
         count(distinct customer_id) filter (where product='blueprint' and kind='initial') as buyers,
         count(distinct customer_id) filter (where product='bcommerce' and kind='initial') as bcommerce,
         count(distinct customer_id) filter (where product='setup' and kind='initial') as setup,
         count(distinct customer_id) filter (where product='design' and kind='initial') as design,
         coalesce(sum(amount_cents - refunded_cents),0) as net_cents
  from ord_all group by 1
)
select jsonb_build_object(
  'source', p_source,
  'steps', coalesce((select jsonb_object_agg(step, to_jsonb(steps) - 'step') from steps), '{}'::jsonb),
  'products', coalesce((select jsonb_object_agg(product, to_jsonb(prod) - 'product') from prod), '{}'::jsonb),
  'bookings', (select count(*) from bookings where created_at >= p_from and created_at < p_to),
  'daily', coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily), '[]'::jsonb),
  'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object('campaign', coalesce(c.campaign, v.campaign),
              'visitors', coalesce(v.visitors,0), 'buyers', coalesce(c.buyers,0),
              'bcommerce', coalesce(c.bcommerce,0), 'setup', coalesce(c.setup,0), 'design', coalesce(c.design,0),
              'net_cents', coalesce(c.net_cents,0)))
      from camp c full join camp_visits v on v.campaign = c.campaign), '[]'::jsonb),
  'sources', coalesce((
      select jsonb_agg(jsonb_build_object('source', coalesce(v.source, o.source),
              'visitors', coalesce(v.visitors,0), 'checkout_starts', coalesce(v.checkout_starts,0),
              'buyers', coalesce(o.buyers,0), 'bcommerce', coalesce(o.bcommerce,0), 'setup', coalesce(o.setup,0),
              'design', coalesce(o.design,0), 'net_cents', coalesce(o.net_cents,0)))
      from src_v v full join src_o o on o.source = v.source), '[]'::jsonb),
  'subscriptions', jsonb_build_object(
      'active', (select count(*) from subscriptions where status in ('active','trialing','past_due')),
      'mrr_cents', (select coalesce(sum(price_cents),0) from subscriptions where status in ('active','trialing')),
      'canceled_in_range', (select count(*) from subscriptions where canceled_at >= p_from and canceled_at < p_to))
);
$function$;

create function public.funnel_people(p_from timestamptz, p_to timestamptz, p_limit integer default 500, p_live boolean default true, p_source text default null)
 returns jsonb language sql stable set search_path to 'public' as $function$
  select coalesce(jsonb_agg(p order by p->>'created_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', c.id, 'created_at', c.created_at, 'name', c.name, 'email', c.email, 'phone', c.phone,
      'source', c.source, 'utm_source', c.utm_source, 'utm_campaign', c.utm_campaign, 'utm_content', c.utm_content,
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
    from (select c0.*, customer_source(c0.session_id, c0.utm_source, c0.utm_medium, c0.fbclid) as source
          from customers c0 where c0.created_at >= p_from and c0.created_at < p_to) c
    where p_source is null or c.source = p_source
    order by c.created_at desc
    limit least(greatest(coalesce(p_limit, 500), 1), 2000)
  ) x;
$function$;

create function public.command_center(p_from timestamptz, p_to timestamptz, p_live boolean default true, p_source text default null)
 returns jsonb language sql stable set search_path to 'public' as $function$
with ss as (select * from session_sources(p_from, p_to)),
ev as (
  select e.* from events e left join ss on ss.session_id = e.session_id
  where e.created_at >= p_from and e.created_at < p_to and (p_source is null or coalesce(ss.source, 'direct') = p_source)
),
ord as (
  select o.*, c.utm_term, c.utm_content from orders o left join customers c on c.id = o.customer_id
  where o.livemode = p_live and o.created_at >= p_from and o.created_at < p_to
    and (p_source is null or customer_source(c.session_id, c.utm_source, c.utm_medium, c.fbclid) = p_source)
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

create function public.srv_funnel_metrics(p_key text, p_from timestamptz, p_to timestamptz, p_live boolean default true, p_source text default null)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  perform private.check_key(p_key);
  return public.funnel_metrics(p_from, p_to, p_live, p_source)
      || jsonb_build_object('people', public.funnel_people(p_from, p_to, 500, p_live, p_source));
end $function$;

create function public.srv_command_center(p_key text, p_from timestamptz, p_to timestamptz, p_live boolean default true, p_source text default null)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  perform private.check_key(p_key);
  return public.command_center(p_from, p_to, p_live, p_source);
end $function$;

revoke all on function public.funnel_metrics(timestamptz, timestamptz, boolean, text) from public, anon, authenticated;
revoke all on function public.funnel_people(timestamptz, timestamptz, integer, boolean, text) from public, anon, authenticated;
revoke all on function public.command_center(timestamptz, timestamptz, boolean, text) from public, anon, authenticated;
revoke all on function public.session_sources(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.customer_source(text, text, text, text) from public, anon, authenticated;
grant execute on function public.funnel_metrics(timestamptz, timestamptz, boolean, text) to service_role;
grant execute on function public.funnel_people(timestamptz, timestamptz, integer, boolean, text) to service_role;
grant execute on function public.command_center(timestamptz, timestamptz, boolean, text) to service_role;
grant execute on function public.session_sources(timestamptz, timestamptz) to service_role;
grant execute on function public.customer_source(text, text, text, text) to service_role;
revoke all on function public.srv_funnel_metrics(text, timestamptz, timestamptz, boolean, text) from public;
revoke all on function public.srv_command_center(text, timestamptz, timestamptz, boolean, text) from public;
grant execute on function public.srv_funnel_metrics(text, timestamptz, timestamptz, boolean, text) to anon;
grant execute on function public.srv_command_center(text, timestamptz, timestamptz, boolean, text) to anon;
