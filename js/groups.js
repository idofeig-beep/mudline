// groups.js: what the player asked for. He picks flags for the whole army, or selects some units and tells them one thing:
// go there, capture, defend, protect the headquarters, fall back. Several at once divide them: the strong ones capture.
// form says how they do it: 'close' = as one group, shoulder to shoulder, 'wide' = as one group with room between them, '' = each squad for itself.
//   grp = { id, tm, own, mode: 'go'|'back'|'capture'|'defend'|'hq' or some of the last three joined by +, form, flags: [flag ids], x, z, all }
// squads carry it as s.grp, ships and aircraft (they have no squad) as u.grp. Without a selection the chosen flags are for everybody.
import { EXTRA } from './maps.js';
const H = Math.hypot, foot = s => s.kind === 'foot' || s.kind === 'armor';
let ids = 0;
export const makeGroup = o => ({ id: ++ids, mode: 'capture', form: '', flags: [], x: 0, z: 0, all: false, t0: 0, cur: null, ...o });

export function runGroups(M) {
  const war = M.war, now = war.time, G = war.game, W = war.world, F = war.calm || G?.noFlags ? [] : W.outposts || [], by = new Map(), flag = id => F.find(o => o.id === id);
  // whoever is bought later joins an order that was for everybody
  const all = (M.grps || []).filter(g => g.all); for (const g of all) for (const s of M.squads) if (!s.grp && (s.own || '') === (g.own || '')) s.grp = g;
  for (const s of M.squads) if (!s.grp && s.lead.kinG && s.men.every(m => m.kinG)) { s.grp = s.lead.kinG; } // let out of a transport that had an order
  for (const s of M.squads) if (s.grp) (by.get(s.grp) || by.set(s.grp, { S: [], U: [] }).get(s.grp)).S.push(s);
  for (const u of M.mine || []) if (!u.squad && (u.def.kind === 'air' || u.def.kind === 'sea')) { if (!u.grp) for (const g of all) if ((u.own || '') === (g.own || '')) u.grp = g; if (u.grp) (by.get(u.grp) || by.set(u.grp, { S: [], U: [] }).get(u.grp)).U.push(u); }
  M.grps = [...by.keys()];
  for (const [g, q] of by) group(M, g, q.S, q.U, F, flag);
  // the flags chosen for the whole army
  if (!G) return; for (const w in G.foci) { if (w.split(':')[0] !== M.id) continue; const L = (G.foci[w] || []).map(flag).filter(Boolean), Q = M.squads.filter(s => (s.own || M.id) === w && !s.grp), S = Q.some(foot) ? Q.filter(foot) : Q; if (L.length) army(M, L, S, now); else for (const s of S) if (s.army) free(s);
    const want = L.filter(o => o.owner !== M.id); for (const u of M.mine || []) if (u.def.kind === 'air' && u.def.cargo && !u.grp && (u.own || M.id) === w) { const o = u.cargo && want.slice().sort((a, b) => H(a.x - u.pos.x, a.z - u.pos.z) - H(b.x - u.pos.x, b.z - u.pos.z))[0]; if (o) { if (u.foc_ !== o.id) { u.foc_ = o.id; M.guide(u, o, o); } } else if (u.foc_) { u.foc_ = null; if (!u.unloading) { u.task = null; u.needP = null; } } } // helicopters with soldiers on board bring them there
  }
}
const free = s => { s.army = 0; if (s.force && !s.force.bot) { s.force = null; s.goal = null; s.orderT = 0; } };
/** the same order again changes nothing; a new one gets them moving at once */
function force(M, s, type, x, z, o, army) { const f = s.force; s.bold = type === 'capture'; s.army = army ? 1 : 0; if (f && !f.bot && f.type === type && f.o === o && H(f.x - x, f.z - z) < 9) return; const flip = f && o && f.o === o; s.force = { type, x, z, o }; s.doneT = 0; if (flip) s.orderT = 0; else M.wake(s); }
const to = (M, s, o, army) => force(M, s, o.owner === M.id ? 'defend' : 'capture', o.x, o.z, o, army);
const men = L => L.reduce((a, s) => a + s.men.length, 0), foes = (M, o, r = 140) => M.intel.reduce((a, g) => a + (!g.air && H(g.x - o.x, g.z - o.z) < r ? g.v : 0), 0);
const middle = S => { let x = 0, z = 0, n = 0; for (const s of S) { const k = s.men.length; x += s.lead.pos.x * k; z += s.lead.pos.z * k; n += k; } return n ? { x: x / n, z: z / n } : null; };

