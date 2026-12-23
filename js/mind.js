// mind.js: what a team knows and wants. Shared contacts (spotting with radio delay), squads, and the commander that
// sends squads and vehicles to attack, flank, capture, defend or hold.
import { clamp } from './rigmath.js';

// ------------------------------------------------------------------ perception of a single unit, called every ~0.4 s
export function sense(war, u, dt) {
  const T = war.minds[u.team], W = war.world, now = war.time, S = u.sees, sight = u.def.sight * (u.down ? .35 : 1), eye = u.eye(), sy = Math.sin(u.lookYaw ?? u.yaw), cy = Math.cos(u.lookYaw ?? u.yaw); let tests = 0; const maxT = u.def.kind === 'man' ? 7 : 10, blind = u._blind || (u._blind = new Map());
  for (const [e, s] of S) if (!e.alive || e.inside || now - s.t > 3) S.delete(e);
  const L = u._cand || (u._cand = []); L.length = 0;
  for (const e of war.units) {
    if (e.team === u.team || !e.alive || e.inside) continue; const dx = e.pos.x - u.pos.x, dz = e.pos.z - u.pos.z, d2 = dx * dx + dz * dz, air = e.def.kind === 'air'; let R = sight; if (e.def.sig > 2) R *= 1.25; if (air && u.def.aa) R *= 1.3; if (d2 > R * R) continue; if (e.submerged && !(d2 < 200 * 200 && (u.def.kind === 'sea' || u.def.heli))) continue;
    const d = Math.sqrt(d2) || 1, cone = (dx * sy + dz * cy) / d, fire = now - e.firedAt < 1.2 ? 3.2 : 1, mv = e.speed > 1.2 ? 1.5 : 1; let sig = e.def.sig * fire * mv; if (e.def.kind === 'man') sig *= e.bodyH < .6 ? .36 : e.bodyH < 1.25 ? .62 : 1; if (e.submerged) sig *= .5; if (e.def.kind === 'man' && u.def.kind === 'veh') sig *= u.def.id === 'matv' ? .8 : .5; if (u.def.kind === 'air' && !u.def.role?.startsWith('k')) sig *= 1.6;
    const p = Math.pow(R * .42 / d, 1.5) * sig * (cone > .5 ? 1 : cone > 0 ? .6 : d < 16 ? .7 : fire > 1 && d < 130 ? .5 : .16) * (u.supp > .6 ? .6 : 1); L.push(e, p, d, S.has(e) || u.target === e ? 6 : now - (blind.get(e.id) || -9) < 1.1 ? .08 : 1); } // whoever was behind a wall a moment ago waits, so that the one in the open gets looked at
  // look at the most noticeable ones first
  for (let k = 0; k < maxT; k++) {
    let b = -1, bp = .0; for (let i = 0; i < L.length; i += 4) if (L[i + 1] * L[i + 3] > bp) { bp = L[i + 1] * L[i + 3]; b = i; } if (b < 0) break; const e = L[b], d = L[b + 2]; bp = L[b + 1]; L[b + 1] = -1; const known = S.has(e);
    const h = e.def.kind === 'man' ? e.bodyH : e.def.h; let v = W.los(eye.x, eye.y, eye.z, e.pos.x, e.pos.y + h * (e.def.kind === 'sea' ? 1.1 : .75), e.pos.z); if (v < .22 && e.def.kind === 'man' && h > 1) v = Math.max(v, W.los(eye.x, eye.y, eye.z, e.pos.x, e.pos.y + h - .12, e.pos.z) * .8);
    if (v < .4 && e.def.kind !== 'man') { const g = e.def.size[1] * .8, s1 = Math.sin(e.yaw) * g, c1 = Math.cos(e.yaw) * g, y = e.pos.y + h * .8; v = Math.max(v, W.los(eye.x, eye.y, eye.z, e.pos.x + s1, y, e.pos.z + c1), W.los(eye.x, eye.y, eye.z, e.pos.x - s1, y, e.pos.z - c1)); } // a bow or a barrel end sticking out is enough
    if (v > 0 && v < .3 && (u.def.kind === 'air' || e.def.kind === 'veh' && d < 90)) v = .3; if (v < .2) { blind.set(e.id, now); if (blind.size > 60) blind.clear(); if (known && now - S.get(e).t > .7) S.delete(e); continue; }
    const q = known || v > .5 && d < (e.def.kind === 'man' ? 30 : 70) && (e.pos.x - u.pos.x) * sy + (e.pos.z - u.pos.z) * cy > -d * .2 ? 1 : (u.notice.get(e.id) || 0) + bp * v * dt * (T.fresh(e, 5) ? 3 : 1); if (q < 1) { u.notice.set(e.id, q); continue; } u.notice.delete(e.id);
    let s = S.get(e); if (!s) { S.set(e, s = { t: now, v, first: now }); if (!T.fresh(e, 25)) { war.emit('spotted', { unit: e, by: u }); if (u.def.kind === 'man' && d < 160 && war.rnd() < .5) war.audio.play(e.def.id === 'sniper' ? 'shout_sniper' : e.def.id === 'antitank' ? 'shout_rpg' : war.rnd() < .25 ? 'shout_engage' : 'shout_contact', u.pos, { vol: .9 }); } } s.t = now; s.v = v; T.see(u, e);
  }
  if (u.notice.size > 40) u.notice.clear();
}

