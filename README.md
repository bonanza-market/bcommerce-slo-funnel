# bCommerce SLO funnel

$47 Growth Blueprint → $1/mo bCommerce (12 months, then $39.99/mo) → $297 Professional Setup → $199 Custom Design (Setup buyers only) → thank you,
plus a CEO dashboard at `/admin`.

**Live:** https://slo.bcommerce360.com (GoDaddy CNAME `slo` → Vercel). Dashboard: https://slo.bcommerce360.com/admin Static pages in `public/`, Vercel functions in `api/`, data in Supabase project
"Bonanza" (`txbsdatiewbiyvsdddcf`, eu-central-1). No npm dependencies.

| Page | Path | Notes |
|---|---|---|
| $47 Blueprint + checkout | `/blueprint` (`/` redirects here) | Stripe Payment Element; card saved for one-click upsells. Two optional order bumps ($1/mo bCommerce, $297 Setup) are charged to the same card right after the $47. 30-day money-back guarantee on everything bought at checkout |
| $47 Bonanza seller Blueprint + checkout | `/bonanza` | Same product and price, Bonanza seller copy (`variant: bonanza`); same upsells after |
| $1 bCommerce | `/bcommerce` | Skipped if bought as a bump. Decline: no Setup page |
| $297 Setup | `/setup` | bCommerce buyers only; skipped if bought as a bump. Decline → `/thank-you` |
| $199 Custom Design | `/design` | One-click; accept or decline → `/thank-you` |
| Thank you | `/thank-you` | Shows what was bought |
| Command Center | `/admin` | Password = `ADMIN_PASSWORD`. Verdict, KPIs, signups with GHL status + Resend, spend vs revenue, drop-off vs targets, offer scorecard, campaign / ad set / ad Scale-Keep-Watch-Kill, subscriptions |
| Funnel flow & fixes | `/admin/cro` | Flow map, step whiteboard, fixes ranked by $/month, CRO change log |

Routing after checkout (`nextPage()` in `public/assets/funnel.js`): show the first offer not yet bought or declined, in order
bCommerce → Setup (bCommerce buyers) → Design (Setup buyers) → thank you. Anything bought as a bump is skipped, a page for an
offer already bought forwards to the next one, and a "no thanks" ends that branch.

Upsell pages redirect to `/blueprint` without an order; add `?preview=1` to look at them.

## Stripe modes

Production uses the **live** keys and webhook; preview deployments use the **sandbox** keys. The dashboard only counts live orders. Card statements read `BINTL* BCOMMERCE360` for the one-time charges.

## Environment variables (Vercel project `bcommerce-slo-funnel`, team bonanza7)

Already set: `SUPABASE_URL`, `META_PIXEL_ID`, `META_AD_ACCOUNT_ID`, `BCOMMERCE_RENEWAL_CENTS=3999`.

Add as **Sensitive**:

