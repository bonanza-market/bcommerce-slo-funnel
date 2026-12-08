// One outbound signal to a GHL Inbound Webhook trigger. GHL workflows take it from there.
// Every send is logged in ghl_log so the dashboard can show delivery status and resend.
import { env, withTimeout } from './util.js';
import { insert } from './db.js';

async function post(body) {
  const url = env('GHL_INBOUND_WEBHOOK_URL', { required: false });
  if (!url) return { skipped: true };
  try {
    const res = await withTimeout(fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    if (!res.ok) console.error('GHL webhook', res.status);
    return { ok: res.ok, status: res.status };
  } catch (e) { console.error('GHL webhook failed', e.message); return { ok: false, status: null }; }
}

async function log(body, result, resendOf) {
  try {
    await insert('ghl_log', [{ customer_id: body.stripe_customer_id || null, event: body.event, ok: !!result.ok,
      status: result.status ?? null, payload: body, ...(resendOf ? { resend_of: resendOf } : {}) }]);
  } catch (e) { console.error('ghl_log insert failed', e.message); }
}

export async function notifyGhl(event, data) {
  const [first_name, ...rest] = String(data.name || '').trim().split(/\s+/);
  const body = {
    event, funnel: 'bcommerce-slo', occurred_at: new Date().toISOString(),
    email: data.email || null, phone: data.phone || null, full_name: data.name || null,
    first_name: first_name || null, last_name: rest.join(' ') || null,
    ...data,
  };
  delete body.name;
  const result = await post(body);
  if (!result.skipped) await log(body, result);
  return result;
}

// Send a logged payload again, exactly as it was (plus resent_at), and log the new attempt.
export async function resendGhl(row) {
  const body = { ...row.payload, resent_at: new Date().toISOString() };
  const result = await post(body);
  if (result.skipped) return result;
  await log(body, result, row.id);
  return result;
}
