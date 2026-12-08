-- Buyer journey: one person's whole path (every page event of their session, their orders, GHL signals,
-- bookings) for the dashboard's click-to-open journey panel. Read-only; no table changes.
create or replace function public.customer_journey(p_customer text, p_live boolean default true)
 returns jsonb language sql stable set search_path to 'public' as $function$
  select jsonb_build_object(
    'customer', jsonb_build_object('id', c.id, 'created_at', c.created_at, 'name', c.name, 'email', c.email, 'phone', c.phone,
      'city', c.geo_city, 'region', c.geo_region, 'country', c.geo_country,
      'source', customer_source(c.session_id, c.utm_source, c.utm_medium, c.fbclid),
      'utm_source', c.utm_source, 'utm_campaign', c.utm_campaign, 'utm_term', c.utm_term, 'utm_content', c.utm_content,
      'landing_url', c.landing_url, 'user_agent', left(c.user_agent, 300)),
    'first_touch', (select jsonb_build_object('at', e.created_at, 'utm_source', e.utm_source, 'utm_campaign', e.utm_campaign,
        'utm_term', e.utm_term, 'utm_content', e.utm_content, 'ref', e.meta->>'ref', 'device', e.meta->>'device')
      from events e where e.session_id = c.session_id and e.name = 'page_view' order by e.created_at limit 1),
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.created_at, 'name', e.name, 'step', e.step, 'meta', e.meta,
        'utm_content', e.utm_content) order by e.created_at)
      from (select * from events e0 where c.session_id is not null and e0.session_id = c.session_id order by e0.created_at limit 1000) e), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('at', o.created_at, 'product', o.product, 'kind', o.kind,
        'amount_cents', o.amount_cents, 'refunded_cents', o.refunded_cents) order by o.created_at)
      from orders o where o.customer_id = c.id and o.livemode = p_live), '[]'::jsonb),
    'ghl', coalesce((select jsonb_agg(jsonb_build_object('at', g.created_at, 'event', g.event, 'ok', g.ok, 'status', g.status) order by g.created_at)
      from ghl_log g where g.customer_id = c.id), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('at', b.created_at, 'source', b.source) order by b.created_at)
      from bookings b where b.customer_id = c.id or (c.session_id is not null and b.session_id = c.session_id)), '[]'::jsonb),
    'subscription', (select jsonb_build_object('status', s.status, 'created_at', s.created_at, 'canceled_at', s.canceled_at)
      from subscriptions s where s.customer_id = c.id order by s.created_at desc limit 1)
  )
  from customers c where c.id = p_customer;
$function$;

create or replace function public.srv_customer_journey(p_key text, p_customer text, p_live boolean default true)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  perform private.check_key(p_key);
  return public.customer_journey(p_customer, p_live);
end $function$;

revoke all on function public.customer_journey(text, boolean) from public, anon, authenticated;
grant execute on function public.customer_journey(text, boolean) to service_role;
revoke all on function public.srv_customer_journey(text, text, boolean) from public;
grant execute on function public.srv_customer_journey(text, text, boolean) to anon;
