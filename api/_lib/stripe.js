// Minimal Stripe REST client. API version is pinned so response shapes never change under us.
import { env, HttpError } from './util.js';

const API = 'https://api.stripe.com/v1';
const VERSION = '2024-06-20';

function encode(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => {
      if (item !== null && typeof item === 'object') encode(item, `${key}[${i}]`, out);
      else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(item)}`);
    });
    else if (typeof v === 'object') encode(v, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(v)}`);
  }
  return out;
}

export class StripeError extends Error {
  constructor(body, status) {
    super(body?.error?.message || `Stripe error ${status}`);
    this.status = status; this.code = body?.error?.code; this.decline = body?.error?.decline_code;
    this.type = body?.error?.type; this.paymentIntent = body?.error?.payment_intent;
  }
}

export async function stripe(method, path, params = {}, { idempotencyKey } = {}) {
  const key = env('STRIPE_SECRET_KEY');
  let url = API + path;
  const init = { method, headers: { authorization: `Bearer ${key}`, 'stripe-version': VERSION } };
  const body = encode(params).join('&');
  if (method === 'GET') { if (body) url += (url.includes('?') ? '&' : '?') + body; }
  else { init.body = body; init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  if (idempotencyKey) init.headers['idempotency-key'] = idempotencyKey;
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) throw new StripeError(data, res.status);
  return data;
}

// Prices are created on first use and found again by lookup_key, so no dashboard setup is needed.
const priceCache = new Map();
export async function ensurePrice(lookupKey, { productName, unitAmount, interval }) {
  if (priceCache.has(lookupKey)) return priceCache.get(lookupKey);
  const found = await stripe('GET', '/prices', { lookup_keys: [lookupKey], active: 'true', limit: 1 });
  let price = found.data[0];
  if (!price) {
    const product = await stripe('POST', '/products', { name: productName, metadata: { funnel: 'bcommerce-slo' } },
      { idempotencyKey: `product-${lookupKey}` });
    price = await stripe('POST', '/prices', {
      product: product.id, currency: 'usd', unit_amount: unitAmount, lookup_key: lookupKey,
      ...(interval ? { recurring: { interval } } : {}),
    }, { idempotencyKey: `price-${lookupKey}` });
  }
  if (price.unit_amount !== unitAmount) throw new HttpError(500, `Stripe price ${lookupKey} is ${price.unit_amount}, expected ${unitAmount}`);
  priceCache.set(lookupKey, price.id);
  return price.id;
}

// Stripe-Signature verification (t=...,v1=...), 5-minute tolerance.
export async function verifyWebhook(rawBody, header, secret) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')).filter((p) => p.length === 2)
    .map(([k, v]) => [k, v]));
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const { createHmac, timingSafeEqual } = await import('node:crypto');
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest();
  return sigs.some((s) => {
    const got = Buffer.from(s, 'hex');
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}
