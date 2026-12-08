// Resend one logged GHL signal (dashboard "Resend" button).
import { json, handler, readJson, str, HttpError } from '../_lib/util.js';
import { requireAdmin } from '../_lib/admin.js';
import { select } from '../_lib/db.js';
import { resendGhl } from '../_lib/ghl.js';

export const POST = handler(async (request) => {
  requireAdmin(request);
  const id = str((await readJson(request)).id, 80);
  if (!id) throw new HttpError(400, 'Missing id');
  const [row] = await select('ghl_log', `id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!row) throw new HttpError(404, 'That GHL signal was not found');
  const result = await resendGhl(row);
  if (result.skipped) throw new HttpError(500, 'GHL_INBOUND_WEBHOOK_URL is not set');
  return json({ ok: !!result.ok, status: result.status ?? null });
});
