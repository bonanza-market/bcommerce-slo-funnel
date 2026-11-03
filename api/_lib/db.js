// Supabase PostgREST access with the service-role key (server only; RLS blocks everyone else).
import { env } from './util.js';

async function sb(path, { method = 'GET', body, prefer } = {}) {
  const base = env('SUPABASE_URL').replace(/\/$/, '');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  if (prefer) headers.prefer = prefer;
  const res = await fetch(`${base}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

// Returns the inserted rows; with ignoreDuplicates an existing primary key returns [].
export function insert(table, rows, { ignoreDuplicates = false, upsert = false } = {}) {
  const prefer = ['return=representation'];
  if (ignoreDuplicates) prefer.push('resolution=ignore-duplicates');
  if (upsert) prefer.push('resolution=merge-duplicates');
  return sb(table, { method: 'POST', body: rows, prefer: prefer.join(',') });
}

export function update(table, filter, patch) {
  return sb(`${table}?${filter}`, { method: 'PATCH', body: patch, prefer: 'return=representation' });
}

export function select(table, query) { return sb(`${table}?${query}`); }

export function rpc(fn, args) { return sb(`rpc/${fn}`, { method: 'POST', body: args }); }
