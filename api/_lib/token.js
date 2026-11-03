// Signed funnel token: lets the upsell pages charge the customer who just bought, and nobody else.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env, HttpError } from './util.js';

const b64 = (b) => Buffer.from(b).toString('base64url');
const sig = (payload) => createHmac('sha256', env('FUNNEL_SECRET')).update(payload).digest('base64url');

export function signToken({ customerId, sessionId }, ttlHours = 72) {
  const payload = b64(JSON.stringify({ c: customerId, s: sessionId, e: Math.floor(Date.now() / 1000) + ttlHours * 3600 }));
  return `${payload}.${sig(payload)}`;
}

export function verifyToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) throw new HttpError(401, 'Your session has expired. Please contact support.');
  const [payload, s] = token.split('.');
  const a = Buffer.from(s || ''), b = Buffer.from(sig(payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, 'Your session has expired. Please contact support.');
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (data.e < Date.now() / 1000) throw new HttpError(401, 'This offer has expired.');
  return { customerId: data.c, sessionId: data.s };
}
