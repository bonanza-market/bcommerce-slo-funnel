// Small helpers shared by every function. Web-standard Request/Response (Vercel Node runtime).

export function env(name, { required = true, fallback } = {}) {
  const v = process.env[name];
  if (v === undefined || v === '') {
    if (fallback !== undefined) return fallback;
    if (required) throw new HttpError(500, `Server is missing ${name}`);
    return undefined;
  }
  return v;
}

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export async function readJson(request, maxBytes = 32_000) {
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'Request too large');
  try { return text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, 'Invalid JSON'); }
}

// Wrap a handler so thrown HttpErrors become JSON responses and anything else is a logged 500.
export function handler(fn) {
  return async (request) => {
    try { return await fn(request); }
    catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, ...(err.extra || {}) }, err.status);
      console.error(err);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  };
}

export function clientIp(request) {
  const xff = request.headers.get('x-forwarded-for') || '';
  return xff.split(',')[0].trim() || request.headers.get('x-real-ip') || null;
}

export function str(v, max = 300) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

// Attribution object coming from the browser; only known keys, bounded length.
export function attribution(a = {}) {
  return {
    utm_source: str(a.utm_source, 200), utm_medium: str(a.utm_medium, 200),
    utm_campaign: str(a.utm_campaign, 200), utm_content: str(a.utm_content, 200),
    utm_term: str(a.utm_term, 200), fbclid: str(a.fbclid, 500),
  };
}

export async function withTimeout(promise, ms = 4000) {
  let t;
  try { return await Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), ms); })]); }
  finally { clearTimeout(t); }
}
