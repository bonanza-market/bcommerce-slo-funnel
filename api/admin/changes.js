// CRO change log: add a live page change, or record its result later.
import { json, handler, readJson, str, HttpError } from '../_lib/util.js';
import { requireAdmin } from '../_lib/admin.js';
import { insert, update } from '../_lib/db.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const POST = handler(async (request) => {
  requireAdmin(request);
  const b = await readJson(request);
  const row = { live_on: str(b.live_on, 10), page: str(b.page, 80), change: str(b.change, 1000), why: str(b.why, 1000) };
  if (!DATE.test(row.live_on || '') || !row.page || !row.change) throw new HttpError(400, 'Date, page and change are required');
  const [saved] = await insert('cro_changes', [row]);
  return json(saved);
});

export const PATCH = handler(async (request) => {
  requireAdmin(request);
  const b = await readJson(request);
  const id = str(b.id, 80);
  if (!id) throw new HttpError(400, 'Missing id');
  const [saved] = await update('cro_changes', `id=eq.${encodeURIComponent(id)}`, { result: str(b.result, 1000) });
  if (!saved) throw new HttpError(404, 'Change not found');
  return json(saved);
});
