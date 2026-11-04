You are building a self-liquidating-offer (SLO) sales funnel plus a CEO/CRO dashboard for a client. The framework is already proven on another client (bCommerce360, repo `bonanza-market/bcommerce-slo-funnel`); reuse its architecture exactly and change only the client variables below.

If you can access the template repo `github.com/bonanza-market/bcommerce-slo-funnel`, clone it and adapt it (fastest, already tested). If you cannot, rebuild it from the spec in this prompt. Never copy the template's secrets, IDs or copy text into the new client's project.

======================================================================
CLIENT VARIABLES (fill in; ask me for anything left blank before building)
======================================================================
Brand / client name:            ________
Logo file:                      (I will upload; transparent PNG/WebP preferred)
Brand colours + fonts:          ________ (or "copy from design reference")
Design reference:               (HTML or screenshots I will upload)
Support email shown on pages:   ________
Domain + subdomain:             ________ (e.g. slo.example.com)  DNS host: ________ (GoDaddy, Cloudflare…)
Dashboard timezone:             ________ (use the Meta ad account's timezone)

OFFERS, in funnel order (one line each):
  Step 1 (front end, has checkout form): name ____  price $____ one-time   page path /____
  Step 2 (one-click upsell):             name ____  price $____ [one-time | subscription: $__/mo for __ months then $__/mo]  page /____
  Step 3 (one-click upsell):             name ____  price $____ ...                          page /____
  (add/remove steps as needed)
  Skip rules: ________ (e.g. "if step 2 declined, skip step 3")
  After last step: /thank-you   Extra steps (calendar, intake form): ________ or "none"

Videos per page:                ________ (YouTube/Vimeo URL, or Google Drive file shared "Anyone with the link: Viewer")
Page copy:                      ________ (old pages as PDF/screenshots, or "write from the offer")

Stripe:     account ID ____  test keys: sk_test / pk_test (I will add them in Vercel or paste them)
Meta:       Pixel ID ____  Conversions API token (Events Manager → Settings → Generate token) ____
            Ad account ID act_____  token with ads_read (for spend) ____
            Campaign name filter for the dashboard: "____" (only campaigns whose name contains this count)
CRM:        GHL (or other) Inbound Webhook URL ____ (optional; funnel works without it)
Hosting:    Vercel team ____   Supabase project ____ (region ____)   GitHub org/repo ____
Kill/scale rules (defaults below unless I change them).

======================================================================
HOW TO WORK
======================================================================
1. First do a READ-ONLY check of every connection (Stripe account, Meta pixel/ad account/page, CRM, Supabase, Vercel, Drive) and report what each one sees. Do not build anything yet.
2. Point out any conflicts (prices on old pages vs. what I told you, renewal amounts, step order) and ask before building.
3. Never ask me to paste secrets into chat if you can set them yourself through a connector; store secrets only as Vercel env vars marked Sensitive. Remind me to rotate any token that was pasted in chat.
4. Build, test (unit + real end-to-end test order), deploy, then clean up the test data.
5. Keep answers short. When something needs me (DNS record, GitHub app install, keys), give exact click-by-click steps.

======================================================================
ARCHITECTURE (keep identical)
======================================================================
- Zero npm dependencies. Static pages in `public/`, Vercel Functions in `api/` using Web-standard `export async function POST(request)`. Shared code in `api/_lib/`. `vercel.json`: cleanUrls, `/` → front-end page redirect, no-store on /api and /admin. Node 22. Functions region next to Supabase.
- Stripe via REST `fetch` with `Stripe-Version: 2024-06-20` pinned. Prices for subscriptions created on first use by `lookup_key` (no dashboard setup).
- Supabase via PostgREST. The Supabase connector only exposes the public key, so use the KEY-GATED GATEWAY:
  tables have RLS on with no policies; SECURITY DEFINER functions `srv_insert(p_key,p_table,p_rows,p_mode plain|ignore|merge)`, `srv_update(p_key,p_table,p_id,p_patch)`, `srv_select(p_key,p_table,p_filters,p_limit)`, `srv_funnel_metrics(p_key,from,to)` check `sha256(p_key)` against `private.server_keys` and a table allowlist; server calls them with the anon key + `SUPABASE_GATEWAY_KEY`. Revoke from `authenticated`. Support direct mode too if `SUPABASE_SERVICE_ROLE_KEY` is set.
- Tables: events (session, step, name, utm_*, fbclid, meta), customers (Stripe id, email, name, phone, session, utm_*, fbc, fbp, ip, ua, landing_url, geo_city/region/zip/country), orders (Stripe PI or invoice id, customer, product, kind initial|renewal, amount, refunded, subscription), subscriptions, webhook_events.
- SQL `funnel_metrics(from,to)` returns steps (unique visitors / checkout starts / declines / video plays per step), products (buyers, initial, renewal, refunded cents), daily series bucketed in the client timezone, campaigns (by utm_campaign), subscriptions (active, MRR, canceled). `funnel_people(from,to)` returns every signup with products bought, paid, subscription status, campaign, location.

FUNNEL BEHAVIOUR
- Front-end page: offer card shows benefits + price + ONE button. The checkout form (name, email, phone, Stripe Payment Element, card only) lives in a DIALOG that opens on any buy button (bottom sheet on phones, Esc/×/backdrop closes, cannot close mid-payment, focus trap). Load Stripe.js in the background after page load; mount Elements on first open. PaymentIntent with `setup_future_usage=off_session`; after success save the card as the customer's default and return a signed HMAC token (`FUNNEL_SECRET`, 72 h) for upsells.
- Upsells are one-click: off-session PaymentIntent (one-time) or Subscription (`payment_behavior=allow_incomplete`) + Subscription Schedule for intro pricing (phase 1 intro price × N months, phase 2 renewal price, end_behavior release). Handle 3-D Secure (return client secret → `stripe.handleNextAction` → confirm call). Guard against double charges (check existing order first; idempotency keys with a per-page nonce). Cancel incomplete subscriptions on decline.
- Recording an order is idempotent (insert-ignore by Stripe id); only the first writer fires Meta CAPI + CRM webhook. Both the browser path and the webhook call it.
- Stripe webhook (5 events only: payment_intent.succeeded, invoice.paid, charge.refunded, customer.subscription.updated, customer.subscription.deleted). Verify signature manually (HMAC, 5-min tolerance). RE-FETCH invoices and charges via the API at the pinned version before reading them (newer webhook API versions moved `invoice.subscription` and `charge.invoice`). Skip events already in webhook_events; return 500 on failure so Stripe retries.
- Renewal-schedule race: the upsell request and the invoice.paid webhook can both try to create the schedule; on error wait and re-read the subscription, adopt the existing schedule.
- Upsell pages redirect to the front end without an order token; `?preview=1` shows them for review.
- Status/error messages must go to a status element that Stripe's mount does NOT replace (this bug hid all payment errors once).
- Drive videos: embed `https://drive.google.com/file/d/ID/preview` directly (Drive needs its own click); count a play when the window blurs onto the iframe. Recommend YouTube/Vimeo before scaling ad spend.

TRACKING (maximum match quality)
- Meta Pixel + Conversions API for every event with the SAME event_id (dedup): PageView `pv-<pageId>`, ViewContent `vc-<pageId>` on offer pages, InitiateCheckout `ic-<session>` when the checkout dialog opens, Purchase = Stripe order id (one per offer, content_ids, value, order_id), Subscribe `sub-<orderId>` for subscriptions. Renewals are not sent as ad conversions.
- Server user_data: sha256 email, phone in international digits using the visitor's country (local leading 0 → country code; 10-digit US → 1), first/last name, city/state/zip/country from Vercel `x-vercel-ip-*` headers, external_id = [sha256(session id), sha256(Stripe customer)], fbp, fbc (built from fbclid), IP, user agent.
- Browser: `fbq('init', pixel, {external_id: session, ...hashed matching returned after checkout})`. Page-view beacon waits up to 1.5 s for `_fbp`.
- UTMs + fbclid captured on landing (last campaign touch wins) and stored on the customer. Ad URL params: `utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}`.
- CRM: one POST per event to the Inbound Webhook (`checkout_started`, `purchase`, `renewal`, `refund`, `subscription_canceled`) with contact fields, product, amount, ids, UTMs. Do not call CRM APIs or change CRM pipelines.

DASHBOARD (`/admin`, password = `ADMIN_PASSWORD`)
- Top bar: logo, range chips (Today, Yesterday, 7, 14, 30 days, This month, custom), ↻ Refresh with "Updated hh:mm", auto-refresh every 5 min while visible.
- Verdict banner (SCALE / OPTIMIZE / FIX OR PAUSE) from liquidation.
- KPI tiles: Ad spend, Net revenue (new · renewals · refunded), Liquidation (new-order revenue − refunds ÷ spend), ROAS, Cost per front-end buyer, Avg order value, Profit after ads, Active subscribers + MRR.
- Signups table (newest first): time, name, email, phone, products bought (or "Abandoned checkout"), paid, campaign, location; search + CSV download.
- Line chart: ad spend vs net revenue by day (one $ axis, crosshair tooltip, legend, "show as table"); drop-off bars per step with % of previous step; offer scorecard (viewers, buyers, take rate, revenue, per viewer, verdict); campaigns table (Meta spend/CTR/CPC joined to orders by utm_campaign id or name, cost per buyer, liquidation, verdict) filtered by the campaign-name env var, with a clear warning when no matching campaign has spend; decision-rules list.
- Light + dark mode; chart colours validated for colour-blind safety. Day boundaries computed DST-safe in the client timezone.
- Default rules: front end Kill/fix when cost per buyer > front-end price on each of the last 3 days; upsell judged after 100 viewers, Kill/rework under 5 % take rate; funnel Scale ≥ 100 % liquidation, Optimize 70–100 %, Fix/pause below; campaign Kill after 3× front-end price spend with 0 buyers, Scale at ≥ 100 % liquidation.

TESTING + DEPLOY
- `node --test` suite with in-memory fakes of Stripe, Supabase, Meta and CRM (replace `globalThis.fetch`): checkout, card saved, idempotent recording, upsells, 3DS, declines, duplicate clicks, forged/expired tokens, webhook signature/dupes/refund/cancel/renewal, new-API-version webhook payloads, schedule race, matching/hashing, timezone/DST.
- Local preview server that mimics Vercel; Playwright screenshots desktop + phone; no horizontal scroll.
- Push to GitHub, deploy on Vercel from the git source (link the repo for auto-deploy), add the subdomain (give me the exact CNAME record for my DNS host), confirm SSL, point the Stripe webhook at `https://<domain>/api/stripe-webhook`.
- Run a real end-to-end test order on the live domain (Stripe test card) from a Vercel Sandbox if this container cannot reach the site; check Stripe, Supabase, dashboard and runtime logs; then cancel test subscriptions and delete test rows.
- README with every env var, the webhook, ad URL params and CRM event list.

ENV VARS: STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_GATEWAY_KEY (or SUPABASE_SERVICE_ROLE_KEY), META_PIXEL_ID, META_CAPI_TOKEN, META_ADS_TOKEN, META_AD_ACCOUNT_ID, META_CAMPAIGN_MATCH, (META_TEST_EVENT_CODE), GHL_INBOUND_WEBHOOK_URL, FUNNEL_SECRET, ADMIN_PASSWORD, plus renewal price for subscriptions.

Start with step 1 (read-only connection check) and the list of anything missing from CLIENT VARIABLES.
