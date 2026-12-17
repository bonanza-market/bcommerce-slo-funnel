// Local preview that mimics Vercel: static files from public/ with clean URLs, /api/* from api/.
// Run with MOCK=1 to use the in-memory fakes instead of real Stripe/Supabase.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const mock = process.env.MOCK ? await import('./mock.mjs') : null;
const root = new URL('..', import.meta.url).pathname;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/') { res.writeHead(302, { location: '/blueprint' }); return res.end(); }
    // MOCK only: lets a fake Stripe.js in browser tests mark a payment as paid by card.
    if (mock && url.pathname === '/__mock/confirm') {
      const pi = mock.stripeState.pis[url.searchParams.get('pi')];
      if (pi) { pi.status = 'succeeded'; pi.amount_received = pi.amount; pi.payment_method = url.searchParams.get('pm') || 'pm_card'; }
      res.writeHead(pi ? 200 : 404, { 'content-type': 'application/json' }); return res.end(JSON.stringify(pi || {}));
    }
    if (mock && url.pathname === '/__mock/confirm-setup') {
      const si = mock.stripeState.sis[url.searchParams.get('si')];
      if (si) { si.status = 'succeeded'; si.payment_method = url.searchParams.get('pm') || 'pm_card'; }
      res.writeHead(si ? 200 : 404, { 'content-type': 'application/json' }); return res.end(JSON.stringify(si || {}));
    }
    if (url.pathname === '/__mock/state' && mock) { res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ orders: mock.db.orders, ghl: mock.calls.ghl.map((g) => [g.event, g.product, g.offer_variant, g.funnel_source]), capi: mock.calls.capi.length })); }
    if (url.pathname.startsWith('/api/')) {
      const mod = await import(join(root, url.pathname + '.js'));
      const fn = mod[req.method]; if (!fn) { res.writeHead(405); return res.end(); }
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = await fn(new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }));
      res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let p = normalize(url.pathname).replace(/^(\.\.[/\\])+/, '');
    if (!extname(p)) p += '.html';
    const body = await readFile(join(root, 'public', p));
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); res.end(body);
  } catch (e) { res.writeHead(e.code === 'ENOENT' ? 404 : 500); res.end(String(e.message)); }
}).listen(process.env.PORT || 4321, () => console.log('http://localhost:' + (process.env.PORT || 4321)));
