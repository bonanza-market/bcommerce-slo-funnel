// The GHL calendar reports a booking to the page; the page reports it here once per session.
import { json, handler, readJson, str, clientIp, HttpError } from './_lib/util.js';
import { insert, select } from './_lib/db.js';
import { verifyToken } from './_lib/token.js';
import { ensureCustomer } from './_lib/record.js';
import { sendCapi } from './_lib/meta.js';
import { notifyGhl } from './_lib/ghl.js';

export const POST = handler(async (request) => {
  const b = await readJson(request);
  const session = str(b.session, 64);
  if (!session) throw new HttpError(400, 'Missing session');
  let customerId = null;
  try { if (b.token) customerId = verifyToken(b.token).customerId; } catch { /* booking still counts */ }

  const existing = await select('bookings', `session_id=eq.${encodeURIComponent(session)}&select=id&limit=1`);
  if (existing.length) return json({ ok: true, duplicate: true });
  await insert('bookings', [{ session_id: session, customer_id: customerId, source: str(b.source, 60) || 'ghl-calendar' }]);

  if (customerId) {
    const c = await ensureCustomer(customerId);
    await Promise.all([
      sendCapi({ eventName: 'Schedule', eventId: `book-${session}`, customer: c, contentName: 'bCommerce Consulting Accelerator',
        sourceUrl: str(b.sourceUrl, 1000), ip: clientIp(request), userAgent: request.headers.get('user-agent') }),
      notifyGhl('call_booked', { email: c.email, name: c.name, phone: c.phone, stripe_customer_id: c.id,
        utm_campaign: c.utm_campaign, utm_content: c.utm_content }),
    ]);
  }
  return json({ ok: true });
});
