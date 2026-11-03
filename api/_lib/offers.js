// Single source of truth for what is sold and for how much.
import { env } from './util.js';

export const OFFERS = {
  blueprint: { key: 'blueprint', name: 'Personalized Growth Blueprint', cents: 4700, step: 1 },
  bcommerce: { key: 'bcommerce', name: 'bCommerce Platform', cents: 100, introMonths: 12, step: 2 },
  setup:     { key: 'setup',     name: 'bCommerce Professional Setup', cents: 29700, step: 3 },
};

export function renewalCents() {
  return Number(env('BCOMMERCE_RENEWAL_CENTS', { fallback: '3999' }));
}