| Name | Where it comes from |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe → Developers → API keys (`sk_test_…` first) |
| `STRIPE_PUBLISHABLE_KEY` | same page (`pk_test_…`) |
| `STRIPE_WEBHOOK_SECRET` | after creating the webhook below (`whsec_…`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Bonanza → Project Settings → API keys → secret / service_role |
| `META_CAPI_TOKEN` | **already set**: Events Manager Conversions API token (send-only) |
| `META_ADS_TOKEN` | a token with `ads_read` on act_852943856339264, used only for dashboard ad spend |
| `GHL_INBOUND_WEBHOOK_URL` | GHL → Automation → new workflow → trigger "Inbound Webhook" → copy URL |
| `FUNNEL_SECRET` | any random 64-character string, e.g. `openssl rand -hex 32` |
| `ADMIN_PASSWORD` | the dashboard password you want |

Optional: `META_CAMPAIGN_MATCH` (e.g. `SLO`) so dashboard spend only counts campaigns whose name contains it;
`META_TEST_EVENT_CODE` while testing in Events Manager.

## Stripe webhook

Stripe → Developers → Webhooks → Add endpoint `https://slo.bcommerce360.com/api/stripe-webhook` (live endpoint `we_1UY39DRo9qLobNNp3uSO9s4J`; the sandbox endpoint `we_1UXil7Ro9qLobNNpKtTJMKcQ` is disabled) with events
`payment_intent.succeeded`, `invoice.paid`, `charge.refunded`, `customer.subscription.updated`,
`customer.subscription.deleted`. Products and prices are created automatically on the first sale
(lookup keys `bcommerce_intro_monthly_100`, `bcommerce_monthly_3999`).

## GHL signals

One POST per event to `GHL_INBOUND_WEBHOOK_URL`, JSON with `event`, `email`, `phone`, `first_name`, `last_name`,
`product`, `product_name`, `amount`, `order_id`, `subscription_id`, `utm_*`, `stripe_customer_id`.
Events: `checkout_started` (abandoned-cart trigger), `purchase`, `renewal`, `refund`, `subscription_canceled`.


## Ads tracking

Put these URL parameters on every Meta ad:
`utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}`

Pixel + Conversions API, every event sent from both browser and server with the same event_id (Meta deduplicates):

| Event | When | event_id |
|---|---|---|
| PageView | every page | `pv-<page id>` |
| ViewContent | $47 / $1 / $297 / $199 pages | `vc-<page id>` |
| InitiateCheckout | first checkout submit | `ic-<session>` |
| Purchase | each paid offer | Stripe order id |
| Subscribe | $1 bCommerce | `sub-<order id>` |

Match data on server events: hashed email, phone (E.164 digits), first/last name, city, state, zip, country
(from Vercel IP geo), external_id (visitor id + Stripe customer), fbp, fbc (from fbclid), IP, user agent.
The browser Pixel gets the same visitor id as external_id, plus hashed email/phone/name/geo after checkout
(advanced matching). Product events carry content_ids, content_type, value, currency and order_id.

## Videos

Set `data-src` on the `[data-video]` element in each page to the embed URL (YouTube/Vimeo/Wistia):
`blueprint-hero` (blueprint.html, Wistia `imxj8bnuxf`), `bcommerce-hero` and `bcommerce-walkthrough` (bcommerce.html, Wistia `wr0mdk4bcs` and `hnmiefsj6m`), `setup-hero` (setup.html, Wistia `dt8suvoo0w`), `design-hero` (design.html, Wistia `eu89gzkam3`).

## Tests

`npm test` runs the payment flow against in-memory fakes of Stripe, Supabase, Meta and GHL.
`MOCK=1 node tests/dev-server.mjs` serves the site locally on port 4321.

## Dashboard data

- Spend: Meta Insights API (`META_ADS_TOKEN`), only campaigns whose name contains `META_CAMPAIGN_MATCH`. Ads link with
  `utm_campaign` = campaign ID, `utm_term` = ad set ID, `utm_content` = ad ID; the dashboard joins buyers to ad sets and ads on those IDs.
- Money: orders written from Stripe payments and webhooks (live mode only in production).
- Traffic sources: each visitor gets one source from the first page they opened (Meta ads, Bonanza, Email, Google / search,
  Other sites, Direct), by `traffic_source()` in the database. The **Traffic** picker next to the dates filters the whole
  dashboard; the Traffic sources table always compares all of them. Tag email links with `utm_source=ghl&utm_medium=email`
  so they count as Email. Database change: `supabase/migrations/20261209_traffic_sources.sql` (applied).
- Visits: the `events` table. GHL delivery: every signal is logged in `ghl_log` with its HTTP result.
- Database changes for the Command Center live in `supabase/migrations/20261208_command_center.sql` (additive: `ghl_log`,
  `cro_changes`, `command_center()`); apply it before deploying the code that uses it.
- Local preview with sample data: `MOCK=1 DEMO=1 node tests/dev-server.mjs`, then open http://localhost:4321/admin (password `pw`).

## More analysis (Command Center)

A closed `<details>` card at the bottom of `/admin`. It uses the same dates and traffic filter as the rest of
the page and reloads with them (and on the 5 minute refresh) while it is open. Numbers typed into the Planner
are never overwritten by a refresh; "Reset to my numbers" brings back the measured ones.

- Data: `GET /api/admin/raw` (password protected) returns raw rows only: events, visitors, orders,
  subscriptions (`analysis_rows()` in Supabase) and Meta rows (per ad per day for the funnel's campaigns, plus
  the whole ad account's all time campaign history). It covers the chosen range plus the same number of days
  just before it.
- Maths: everything is in `metrics()` in `public/assets/more-analysis.js`. Prices, offer names, targets
  (`BENCH`), advice and the 30 people minimum (`MIN_N`) are constants at the top of that file.
- Fees are not stored, so every fee is estimated at 2.9% + 30c and marked `*`.
- A bCommerce or Setup order counts as an upsell when the buyer saw that upsell page first, otherwise as a bump.
- New since this section: events record the device (phone or desktop), and robots such as Meta's ad
  reviewer are no longer counted. Video sound and watch depth rows say "Not tracked yet".
- Sample data: `node tests/sample-analysis.mjs` writes `tests/fixtures/analysis-{empty,few,big}.json`;
  `MOCK=1 DEMO=1 ANALYSIS=few node tests/dev-server.mjs` shows one of them at `/admin` (password `pw`).
