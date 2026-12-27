// Bug reports of the players. Anybody may send one; nobody can read them without the private key (only its fingerprint is written here).
// They are stored in the Cloudflare storage of this project and delete themselves after 40 days.
const KEY = '10ec328ba6cc5311c7cda454a133b625340ea70aef26a739c74dde7cffc9e3da', DAY = 80, HOUR = 6, MAX = 1.6e6, KEEP = 40 * 86400;
const OK = o => /^https:\/\/(([a-z0-9-]+\.)*mudline\.net|idofeig-beep\.github\.io|([a-z0-9-]+\.)?mudline-cau\.pages\.dev)$/.test(o || '');
const hex = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const out = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...h } });
const owner = async r => { const k = (r.headers.get('authorization') || '').replace(/^Bearer /, ''); return k.length > 40 && await hex(k) === KEY; };
export const onRequestOptions = ({ request: r }) => { const o = r.headers.get('origin'); return new Response(null, { status: 204, headers: OK(o) ? { 'access-control-allow-origin': o, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } : {} }); };
export async function onRequestPost({ request: r, env }) {
  const o = r.headers.get('origin'), h = { 'access-control-allow-origin': OK(o) ? o : 'null' };
  if (await owner(r)) { const { id, state, note } = await r.json(), v = await env.BUGS.getWithMetadata(id); if (!/^r:/.test(id) || !v.value) return out({ error: 'not found' }, 404); await env.BUGS.put(id, v.value, { metadata: { ...v.metadata, state: String(state).slice(0, 20), note: String(note || '').slice(0, 300) }, expirationTtl: KEEP }); return out({ ok: 1 }); }
  if (!OK(o)) return out({ error: 'wrong place' }, 403, h); if (!env.BUGS) return out({ error: 'no storage' }, 503, h);
  if (+(r.headers.get('content-length') || 0) > MAX) return out({ error: 'too big' }, 413, h);
  const now = new Date().toISOString(), ip = 'ip:' + (await hex(now.slice(0, 13) + KEY + (r.headers.get('cf-connecting-ip') || ''))).slice(0, 24), day = 'day:' + now.slice(0, 10); // the address itself is never stored, only a fingerprint for one hour
  const [a, b] = await Promise.all([env.BUGS.get(ip), env.BUGS.get(day)]); if (+a >= HOUR || +b >= DAY) return out({ error: 'too many' }, 429, h);
  const t = await r.text(); if (t.length > MAX) return out({ error: 'too big' }, 413, h); let q; try { q = JSON.parse(t); } catch { return out({ error: 'unreadable' }, 400, h); }
  if (q.v !== 1 || typeof q.text !== 'string' || q.shot && !/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(q.shot)) return out({ error: 'unreadable' }, 400, h);
  const id = 'r:' + now.slice(0, 19) + ':' + crypto.randomUUID().slice(0, 8);
  await env.BUGS.put(id, t, { expirationTtl: KEEP, metadata: { state: 'new', text: q.text.slice(0, 160), build: String(q.meta?.build || '').slice(0, 20), kind: String(q.meta?.kind || '').slice(0, 20), country: r.cf?.country || '', kb: Math.round(t.length / 1024) } });
  await Promise.all([env.BUGS.put(ip, String(+a + 1), { expirationTtl: 3700 }), env.BUGS.put(day, String(+b + 1), { expirationTtl: 90000 })]); return out({ ok: 1, id: id.slice(-8) }, 200, h);
}
/** with the key: the list, or one report with ?id= */
export async function onRequestGet({ request: r, env }) { if (!await owner(r)) return out({ error: 'private' }, 401); const id = new URL(r.url).searchParams.get('id'); if (id) { const v = /^r:/.test(id) && await env.BUGS.get(id); return v ? new Response(v, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }) : out({ error: 'not found' }, 404); } const L = await env.BUGS.list({ prefix: 'r:' }); return out(L.keys.map(k => ({ id: k.name, ...k.metadata }))); }
export async function onRequestDelete({ request: r, env }) { if (!await owner(r)) return out({ error: 'private' }, 401); const id = new URL(r.url).searchParams.get('id') || ''; if (!/^r:/.test(id)) return out({ error: 'not found' }, 404); await env.BUGS.delete(id); return out({ ok: 1 }); }
