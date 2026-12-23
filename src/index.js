// Sync API for index: GET returns a record, PUT saves it.
// Tasks and Year Context use separate rows in the same table.
const ROWS = { '/api/data': 'main', '/api/context': 'context' };

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

function authorized(request, env) {
  const want = env.SYNC_KEY || '';
  const got = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!want || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

async function readRow(env, id) {
  const row = await env.DB.prepare('SELECT data, version, updated_at FROM store WHERE id = ?1').bind(id).first();
  if (!row) return { version: 0, data: [], updatedAt: 0 };
  let data = [];
  try { data = JSON.parse(row.data); } catch (e) {}
  return { version: row.version, data, updatedAt: row.updated_at };
}

async function handle(request, env, id) {
  if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);

  if (request.method === 'GET') return json(await readRow(env, id));

  if (request.method === 'PUT') {
    let body;
    try { body = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
    if (!body || !Array.isArray(body.data) || !Number.isInteger(body.baseVersion)) {
      return json({ error: 'bad request' }, 400);
    }
    const now = Date.now();
    // Save only if no other device saved since this device last read
    const res = await env.DB.prepare(
      `INSERT INTO store (id, data, version, updated_at) VALUES (?1, ?2, ?3 + 1, ?4)
       ON CONFLICT(id) DO UPDATE SET data = excluded.data, version = store.version + 1, updated_at = excluded.updated_at
       WHERE store.version = ?3`
    ).bind(id, JSON.stringify(body.data), body.baseVersion, now).run();

    if (res.meta && res.meta.changes === 1) return json({ version: body.baseVersion + 1, updatedAt: now });
    return json(await readRow(env, id), 409);   // another device saved first: send the newer copy
  }

  return json({ error: 'method not allowed' }, 405);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const id = Object.hasOwn(ROWS, url.pathname) ? ROWS[url.pathname] : '';
    if (id) return handle(request, env, id);
    return env.ASSETS.fetch(request);
  }
};
