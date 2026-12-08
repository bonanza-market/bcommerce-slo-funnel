-- Raw rows for the "More analysis" section of the Command Center. No maths here: the page does it all
-- in one metrics() function. Returns compact rows for one time window (the dashboard asks for the
-- chosen range plus the same number of days just before it).

create or replace function public.analysis_rows(p_from timestamptz, p_to timestamptz, p_live boolean default true)
 returns jsonb language sql stable set search_path to 'public' as $function$
with ev as (
  select e.created_at, e.session_id, e.name, e.step, e.meta from events e
  where e.created_at >= p_from and e.created_at < p_to
),
first_view as (
  -- Where each visitor came from and on what device: the first page they ever opened.
  select distinct on (e.session_id) e.session_id, e.utm_source, e.utm_medium, e.utm_campaign, e.utm_term, e.utm_content,
    traffic_source(e.utm_source, e.utm_medium, e.fbclid, ref_host(e.meta)) as source, e.meta->>'device' as device
  from events e
  where e.name = 'page_view' and e.session_id in (select session_id from ev)
  order by e.session_id, e.created_at
),
ord as (
  select o.id, o.created_at, o.customer_id, o.product, o.kind, o.amount_cents, o.refunded_cents, o.subscription_id,
    c.session_id, c.utm_source, c.utm_campaign, c.utm_term, c.utm_content,
    customer_source(c.session_id, c.utm_source, c.utm_medium, c.fbclid) as source,
    split_part(trim(coalesce(c.name, '')), ' ', 1) as first_name, c.geo_city as city, c.geo_region as region
  from orders o left join customers c on c.id = o.customer_id
  where o.created_at >= p_from and o.created_at < p_to and o.livemode = p_live
)
select jsonb_build_object(
  'events', coalesce((select jsonb_agg(jsonb_build_array(ev.created_at, ev.session_id, ev.name, ev.step,
      nullif(coalesce(ev.meta->>'video', ev.meta->>'offer', ''), ''), ev.meta->>'device') order by ev.created_at) from ev), '[]'),
  'sessions', coalesce((select jsonb_agg(jsonb_build_array(f.session_id, f.source, f.utm_source, f.utm_campaign, f.utm_term, f.utm_content, f.device)) from first_view f), '[]'),
  'orders', coalesce((select jsonb_agg(to_jsonb(ord) order by ord.created_at) from ord), '[]'),
  -- Every subscription ever started (status now), so "paying members" is a count of today, not of the range.
  'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'created_at', s.created_at, 'status', s.status,
      'price_cents', s.price_cents, 'canceled_at', s.canceled_at, 'customer_id', s.customer_id))
    from subscriptions s
    where exists (select 1 from orders o where o.subscription_id = s.id and o.livemode = p_live)), '[]')
)
$function$;

create or replace function public.srv_analysis_rows(p_key text, p_from timestamptz, p_to timestamptz, p_live boolean default true)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  perform private.check_key(p_key);
  return public.analysis_rows(p_from, p_to, p_live);
end $function$;

revoke all on function public.analysis_rows(timestamptz, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.analysis_rows(timestamptz, timestamptz, boolean) to service_role;
revoke all on function public.srv_analysis_rows(text, timestamptz, timestamptz, boolean) from public;
grant execute on function public.srv_analysis_rows(text, timestamptz, timestamptz, boolean) to anon;