/** shares squads out between places: everybody to a near one, more to where more enemies stand. Whoever already has a place keeps it */
function share(M, S, L, key) {
  if (!L.length) return new Map(); const out = new Map(), sig = L.map(o => o.id ?? `${o.x | 0},${o.z | 0}`).join();
  if (S.some(s => s[key] !== sig)) { for (const kind of ['foot', 'armor']) for (let i = 0; i < 12; i++) { const Q = S.filter(s => s.kind === kind); if (Q.length >= L.length || !Q.length) break; const b = Q.filter(s => s.men.length > (kind === 'foot' ? 3 : 1)).sort((a, c) => c.men.length - a.men.length)[0], n = b && M.split(b); if (!n) break; n.grp = b.grp; n.force = b.force; n.army = b.army; S.push(n); } } // few squads and many places: the big ones divide
  const need = L.map(o => 1 + Math.min(1.5, foes(M, o) / 14)), sum = need.reduce((a, b) => a + b, 0), kinds = new Map(); for (const s of S) (kinds.get(s.kind) || kinds.set(s.kind, []).get(s.kind)).push(s);
  for (const Q of kinds.values()) { const n = men(Q), load = L.map(() => 0), cap = need.map(k => n * k / sum), put = (s, i) => { out.set(s, L[i]); load[i] += s.men.length; s[key] = sig; };
    for (const s of Q) if (s[key] === sig) { const i = L.indexOf(s.at_); if (i >= 0 && load[i] < Math.max(1, cap[i] * 1.6)) put(s, i); }
    const P = []; for (const s of Q) if (!out.has(s)) L.forEach((o, i) => P.push([H(s.lead.pos.x - o.x, s.lead.pos.z - o.z), s, i])); P.sort((a, b) => a[0] - b[0]); for (const [, s, i] of P) if (!out.has(s) && load[i] + s.men.length * .5 <= cap[i]) put(s, i); for (const s of Q) if (!out.has(s)) { let b = 0; for (let i = 1; i < L.length; i++) if (load[i] / cap[i] < load[b] / cap[b]) b = i; put(s, b); } }
  for (const [s, o] of out) s.at_ = o; return out;
}

/** flags the player chose for everybody: those not ours yet are attacked by the whole army, on each that is ours some stay */
function army(M, L, S, now) {
  const free_ = new Set(S), mine = L.filter(o => o.owner === M.id), rest = L.filter(o => o.owner !== M.id), total = men(S);
  for (const o of mine) { const hot = foes(M, o) > 0 || now - (o.contest || -99) < 12, want = Math.max(1, total * (hot ? .4 : .22) / Math.max(1, mine.length * .7)); let n = 0; for (const s of [...free_].sort((a, b) => H(a.lead.pos.x - o.x, a.lead.pos.z - o.z) - (a.at_ === o ? 60 : 0) - H(b.lead.pos.x - o.x, b.lead.pos.z - o.z) + (b.at_ === o ? 60 : 0))) { if (n >= want) break; free_.delete(s); s.at_ = o; to(M, s, o, true); n += s.men.length; } }
  if (rest.length) for (const [s, o] of share(M, [...free_], rest, 'ak_')) to(M, s, o, true); else for (const s of free_) if (s.army) free(s);
}

/** where a ship or an aircraft goes: only told once, so that it can fight there in its own way */
function fly(M, g, U, L) { U.forEach((u, i) => { const o = L[i % L.length]; if (!o) return; const k = `${g.id}/${Math.round(o.x / 12)}/${Math.round(o.z / 12)}`; if (u.gk_ === k) return; u.gk_ = k; M.guide(u, o, o.id ? o : null); }); }

