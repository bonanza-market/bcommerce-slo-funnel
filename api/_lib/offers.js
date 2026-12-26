// Single source of truth for what is sold and for how much.
import { env } from './util.js';

export const OFFERS = {
  blueprint: { key: 'blueprint', name: 'Personalized Growth Blueprint', cents: 4700, step: 1 },
  bcommerce: { key: 'bcommerce', name: 'bCommerce Platform', cents: 100, introMonths: 12, step: 2 },
  setup:     { key: 'setup',     name: 'bCommerce Professional Setup', cents: 29700, step: 3 },
  design:    { key: 'design',    name: 'bCommerce Custom Design', cents: 19900, step: 4 },
  // Shopify operator funnel (/shopify). Front end is the blueprint product with variant 'shopify' ($97).
  mapping:        { key: 'mapping',        name: 'Marketplace Expansion Map', cents: 3700 },
  teardown:       { key: 'teardown',       name: 'Competitor Teardown', cents: 4700 },
  setup_plan:     { key: 'setup_plan',     name: 'bCommerce Professional Setup (3 payments)', cents: 9900, installments: 3 },
  premium_design: { key: 'premium_design', name: 'Premium Store Design', cents: 19700 },
  refresh:        { key: 'refresh',        name: 'Store Design Refresh', cents: 9700 },
};

// Offers sold as one-click card charges (blueprint: the $47 order bump on /start, charged after the $1 signup), and offers sold as monthly subscriptions.
export const ONE_TIME = ['blueprint', 'setup', 'design', 'mapping', 'teardown', 'premium_design', 'refresh'];
export const MONTHLY = ['bcommerce', 'setup_plan'];

// Shown after the account prefix on card statements, e.g. "BINTL* BCOMMERCE360" (max 22 chars total).
// Blueprint price by landing page. The browser only names the variant; the price is always taken from here.
// standard = /blueprint (cold traffic), bonanza = /bonanza (existing Bonanza sellers).
export const BLUEPRINT_VARIANTS = {
  standard: { cents: 4700, label: 'Growth Blueprint ($47)' },
  bonanza:  { cents: 4700, label: 'Bonanza Seller Blueprint ($47)' },
  shopify:  { cents: 9700, label: 'Growth Plan + Expert Review ($97)', name: 'Growth Plan + Expert Review' },
};
export const blueprintName = (v) => BLUEPRINT_VARIANTS[v]?.name || OFFERS.blueprint.name;
export function blueprintVariant(v) { return Object.hasOwn(BLUEPRINT_VARIANTS, v) ? v : 'standard'; }

export const STATEMENT_SUFFIX = 'BCOMMERCE360';

export function renewalCents() {
  return Number(env('BCOMMERCE_RENEWAL_CENTS', { fallback: '3999' }));
}
