-- Real social proof for the sales pages: the latest paid (not refunded) $47 Blueprint buyers' city only
-- (no names, no times), and how many real visitors had the page open in the last 10 minutes.
create or replace function public.social_proof(p_live boolean default true)
 returns jsonb language sql stable set search_path to 'public' as $function$
  select jsonb_build_object(
    'recent', coalesce((select jsonb_agg(jsonb_build_object('city', x.geo_city, 'region', x.geo_region, 'country', x.geo_country)) from (
        select c.geo_city, c.geo_region, c.geo_country from orders o join customers c on c.id = o.customer_id
        where o.livemode = p_live and o.kind = 'initial' and o.product = 'blueprint' and o.refunded_cents = 0
          and o.created_at > now() - interval '60 days' and coalesce(c.geo_city, '') <> ''
        order by o.created_at desc limit 8) x), '[]'::jsonb),
    'viewers', (select count(distinct session_id) from events where step = 'blueprint' and created_at > now() - interval '10 minutes')
  )
$function$;

create or replace function public.srv_social_proof(p_key text, p_live boolean default true)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  perform private.check_key(p_key);
  return public.social_proof(p_live);
end $function$;

revoke all on function public.social_proof(boolean) from public, anon, authenticated;
grant execute on function public.social_proof(boolean) to service_role;
revoke all on function public.srv_social_proof(text, boolean) from public;
grant execute on function public.srv_social_proof(text, boolean) to anon;
