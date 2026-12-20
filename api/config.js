import { env, json, handler } from './_lib/util.js';
import { renewalCents } from './_lib/offers.js';

export const GET = handler(async () => json({
  stripePublishableKey: env('STRIPE_PUBLISHABLE_KEY', { required: false }) || null,
  pixelId: env('META_PIXEL_ID', { required: false }) || null,
  renewalCents: renewalCents(),
  // Calendar link for the Shopify funnel's expert review call (e.g. a GHL calendar). Empty = we email a link instead.
  bookingUrl: env('EXPERT_BOOKING_URL', { required: false }) || null,
  onboardingUrl: env('ONBOARDING_BOOKING_URL', { required: false }) || null,
  testMode: !String(env('STRIPE_PUBLISHABLE_KEY', { required: false }) || '').startsWith('pk_live_'),
}, 200, { 'cache-control': 'public, max-age=300' }));
