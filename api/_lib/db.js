// Supabase access. Two modes, chosen by which env vars are set:
//  - SUPABASE_SERVICE_ROLE_KEY: direct PostgREST table access (bypasses RLS).
//  - SUPABASE_ANON_KEY + SUPABASE_GATEWAY_KEY: the srv_* SECURITY DEFINER functions, which refuse any
//    call without the gateway key (only its SHA-256 is stored in the database). Tables stay closed to anon.
import { env } from './util.js';

const base = () => env('SUPABASE_URL').replace(/\/$/, '');
const direct = () => !!env('SUPABASE_SERVICE_ROLE_KEY', { required: false });

async function call(path, { method = 'GET', body, prefer, key } = {}) {
  const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  if (prefer) headers.prefer = prefer;
  const res = await fetch(`${base()}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${method} ${path.split('?')[0]} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const serviceKey = () => env('SUPABASE_SERVICE_ROLE_KEY');
const gateway = (fn, args) => call(`rpc/${fn}`, { method: 'POST', body: { p_key: env('SUPABASE_GATEWAY_KEY'), ...args }, key: env('SUPABASE_ANON_KEY') });

// "a=eq.1&b=eq.x&select=...&limit=1" -> { filters: {a:'1', b:'x'}, limit }
function parseQuery(q) {
  const filters = {}; let limit = 100;
  for (const [k, v] of new URLSearchParams(q)) {
    if (k === 'limit') limit = Number(v);
    else if (k !== 'select' && k !== 'order' && v.startsWith('eq.')) filters[k] = v.slice(3);
  }
  return { filters, limit };
}

// Returns the inserted rows; with ignoreDuplicates an existing primary key returns [].
export function insert(table, rows, { ignoreDuplicates = false, upsert = false } = {}) {
  if (!direct()) return gateway('srv_insert', { p_table: table, p_rows: rows, p_mode: ignoreDuplicates ? 'ignore' : upsert ? 'merge' : 'plain' });
  const prefer = ['return=representation'];
  if (ignoreDuplicates) prefer.push('resolution=ignore-duplicates');
  if (upsert) prefer.push('resolution=merge-duplicates');
  return call(table, { method: 'POST', body: rows, prefer: prefer.join(','), key: serviceKey() });
}

// Only id=eq.<id> filters are used by the app.
export function update(table, filter, patch) {
  if (!direct()) return gateway('srv_update', { p_table: table, p_id: parseQuery(filter).filters.id, p_patch: patch });
  return call(`${table}?${filter}`, { method: 'PATCH', body: patch, prefer: 'return=representation', key: serviceKey() });
}

export function select(table, query) {
  if (!direct()) { const { filters, limit } = parseQuery(query); return gateway('srv_select', { p_table: table, p_filters: filters, p_limit: limit }); }
  return call(`${table}?${query}`, { key: serviceKey() });
}

export function rpc(fn, args) {
  if (!direct()) return gateway(`srv_${fn}`, args);
  return call(`rpc/${fn}`, { method: 'POST', body: args, key: serviceKey() });
}
