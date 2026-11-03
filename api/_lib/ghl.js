// One outbound signal to a GHL Inbound Webhook trigger. GHL workflows take it from there.
import { env, withTimeout } from './util.js';

export async function notifyGhl(event, data) {
  const url = env('GHL_INBOUND_WEBHOOK_URL', { required: false });
  if (!url) return { skipped: true };
  const [first_name, ...rest] = String(data.name || '').trim().split(/\s+/);
  const body = {
    event, funnel: 'bcommerce-slo', occurred_at: new Date().toISOString(),
    email: data.email || null, phone: data.phone || null, full_name: data.name || null,
    first_name: first_name || null, last_name: rest.join(' ') || null,
    ...data,
  };
  delete body.name;
  try {
    const res = await withTimeout(fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    if (!res.ok) console.error('GHL webhook', res.status);
    return { ok: res.ok };
  } catch (e) { console.error('GHL webhook failed', e.message); return { ok: false }; }
}