/** several things at once: they divide, the strongest go to capture. Whoever has a job keeps it */
const worthOf = q => q.men ? q.men.reduce((a, m) => a + (m.down ? 0 : m.def.value * (.4 + .6 * m.hp / m.maxHp)), 0) : q.def.value;
function group(M, g, S, U, F, flag) {
  for (const s of S) s.gap = g.form === 'wide' ? 2.1 : g.form === 'close' ? .7 : null;
  const T = g.mode.split('+'); if (T.length < 2) return one(M, g, S, U, F, flag);
  if (S.length < T.length && !U.length) for (const s of S.slice().sort((a, b) => b.men.length - a.men.length)) { if (S.length >= T.length || s.men.length < 2) break; const n = M.split(s); if (n) { n.grp = g; S.push(n); } }
  const A = [...S, ...U], key = g.id + g.mode, W = new Map(A.map(q => [q, worthOf(q)])), sum = [...W.values()].reduce((a, b) => a + b, 0), quota = T.map(k => k === 'capture' ? .6 : .4 / Math.max(1, T.length - (T.includes('capture') ? 1 : 0))), load = T.map(() => 0), num = T.map(() => 0);
  for (const q of A) if (q.pk_ === key) { load[q.pi_] += W.get(q); num[q.pi_]++; } if (num.some((n, i) => !n) && A.length >= T.length) { for (const q of A) q.pk_ = null; load.fill(0); num.fill(0); }
  const N = A.filter(q => q.pk_ !== key).sort((a, b) => W.get(b) - W.get(a)); N.forEach((q, j) => { let i = 0; const left = N.length - j, bare = T.map((_, k) => k).filter(k => !num[k]); if (bare.length && bare.length >= left) i = bare[0]; else for (let k = 1; k < T.length; k++) if (load[k] / quota[k] < load[i] / quota[i] - 1e-6) i = k; q.pk_ = key; q.pi_ = i; load[i] += W.get(q); num[i]++; }); void sum;
  const mine = g.flags.filter(id => flag(id)?.owner === M.id), rest = g.flags.filter(id => !mine.includes(id));
  g.sub ||= {}; T.forEach((k, i) => { const c = g.sub[k] ||= { id: `${g.id}${k}`, mode: k, t0: g.t0, cur: null, x: g.x, z: g.z }; c.form = g.form; const fl = k === 'capture' ? rest : k === 'defend' ? mine : []; if (k !== 'defend' || fl.length || !c.auto || flag(c.flags?.[0])?.owner !== M.id) { c.flags = fl; c.auto = false; } one(M, c, S.filter(s => s.pi_ === i), U.filter(u => u.pi_ === i), F, flag); });
}
function one(M, g, S, U, F, flag) {
  const war = M.war, now = war.time, G = war.game, L = g.flags.map(flag).filter(Boolean), C = middle(S) || (U[0] && { x: U[0].pos.x, z: U[0].pos.z }); if (!C) return;
  const near = (A, p = C) => A.slice().sort((a, b) => H(a.x - p.x, a.z - p.z) - H(b.x - p.x, b.z - p.z)), open = F.filter(o => o.owner !== M.id), own = F.filter(o => o.owner === M.id), lands = M.intel.filter(q => !q.air && !q.sea);
  const ring = (x, z, R) => S.forEach((s, i) => { const n = S.length, a = i * 2.4, r = n > 1 ? Math.min(R, 7 + 7 * Math.sqrt(i)) : 0; force(M, s, 'order', x + Math.sin(a) * r, z + Math.cos(a) * r); });
  if (g.mode === 'go') { ring(g.x, g.z, 34); return fly(M, g, U, [g]); }
  if (g.mode === 'back') { if (!g.pts) { g.pts = new Map(); } for (const s of S) { let p = g.pts.get(s); if (!p) g.pts.set(s, p = safe(M, s.lead.pos, own)); force(M, s, 'order', p.x, p.z); } const p0 = g.home ||= safe(M, C, own); return fly(M, g, U, [p0]); }
  if (g.mode === 'hq') { const h = G?.kind === 'last' ? G.gate : null; if (!h) { g.mode = 'back'; return; } const e = near(lands, h)[0], a0 = e ? Math.atan2(e.x - h.x, e.z - h.z) : 0; if (!g.set || now > g.set) { g.set = now + 25; g.a0 = a0; } S.forEach((s, i) => { const a = g.a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .55, r = 30 + (i % 3) * 6; force(M, s, 'order', h.x + Math.sin(a) * r, h.z + Math.cos(a) * r); }); return fly(M, g, U, [h]); }
  if (g.mode === 'defend') { if (!L.length) { const o = near(own)[0] || near(F)[0]; if (!o) { g.mode = 'go'; g.x = C.x; g.z = C.z; return; } g.flags = [o.id]; g.auto = true; L.push(o); } if (g.form) { const hot = L.slice().sort((a, b) => (b.owner === M.id ? 0 : 40) + foes(M, b) - (a.owner === M.id ? 0 : 40) - foes(M, a))[0]; if (!g.cur || !L.includes(g.cur) || now > (g.till || 0) && foes(M, hot) > foes(M, g.cur) + 4) { g.cur = hot; g.till = now + 25; } const o = g.cur; S.forEach((s, i) => { const r = S.length > 1 ? Math.min(o.r * (g.form === 'wide' ? 1.05 : .45), (g.form === 'wide' ? 12 : 5) * Math.sqrt(i + 1)) : 0; force(M, s, o.owner === M.id ? 'defend' : 'capture', o.x + Math.sin(i * 2.4) * r, o.z + Math.cos(i * 2.4) * r, o); }); return fly(M, g, U, [o]); } // all at one flag, at the one in danger
    for (const [s, o] of share(M, S, L, 'gk2_')) to(M, s, o); return fly(M, g, U, L); }
  if (!F.length) { if (!lands.length) { for (const s of S) if (s.force) free(s); return; } if (!g.form) { for (const s of S) if (s.force) free(s); return; } if (!g.cur || now > g.till) { g.cur = near(lands)[0]; g.till = now + 12; } return march(M, g, S, U, g.cur, C, now); }
  if (!g.form) { const T = L.length ? L : near(open).slice(0, Math.max(1, Math.min(open.length, S.filter(foot).length + U.length))); if (!T.length) { for (const s of S) if (s.force) free(s); return; } for (const [s, o] of share(M, S, T, 'gk2_')) to(M, s, o); return fly(M, g, U, T); }
  // together: one flag after another
  const T = L.length ? L.filter(o => o.owner !== M.id) : open; let o = g.cur && F.includes(g.cur) ? g.cur : null; if (o && o.owner === M.id && now - (o.contest || -99) > 4 || o && L.length && !L.includes(o)) o = null; if (!o) o = T.slice().sort((a, b) => H(a.x - C.x, a.z - C.z) + foes(M, a) * 6 - H(b.x - C.x, b.z - C.z) - foes(M, b) * 6)[0] || near(L.length ? L : own)[0]; if (!o) return; if (o !== g.cur) { g.cur = o; g.t0 = now; } march(M, g, S, U, o, C, now);
}
/** they walk as one: first they come together, then whoever runs too far ahead waits for the others */
function march(M, g, S, U, o, C, now) {
  const flag = o.id !== undefined, D = S.map(s => H(s.lead.pos.x - o.x, s.lead.pos.z - o.z)), far = Math.max(...D, 0), wide = Math.max(...S.map(s => H(s.lead.pos.x - C.x, s.lead.pos.z - C.z)), 0), quiet = s => now - (s.contactT || -99) > 6;
  if (S.length > 1 && wide > 60 && now - g.t0 < 28 && Math.hypot(C.x - o.x, C.z - o.z) > 130) { g.gx ??= C.x; g.gz ??= C.z; S.forEach((s, i) => { if (D[i] < 110 || !quiet(s)) return flag ? to(M, s, o) : force(M, s, 'attack', o.x, o.z); force(M, s, 'order', g.gx + Math.sin(i * 2.4) * 12, g.gz + Math.cos(i * 2.4) * 12); }); return fly(M, g, U, [{ x: g.gx, z: g.gz }]); }
  g.gx = g.gz = undefined; S.forEach((s, i) => { const lead = far - D[i]; if (D[i] > 105 && quiet(s) && now - g.t0 < 150 && (s.wait_ ? lead > 38 : lead > 80)) { if (!s.wait_) { s.wait_ = { x: s.lead.pos.x, z: s.lead.pos.z }; } return force(M, s, 'order', s.wait_.x, s.wait_.z); } s.wait_ = null; if (!flag) return force(M, s, 'attack', o.x, o.z); const r = g.form === 'wide' && S.length > 1 ? Math.min(o.r * .8, 9 * Math.sqrt(i + 1)) : 0; r ? force(M, s, o.owner === M.id ? 'defend' : 'capture', o.x + Math.sin(i * 2.4) * r, o.z + Math.cos(i * 2.4) * r, o) : to(M, s, o); }); fly(M, g, U, [o]);
}
function safe(M, p, own) {
  const G = M.war.game; if (G?.kind === 'last' && G.home === M.id) return G.gate; const E = M.intel.filter(g => !g.air), far = q => E.length ? Math.min(...E.map(f => H(f.x - q.x, f.z - q.z))) : 999, a = own.filter(o => far(o) > 120 && H(o.x - p.x, o.z - p.z) < 480).sort((a, b) => H(a.x - p.x, a.z - p.z) - H(b.x - p.x, b.z - p.z))[0]; if (a) return { x: a.x, z: a.z };
  const e = E.sort((a, b) => H(a.x - p.x, a.z - p.z) - H(b.x - p.x, b.z - p.z))[0], q = e ? Math.atan2(p.x - e.x, p.z - e.z) : 0, k = e ? 130 : 0, c = v => Math.max(-760 - EXTRA, Math.min(760 + EXTRA, v)); return { x: c(p.x + Math.sin(q) * k), z: c(p.z + Math.cos(q) * k) };
}