export class Mind {
  constructor(war, id) { this.war = war; this.id = id; this.contacts = new Map(); this.squads = []; this.next = 0; this.score = { alive: 0, lost: 0, kills: 0, outposts: 0 }; this.intel = []; this.intelT = -99; this.kick = war.rnd() * .5; this.reserve = new Map(); }
  see(by, e) { const now = this.war.time; let c = this.contacts.get(e); if (!c) { const quick = Math.hypot(by.pos.x - e.pos.x, by.pos.z - e.pos.z) < 80 ? .3 : 1; this.contacts.set(e, c = { u: e, born: now, share: now + (.6 + this.war.rnd() * 1.6) * quick }); } else if (now - c.t > 20) c.share = now + .6 + this.war.rnd() * 1.6; c.x = e.pos.x; c.y = e.pos.y; c.z = e.pos.z; c.t = now; c.tr = now; c.q = 1; c.by = by; c.vx = e.vel.x; c.vz = e.vel.z; }
  rumor(e, jitter, q = .5) { const now = this.war.time, r = this.war.rnd; let c = this.contacts.get(e); if (c && now - c.t < 4) return; if (!c) this.contacts.set(e, c = { u: e, born: now, t: -99, share: now + 1 }); const a = r() * 6.28, d = r() * jitter; c.x = e.pos.x + Math.cos(a) * d; c.z = e.pos.z + Math.sin(a) * d; c.y = this.war.world.ground(c.x, c.z); c.tr = now; c.q = q; c.vx = c.vz = 0; }
  fresh(e, age) { const c = this.contacts.get(e); return c && this.war.time - c.t < age ? c : null; }
  // contacts a unit may act on: seen or heard recently and already reported over the radio
  near(x, z, r, age = 25, fn = null) { const now = this.war.time, o = []; for (const c of this.contacts.values()) { if (!c.u.alive || c.u.inside || now - c.tr > age || now < c.share) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < r && (!fn || fn(c))) { c.d = d; o.push(c); } } return o.sort((a, b) => a.d - b.d); }

  // ------------------------------------------------------------------ command
  update(dt) {
    const war = this.war, now = war.time; if (now < this.next) return; this.next = now + 1; for (const [e, c] of this.contacts) if (!e.alive || now - c.tr > 90) this.contacts.delete(e);
    for (const [k, r] of this.reserve) if (r.t < now) this.reserve.delete(k);
    const mine = war.units.filter(u => u.team === this.id && u.alive), foes = war.units.filter(u => u.team !== this.id && u.alive && !u.inside); this.score.alive = mine.length; this.mine = mine;
    // rough intelligence so that forces find each other: enemy groups are known to about 50 m, renewed slowly
    const few = foes.length <= 3 && now > 60; if (now - this.intelT > (few ? 7 : 16) && now > 2.5) { this.intelT = now; const G = []; for (const f of foes) { if (f.submerged) continue; let g = G.find(g => Math.hypot(g.x - f.pos.x, g.z - f.pos.z) < 90 && g.air === (f.def.kind === 'air')); if (!g) G.push(g = { x: f.pos.x, z: f.pos.z, n: 0, v: 0, air: f.def.kind === 'air', sea: f.def.kind === 'sea', L: [] }); g.n++; g.v += f.def.value; g.L.push(f); g.x += (f.pos.x - g.x) / g.n; g.z += (f.pos.z - g.z) / g.n; } for (const g of G) { const a = war.rnd() * 6.28, d = few ? war.rnd() * 9 : 12 + war.rnd() * 34; g.x += Math.cos(a) * d; g.z += Math.sin(a) * d; } this.intel = G; }
    for (const g of this.intel) { g.L = g.L.filter(f => f.alive); g.v = g.L.reduce((a, f) => a + f.def.value, 0); } this.intel = this.intel.filter(g => g.L.length);
    this.organise(mine); this.myV = mine.reduce((a, u) => a + u.def.value * (.4 + .6 * u.hp / u.maxHp), 0); this.foeV = foes.reduce((a, u) => a + u.def.value, 0) || 0;
    for (const s of this.squads) if (now > (s.orderT || 0)) this.order(s);
  }
  organise(mine) {
    for (const s of this.squads) { s.men = s.men.filter(m => m.alive && m.team === this.id && m.squad === s); if (!s.men.includes(s.lead) || s.lead.down) s.lead = s.men.find(m => !m.down && m.def.kind !== 'x') || s.men[0]; }
    this.squads = this.squads.filter(s => s.men.length);
    for (const u of mine) { if (u.squad || u.inside || u.solo) continue; const kind = u.def.kind === 'man' ? 'foot' : u.def.arty || u.def.aa && u.def.kind === 'veh' ? 'support' : u.def.kind === 'veh' ? 'armor' : 'x'; if (kind === 'x') continue; const max = kind === 'foot' ? 8 : kind === 'armor' ? 4 : 1; let best = null, bd = kind === 'foot' ? 45 : 90; for (const s of this.squads) if (s.kind === kind && s.men.length < max && s.dom === u.def.domain) { const d = Math.hypot(s.lead.pos.x - u.pos.x, s.lead.pos.z - u.pos.z); if (d < bd) { bd = d; best = s; } } if (!best) { best = { kind, men: [], lead: u, id: ++this.war.ids, dom: u.def.domain, born: this.war.time, contactT: -99, x: u.pos.x, z: u.pos.z, orderT: this.war.time + .4 + this.war.rnd() * .8 }; this.squads.push(best); } best.men.push(u); u.squad = best; }
    // tiny leftovers join bigger squads
    for (const s of this.squads) if (s.kind === 'foot' && s.men.length <= 2) { const o = this.squads.find(q => q !== s && q.kind === 'foot' && q.men.length + s.men.length <= 8 && Math.hypot(q.lead.pos.x - s.lead.pos.x, q.lead.pos.z - s.lead.pos.z) < 40); if (o) { for (const m of s.men) { m.squad = o; o.men.push(m); } s.men.length = 0; } }
    this.squads = this.squads.filter(s => s.men.length);
  }
  strength(s) { return s.men.reduce((a, m) => a + (m.down ? 0 : m.def.value * (.4 + .6 * m.hp / m.maxHp)), 0); }
  order(s) {
    const war = this.war, W = war.world, now = war.time, r = war.rnd, L = s.lead, x = L.pos.x, z = L.pos.z, V = this.strength(s), foot = s.kind === 'foot', kind = L.navKind(); s.orderT = now + 7 + r() * 6;
    const opts = [], add = (type, X, Z, v, o) => { const d = Math.hypot(X - x, Z - z); let sc = v - d / (o?.o ? 340 : 230); if (s.goal && s.goal.type === type && Math.hypot(s.goal.x - X, s.goal.z - Z) < 60) sc += .7; const crowd = this.squads.reduce((a, q) => a + (q !== s && q.goal && q.kind === s.kind && Math.hypot(q.goal.x - X, q.goal.z - Z) < 50 ? 1 : 0), 0); sc -= crowd * (type === 'capture' ? (o.hot ? .7 : 1.5) : type === 'defend' ? .9 : .35); opts.push({ type, x: X, z: Z, sc, ...o }); };
    // flags are what the battle is about: an enemy is only worth leaving them for when he is close by
    const F = W.outposts || [], held = {}; for (const o of F) if (o.owner) held[o.owner] = (held[o.owner] || 0) + 1; const own = held[this.id] || 0, behind = Object.keys(held).some(t => t !== this.id && held[t] >= own + 1); const ratio = this.myV / Math.max(1, this.foeV); s.weak = ratio < .55;
    if (s.kind === 'support') { // stay behind the friends, within reach of the enemy
      const g = this.intel.filter(g => L.def.aa ? g.air : !g.air).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0], fr = this.squads.filter(q => q !== s && q.kind !== 'support')[0]; const want = L.def.arty ? 420 : 190; let X = x, Z = z; if (fr) { X = fr.lead.pos.x; Z = fr.lead.pos.z; } if (g) { const dx = X - g.x, dz = Z - g.z, d = Math.hypot(dx, dz) || 1, back = fr ? (L.def.arty ? 110 : 45) : 0, R = Math.max(d + back, L.def.arty ? 240 : 90); const d0 = Math.hypot(x - g.x, z - g.z); if (!fr && d0 > (L.def.arty ? 1200 : L.def.id === 'gepard' ? 260 : 600)) { X = g.x + dx / d * want; Z = g.z + dz / d * want; } else if (fr) { X = g.x + dx / d * R; Z = g.z + dz / d * R; } else { X = x; Z = z; } } this.send(s, { type: 'support', x: X, z: Z }, kind); s.orderT = now + 18; return; }
    for (const g of this.intel) { if (g.air && !(L.def.aa)) continue; if (g.sea && foot) continue; const adv = clamp(V / Math.max(1, g.v), .15, 3); const dg = Math.hypot(g.x - x, g.z - z), free = F.length && own < F.length; add('attack', g.x, g.z, (free && dg > 90 ? 2.5 : 3.1) + Math.min(1.2, adv * .5) - (adv < .35 ? .8 : 0), { v: g.v }); }
    if (foot || s.kind === 'armor') for (const o of W.outposts || []) { const mine = o.owner === this.id, foeNear = this.intel.some(g => !g.air && Math.hypot(g.x - o.x, g.z - o.z) < 130), taken = o.owner !== null && !mine; const losing = mine && (o.progress < .97 || now - (o.contest || -99) < 6); if (!mine) add('capture', o.x, o.z, (foot ? 4.5 : 3.9) + (taken ? .5 : 0) + (behind ? .4 : 0), { o, hot: foeNear }); else if (losing) add('defend', o.x, o.z, 5.2, { o }); else if (foeNear) add('defend', o.x, o.z, 3.7 + (s.weak ? .6 : 0), { o }); else if (o.lostT && now - o.lostT < 60) add('defend', o.x, o.z, 2.4, { o }); else if (!this.intel.length) add('defend', o.x, o.z, 1.6 + r() * .6, { o }); }
    if (!opts.length) { // nobody left to fight: patrol around
      const a = r() * 6.28, d = 25 + r() * 45; this.send(s, { type: 'patrol', x: x + Math.cos(a) * d, z: z + Math.sin(a) * d }, kind); s.orderT = now + 25 + r() * 20; return; }
    opts.sort((a, b) => b.sc - a.sc); for (const o of opts.slice(0, 4)) if (this.send(s, o, kind)) return; const o = opts[0]; this.fallback(s, o, kind);
  }
  send(s, o, kind) { const W = this.war.world, L = s.lead, n = W.nav.nearest(kind, o.x, o.z, 36, W.nav.region(kind, L.pos.x, L.pos.z) || 0); if (!n) return false; const same = s.goal && s.goal.type === o.type && Math.hypot(s.goal.x - n.x, s.goal.z - n.z) < 14; s.goal = { type: o.type, x: n.x, z: n.z, o: o.o, t: same ? s.goal.t : this.war.time }; if (!same) { s.path = null; s.arrived = 0; } return true; }
  // cannot reach it: go to the closest reachable shore instead
  fallback(s, o, kind) { const W = this.war.world, L = s.lead, reg = W.nav.region(kind, L.pos.x, L.pos.z); for (let k = 0; k <= 14; k++) { const t = k / 14, x = o.x + (L.pos.x - o.x) * t, z = o.z + (L.pos.z - o.z) * t, n = W.nav.nearest(kind, x, z, 40, reg || 0); if (n) { s.goal = { type: 'overwatch', x: n.x, z: n.z, t: this.war.time }; s.path = null; s.orderT = this.war.time + 20; return; } } }
  // cover reservations
  claim(id, u, t = 6) { this.reserve.set(id, { u, t: this.war.time + t }); }
  taken(id, u) { const r = this.reserve.get(id); return r && r.u !== u && r.u.alive && r.t > this.war.time; }
}
