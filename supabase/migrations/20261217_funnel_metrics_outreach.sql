-- Outreach signups (/start, the team's $1 bCommerce page) get their own funnel: a customer whose checkout
-- started on /start. They are kept out of the Blueprint and Shopify numbers and reported as 'outreach_products'.
create or replace function public.funnel_metrics(p_from timestamp with time zone, p_to timestamp with time zone, p_live boolean DEFAULT true, p_source text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
with ss as (select * from session_sources(p_from, p_to)),
ev_all as (
  select e.*, coalesce(ss.source, 'direct') as source from events e left join ss on ss.session_id = e.session_id
  where e.created_at >= p_from and e.created_at < p_to
),
ev as (select * from ev_all where p_source is null or source = p_source),
shop_cust as (
  select distinct customer_id from orders
  where (product = 'blueprint' and amount_cents = 9700 and kind = 'initial')
     or product in ('mapping', 'teardown', 'setup_plan', 'premium_design', 'refresh')
),
ord_all as (
  select o.*, c.utm_campaign, c.utm_content, customer_source(c.session_id, c.utm_source, c.utm_medium, c.fbclid) as source,
         case when coalesce(c.landing_url, '') like '%/start%' then 'outreach'
              when sc.customer_id is not null then 'shopify' else 'blueprint' end as funnel
  from orders o left join customers c on c.id = o.customer_id left join shop_cust sc on sc.customer_id = o.customer_id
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
prod_f as (
  select funnel, product,
         count(distinct customer_id) filter (where kind = 'initial') as buyers,
         coalesce(sum(amount_cents) filter (where kind = 'initial'),0) as initial_cents,
         coalesce(sum(amount_cents) filter (where kind = 'renewal'),0) as renewal_cents,
         coalesce(sum(refunded_cents),0) as refunded_cents,
         count(*) filter (where refunded_cents > 0) as refunds
  from ord group by funnel, product
),
daily as (
  select d::date as day,
    (select count(distinct session_id) from ev where step='blueprint' and name='page_view'
       and (created_at at time zone 'America/Los_Angeles')::date = d::date) as visitors,
    (select count(*) from ord where product='blueprint' and kind='initial' and funnel='blueprint'
       and (created_at at time zone 'America/Los_Angeles')::date = d::date) as buyers,
    (select coalesce(sum(amount_cents - refunded_cents),0) from ord
       where (created_at at time zone 'America/Los_Angeles')::date = d::date) as net_cents
  from generate_series((p_from at time zone 'America/Los_Angeles')::date,
                       ((p_to - interval '1 second') at time zone 'America/Los_Angeles')::date,
                       interval '1 day') d
),
camp as (
  select coalesce(utm_campaign,'(none)') as campaign,
         count(distinct customer_id) filter (where product='blueprint' and kind='initial' and funnel='blueprint') as buyers,
         count(distinct customer_id) filter (where product='bcommerce' and kind='initial' and funnel='blueprint') as bcommerce,
         count(distinct customer_id) filter (where product='setup' and kind='initial' and funnel='blueprint') as setup,
         count(distinct customer_id) filter (where product='design' and kind='initial' and funnel='blueprint') as design,
         count(distinct customer_id) filter (where product='blueprint' and kind='initial' and funnel='shopify') as shopify_buyers,
         coalesce(sum(amount_cents - refunded_cents),0) as net_cents
  from ord group by 1
),
camp_visits as (
  select coalesce(utm_campaign,'(none)') as campaign, count(distinct session_id) as visitors
  from ev where step in ('blueprint', 'shopify') and name='page_view' group by 1
),
src_v as (
  select source,
         count(distinct session_id) filter (where step = 'blueprint' and name = 'page_view') as visitors,
         count(distinct session_id) filter (where name = 'checkout_start') as checkout_starts
  from ev_all group by 1
),
src_o as (
  select source,
         count(distinct customer_id) filter (where product='blueprint' and kind='initial' and funnel='blueprint') as buyers,
         count(distinct customer_id) filter (where product='bcommerce' and kind='initial' and funnel='blueprint') as bcommerce,
         count(distinct customer_id) filter (where product='setup' and kind='initial' and funnel='blueprint') as setup,
         count(distinct customer_id) filter (where product='design' and kind='initial' and funnel='blueprint') as design,
         coalesce(sum(amount_cents - refunded_cents),0) as net_cents
  from ord_all group by 1
)
select jsonb_build_object(
  'source', p_source,
  'steps', coalesce((select jsonb_object_agg(step, to_jsonb(steps) - 'step') from steps), '{}'::jsonb),
  'products', coalesce((select jsonb_object_agg(product, to_jsonb(p) - 'product' - 'funnel') from prod_f p where funnel = 'blueprint'), '{}'::jsonb),
  'shopify_products', coalesce((select jsonb_object_agg(product, to_jsonb(p) - 'product' - 'funnel') from prod_f p where funnel = 'shopify'), '{}'::jsonb),
  'outreach_products', coalesce((select jsonb_object_agg(product, to_jsonb(p) - 'product' - 'funnel') from prod_f p where funnel = 'outreach'), '{}'::jsonb),
  'bookings', (select count(*) from bookings where created_at >= p_from and created_at < p_to),
  'daily', coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily), '[]'::jsonb),
  'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object('campaign', coalesce(c.campaign, v.campaign),
              'visitors', coalesce(v.visitors,0), 'buyers', coalesce(c.buyers,0),
              'bcommerce', coalesce(c.bcommerce,0), 'setup', coalesce(c.setup,0), 'design', coalesce(c.design,0),
              'shopify_buyers', coalesce(c.shopify_buyers,0),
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
