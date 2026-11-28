// REFERENCE COPY, not run from this repo. Transcribed on 2026-11-28 from the deployed Cloudflare Worker
// "universal-agency-demo" (its source map's sourcesContent for server/worker.mjs), reformatted for reading.
// It is the only real backend the demos had: quote intake with validation, idempotent request ids, per-workspace
// and global caps, 7-day retention, same-origin check, hashed workspace tokens. AD-031 ports these rules.
// Static pages it served (env.ASSETS) are legacy/worker/index.html, office.html and portal.html.

// Provider boundary: replace makeQuote with an approved carrier adapter later.
const products = {
  general: ['General Liability', 1200, 'Example $1 million each occurrence'],
  workers: ['Workers Comp', 2400, 'Example employer liability; terms require review'],
  commercial: ['Commercial Auto', 3600, 'Example $1 million combined single limit'],
  auto: ['Personal Auto', 1800, 'Example auto policy; limits require review'],
  event: ['Event Liability', 500, 'Example $1 million event liability'],
};
const fields = {
  general: { operations: 'text', revenue: 'number' },
  workers: { employees: 'number', payroll: 'number' },
  commercial: { vehicles: 'number', operations: 'text' },
  auto: { vehicle: 'text', drivers: 'number' },
  event: { event: 'text', guests: 'number' },
};
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };

function str(value, max, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(400, 'invalid_input');
  return value.trim();
}

async function body(req) {
  if (!req.headers.get('content-type')?.includes('application/json')) fail(415, 'invalid_input');
  const reader = req.body?.getReader();
  if (!reader) fail(400, 'invalid_input');
  let n = 0, parts = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > 12000) { await reader.cancel(); fail(413, 'invalid_input'); }
    parts.push(value);
  }
  const bytes = new Uint8Array(n);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { fail(400, 'invalid_input'); }
}

export function makeQuote(b) {
  if (!b || typeof b !== 'object' || !Object.hasOwn(products, b.type) || !uuid.test(b.requestId)) fail(400, 'invalid_input');
  const name = str(b.name, 100), email = str(b.email, 254), zip = str(b.zip, 5), date = str(b.date, 10);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{5}$/.test(zip) || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) fail(400, 'invalid_input');
  const answers = {};
  for (const [key, type] of Object.entries(fields[b.type])) {
    const v = b.answers?.[key];
    if (type === 'number') {
      const number = Number(v);
      if (!Number.isInteger(number) || number < 1 || number > 100000000) fail(400, 'invalid_input');
      answers[key] = String(number);
    } else answers[key] = str(v, 100);
  }
  const [line, amount, coverage] = products[b.type];
  return {
    id: b.requestId, type: b.type, name, email, zip, date, answers, notes: str(b.notes ?? '', 1000, false),
    language: b.language === 'es' ? 'es' : 'en', line, amount,
    price: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount),
    coverage, provider: 'demo', demo: true, reply: null,
  };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      if (req.headers.get('origin') && req.headers.get('origin') !== url.origin) fail(403, 'forbidden');
      if (url.pathname === '/api/health' && req.method === 'GET') {
        await env.DB.prepare('SELECT id FROM requests LIMIT 1').all();
        return json({ ok: true, provider: 'demo' });
      }
      const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
      if (!token || !/^ua_[a-f0-9]{64}$/.test(token)) fail(401, 'session_required');
      const workspace = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
        (x) => x.toString(16).padStart(2, '0')).join('');
      const cutoff = Date.now() - 7 * 86400000;
      if (url.pathname === '/api/requests' && req.method === 'GET') {
        const { results } = await env.DB.prepare('SELECT data FROM requests WHERE workspace=? AND created_at>? ORDER BY created_at DESC LIMIT 100')
          .bind(workspace, cutoff).all();
        return json({ requests: results.map((r) => JSON.parse(r.data)) });
      }
      if (url.pathname === '/api/quotes' && req.method === 'POST') {
        const record = makeQuote(await body(req));
        const old = await env.DB.prepare('SELECT data,workspace FROM requests WHERE id=?').bind(record.id).first();
        if (old) { if (old.workspace !== workspace) fail(409, 'conflict'); return json({ request: JSON.parse(old.data) }); }
        await env.DB.prepare('DELETE FROM requests WHERE created_at<=?').bind(cutoff).run();
        // Atomic cap and unique IDs bound storage growth and make retries idempotent.
        await env.DB.prepare('INSERT OR IGNORE INTO requests(id,workspace,data,created_at) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM requests WHERE workspace=?)<100 AND (SELECT COUNT(*) FROM requests)<10000')
          .bind(record.id, workspace, JSON.stringify(record), Date.now(), workspace).run();
        const stored = await env.DB.prepare('SELECT data,workspace FROM requests WHERE id=?').bind(record.id).first();
        if (!stored) fail(429, 'demo_limit');
        if (stored.workspace !== workspace) fail(409, 'conflict');
        return json({ request: JSON.parse(stored.data) }, 201);
      }
      const reply = url.pathname.match(/^\/api\/requests\/([a-f0-9-]+)\/reply$/i);
      if (reply && req.method === 'POST') {
        const b = await body(req);
        const text = str(b?.reply, 1200);
        const row = await env.DB.prepare('SELECT data FROM requests WHERE id=? AND workspace=? AND created_at>?')
          .bind(reply[1], workspace, cutoff).first();
        if (!row) fail(404, 'not_found');
        const record = { ...JSON.parse(row.data), reply: text, language: b.language === 'es' ? 'es' : 'en', repliedAt: new Date().toISOString() };
        await env.DB.prepare('UPDATE requests SET data=? WHERE id=? AND workspace=?').bind(JSON.stringify(record), reply[1], workspace).run();
        return json({ request: record });
      }
      return json({ error: 'not_found' }, 404);
    } catch (error) {
      return json({ error: error.code || 'service_unavailable' }, error.status || 503);
    }
  },
};
