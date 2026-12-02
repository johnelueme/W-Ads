// Shared helpers: check the signed-in person against Supabase before doing anything.
const SB_URL = 'https://xmjppnzwslxdolwqdtst.supabase.co';
const SB_KEY = 'sb_publishable_2WDfiRyUAGmZMUF1WhKpyA_n3VB5uOP';

async function access(req) {
  const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!t) return null;
  const h = { apikey: SB_KEY, authorization: 'Bearer ' + t };
  const u = await fetch(SB_URL + '/auth/v1/user', { headers: h });
  if (!u.ok) return null;
  const r = await fetch(SB_URL + '/rest/v1/rpc/my_access', {
    method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: '{}'
  });
  if (!r.ok) return null;
  const a = await r.json();
  return a && a.member ? a : null;
}

function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}

module.exports = { access, body };