/** the squads these units make up. A squad of which only some are meant divides: the others stay behind with their old order */
export function squadsOf(M, us) {
  M.organise(M.war.units.filter(u => u.team === M.id && u.alive)); const set = new Set(us), out = []; for (const s of [...M.squads]) { const A = s.men.filter(m => set.has(m)); if (!A.length) continue; if (A.length === s.men.length) { out.push(s); continue; }
    const q = { ...s, men: A, lead: A.find(m => !m.down) || A[0], id: ++M.war.ids, goal: null, force: null, grp: null, army: 0, orderT: 0 }; s.men = s.men.filter(m => !set.has(m)); if (!s.men.includes(s.lead)) s.lead = s.men.find(m => !m.down) || s.men[0]; for (const m of A) m.squad = q; M.squads.push(q); out.push(q); } return out;
}
/** a new order for these units */
export function giveGroup(M, us, o) {
  const g = makeGroup({ tm: M.id, t0: M.war.time, ...o }); for (const s of squadsOf(M, us)) { s.grp = g; s.army = 0; s.gap = null; s.pk_ = null; for (const m of s.men) m.kinG = null; s.gk2_ = s.wait_ = null; s.force = null; } for (const u of us) if (!u.squad && (u.def.kind === 'air' || u.def.kind === 'sea')) { u.grp = g; u.gk_ = ''; u.pk_ = null; }
  (M.grps ||= []).push(g); M.next = 0; return g;
}
/** they decide for themselves again */
export function freeUnits(M, us) {
  let n = 0; const sq = new Set(us.map(u => u.squad).filter(Boolean)), all = new Set(); for (const s of sq) { if (s.grp?.all) all.add(s.grp); if (s.force || s.grp) n++; s.grp = null; s.gap = null; s.bold = false; for (const m of s.men) m.kinG = null; s.army = 0; s.force = s.goal = null; s.doneT = 0; M.wake(s); }
  for (const u of us) if (!u.squad) { if (u.grp?.all) all.add(u.grp); if (u.grp || u.order || u.task) n++; u.grp = null; u.gk_ = ''; if (u.order) { u.order = null; u.route?.clear?.(); u.plan = null; } u.task = null; u.needP = null; u.nextThink = 0; } for (const g of all) g.all = false; M.next = 0; return n;
}
