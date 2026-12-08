// Password check shared by every /api/admin/* function.
import { timingSafeEqual } from 'node:crypto';
import { env, HttpError } from './util.js';

export function requireAdmin(request) {
  const want = Buffer.from(env('ADMIN_PASSWORD'));
  const got = Buffer.from(request.headers.get('x-admin-key') || '');
  if (got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(401, 'Wrong password');
}
