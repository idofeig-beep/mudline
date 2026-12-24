// riders.js: the medieval army on horseback. Lancers gather in a wedge, ride down on the enemy knee to knee with their lances lowered, break through,
// turn round and come again. Mounted archers ride circles and shoot from the saddle. The elephant carries a tower full of archers and walks over everything.
import { Beast } from './beasts.js';
import { touch, loose, lob } from './medieval.js';
import { angTo } from './unit.js';
import { clamp, wrap, damp } from './rigmath.js';
const V = (x = 0, y = 0, z = 0) => ({ x, y, z }), hyp = Math.hypot, G = 9.8;

/** somebody who sits up there and shoots by himself */
export class Bowman {
  constructor(u, i, at) { this.u = u; this.i = i; this.at = at; this.aimed = null; this.t = 0; this.pull = 0; this.D = 1.5; this.up = 0; this.yaw = 0; this.pit = 0; this.goal = null; }
  pos(o = V()) { const u = this.u, c = Math.cos(u.yaw), s = Math.sin(u.yaw), a = this.at; o.x = u.pos.x + a[0] * c + a[2] * s; o.y = u.pos.y + a[1]; o.z = u.pos.z + a[2] * c - a[0] * s; return o; }
  choose() {
    const u = this.u, S = u.def.shot, war = u.war, p = u.pos; let b = null, bs = -1e9; for (const c of u.mind().near(p.x, p.z, S.range, 8, c => !c.u.submerged && !c.u.def.jet)) { const see = u.sees.has(c.u); if (!see || c.u.down) continue; if (c.u.def.kind === 'air' && c.u.pos.y > p.y + 40) continue; const a = Math.abs(wrap(angTo(p, c.u.pos) - u.yaw)); let s = (c.u.def.kind === 'man' ? 3 : c.u.def.flesh ? 2 : .4) - c.d / 60 + (c.u === this.aimed ? .8 : 0) + ((this.i * 7 + c.u.id * 13) % 10) * .16 - (S.back ? 0 : a > 2 ? 2 : 0); if (s > bs) { bs = s; b = c; } } this.aimed = b?.u || null; void war; return b;
  }
  step(dt) {
    const u = this.u, war = u.war, now = war.time, S = u.def.shot, P = u.pilot; if (P) { this.aimed = null; this.goal = P.aim; } else { if (now > (this.chT || 0)) { this.chT = now + .6; this.choose(); } this.goal = this.aimed?.alive ? this.aimed.pos : null; }
    this.up = damp(this.up, this.goal ? 1 : 0, 6, dt); if (!this.goal) { this.pull = 0; return; } const m = this.pos(this._m || (this._m = V())), t = this.aimed, d = hyp(this.goal.x - m.x, this.goal.z - m.z), T = d / 50, at = this._a || (this._a = V()); at.x = this.goal.x + (t ? t.vel.x * T : 0); at.z = this.goal.z + (t ? t.vel.z * T : 0); at.y = this.goal.y + (t ? Math.min(1.1, t.def.h * .5) : 0); const el = clamp(.06 + d / 340, .08, .62); this.el = el; this.yaw = wrap(Math.atan2(at.x - m.x, at.z - m.z) - u.yaw); this.pit = -el - Math.atan2(at.y - m.y, d) * .6;
    if (this.pull) { const k = (now - this.t0) / this.D; if (k > .86 && !this.off) { this.off = 1; this.let_go(m, at, d, el); } if (k >= 1) { this.pull = 0; this.t = now + S.rest * (.8 + war.rnd() * .5); } return; }
    if (now > this.t && this.up > .8 && d < S.range * 1.05 && (!P || P.fire)) { this.pull = 1; this.off = 0; this.t0 = now; this.D = S.draw * (P ? .8 : .92 + war.rnd() * .2); if (war.rnd() < .5) war.arsenal.after(this.D * .45, () => u.alive && war.audio.play('m_draw', m, { vol: .5 })); }
  }
  let_go(m, at, d, el) { const u = this.u, war = u.war, S = u.def.shot, r = war.rnd, g = () => (r() + r() + r() - 1.5) * 1.15, k = S.err + d * .010 + u.speed * .03, t = this.aimed, q = V(at.x + g() * k, at.y, at.z + g() * k), v = lob(m, q, el); if (!v) return; loose(war, u, V(m.x + Math.sin(u.yaw + this.yaw) * .7, m.y, m.z + Math.cos(u.yaw + this.yaw) * .7), q, el, { dmg: S.dmg, pen: S.pen, fire: t && t.def.kind !== 'man' && !(t.def.flesh && !t.def.hull) ? 1 : 0 }); war.audio.play('m_bow', m, { vol: .75, pitch: .95 + r() * .16 }); }
}

/** what all of them share: hooves, neighing, and riders who fall when the animal does */
class Mount extends Beast {
  crew = []; upsT = 0; upsK = 0;
  constructor(...a) { super(...a); this.crew = (this.def.bows || []).map((q, i) => new Bowman(this, i, q)); }
  drive(dt) { const g = this.def.gait; this.strideNow = g.vs ? clamp(g.vs[0] + this.speed * g.vs[1], g.vs[0], g.stride) : g.stride; { const q = this.direct, W = this.war.world, p = this.pos; if (q && !this.pilot) { const l = Math.min(7, hyp(q.x - p.x, q.z - p.z)), a = Math.atan2(q.x - p.x, q.z - p.z), x = p.x + Math.sin(a) * l, z = p.z + Math.cos(a) * l; if (W.depth(x, z) > .9 && W.ground(x, z, p.y + 1) < -.8 && W.depth(p.x, p.z) < .9) { this.direct = null; this.goT = 0; } } } super.drive(dt); }
  special(dt) { if (!this.alive) return; for (const b of this.crew) b.step(dt); this.more?.(dt); }
  /** those of the same kind around him, the leader first */
  band(R = 60) { const now = this.war.time; if (now < (this.bnT || 0) && this.bnd.every(u => u.alive)) return this.bnd; this.bnT = now + .7; const L = [this]; this.war.grid.each(this.pos.x, this.pos.z, R, u => { if (u !== this && u.team === this.team && u.alive && !u.pilot && u.def.id === this.def.id) L.push(u); }); L.sort((a, b) => a.id - b.id); return this.bnd = L; }
  braced(u) { return u.def.role === 'pike' && !u.down && (u.form === 'low' || u.form === 'level' || u.action === 'm_pike') && Math.abs(wrap(angTo(u.pos, this.pos) - u.yaw)) < .75; }
  die(h) { const war = this.war, p = this.pos, D = this.def, team = this.team, y = this.yaw; super.die(h); (this.def.throws || []).forEach((id, i) => { const a = y + (i % 2 ? 1 : -1) * (1.2 + i * .5), u = war.spawn(id, team, p.x + Math.sin(a) * (1 + D.size[0]), p.z + Math.cos(a) * (1 + D.size[0]), y); if (!u) return; u.hp = u.maxHp * (.35 + war.rnd() * .4); u.guest = this.guest; const d = V(Math.sin(a), .6, Math.cos(a)); war.arsenal.after(.02, () => { if (u.alive) u.knock?.({ dir: d, blast: D.h > 3 ? 1.2 : .7, at: { ...u.pos } }); }); }); }
  /** in step with the leader: his place is `x` to the left and `z` behind him */
  keep(L, x, z) { const now = this.war.time, p = this.pos, c = Math.cos(L.yaw), s = Math.sin(L.yaw), tx = L.pos.x + x * c + z * s, tz = L.pos.z + z * c - x * s, d = hyp(tx - p.x, tz - p.z); this.off_ = d; if (d > 22) { this.direct = null; if (!this.route.pts || now > this.goT) { this.goT = now + 1.2; if (!this.go(tx, tz, this.def.spd, { tol: 3 })) this.direct = { x: tx, z: tz, v: this.def.spd }; } return d; } this.route.clear(); this.want = 0; if (d < .7 && L.speed < .6) { this.direct = null; this.faceTo = L.yaw; return d; } const k = Math.min(8, L.speed * .9); this.direct = { x: tx + Math.sin(L.yaw) * k, z: tz + Math.cos(L.yaw) * k, v: clamp(L.speed + (d - .3) * 1.1 * Math.sign((tx - p.x) * s + (tz - p.z) * c + .4), .8, this.def.spd * 1.1) }; return d; }
}

// ================================================================================================ the Lancer
const wedge = i => { const r = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2), k = i - r * (r + 1) / 2; return [(k - r / 2) * 2.9, -r * 3.1]; };
export class Lancer extends Mount {
  rush = null; rT = 0; hitL = new Map(); lance = 0; rally = null; fT = 0; wait = 0;
  mind_(c) {
    const now = this.war.time, p = this.pos, war = this.war; if (this.rush) return true; const L = this.band(), lead = L[0], i = L.indexOf(this);
    if (this.rally) { const q = this.rally, d = hyp(q.x - p.x, q.z - p.z); if (now > q.t || d < 9) { this.rally = null; this.route.clear(); } else { this.status = 'Riding round for the next charge'; this.look = q; this.direct = null; if (!this.route.pts || now > this.goT) { this.goT = now + 1.4; if (!this.go(q.x, q.z, this.def.spd * .95, { tol: 3 })) this.rally = null; } return true; } }
    if (now < this.fT) return false; // hand to hand
    if (lead !== this) { this.look = c || null; const w = wedge(i); if (lead.rush || lead.rally) { if (!c) return false; } else { this.status = lead.wait ? 'Closing up for the charge' : 'Riding in formation'; if (lead.dist(this) < 60) { this.keep(lead, w[0], w[1]); return true; } } }
    if (!c) { this.wait = 0; return false; } this.look = c; const d = c.d, seen = this.sees.has(c.u); if (d < 15 && seen) { this.wait = 0; if (this.gap(c.u) < 5) { this.fT = now + 3; return false; } }
    if (d < 88 && seen) { // form up, facing them, then go
      const a = angTo(p, c), e = Math.abs(wrap(a - this.yaw)); if (!this.wait) this.wait = now; this.halt(); this.direct = null; this.faceTo = a; this.status = 'Forming a wedge'; const ready = L.every(u => u === this || u.off_ < 2.2 || u.dist(this) > 45); if (e < .25 && (ready && now - this.wait > .8 || now - this.wait > 4.5 || d < 34 || now - this.lastHit < 1.5)) this.sound_(L, a, d); return true;
    }
    this.wait = 0; return false;
  }
  sound_(L, a, d) { const war = this.war, now = war.time; this.wait = 0; const near = L.filter(u => !u.rush && !u.rally && u.dist(this) < 42); if (near.length > 1) { war.audio.play('m_horn', this.pos, { vol: 1.1, pitch: 1.12 }); war.arsenal.after(.7, () => war.audio.play('m_charge', this.pos, { vol: .8 })); } for (const u of near) u.go_(a, d); void now; }
  go_(a, d) { const now = this.war.time; this.route.clear(); this.rush = { a, t: now + clamp((d + 30) / (this.def.spd * 1.35), 1.6, 8) + .8, t0: now, s: 0 }; this.hitL.clear(); this.status = 'Charging'; }
  more(dt) {
    const R = this.rush, war = this.war, now = war.time, p = this.pos, P = this.pilot, near = R || this.wait || now < this.fT || P && (P.fire || P.run); this.lance = damp(this.lance, R || P && P.run ? 1 : now < this.fT ? .9 : near ? .12 : 0, R ? 3.2 : 4, dt); if (!R) { this.sprint = P ? 1 : 1; return; }
    if (P) R.a = P.yaw; else { const u = this.prey; if (u?.alive && this.gap(u) > 5) { const e = wrap(angTo(p, u.pos) - R.a); if (Math.abs(e) < .7) R.a += clamp(e, -.45 * dt, .45 * dt); } }
    const run = clamp((now - R.t0) / 2.2, 0, 1), v = this.def.spd * (.75 + .75 * run); this.sprint = 1.5; this.direct = { x: p.x + Math.sin(R.a) * 40, z: p.z + Math.cos(R.a) * 40, v }; if (this.speed > 9 && now > (this.rmb || 0)) { this.rmb = now + .9; } R.s = this.speed < 3 && now - R.t0 > 1.2 ? R.s + dt : 0;
    { const W = war.world, l = 7 + this.speed * .5, x = p.x + Math.sin(this.yaw) * l, z = p.z + Math.cos(this.yaw) * l; if (W.depth(x, z) > .8 && W.ground(x, z, p.y + 1) < -.7) return this.over(false); } if (now > R.t || R.s > .45) return this.over(R.s > .45); if (this.speed < 4.5) return; const s = Math.sin(this.yaw), c = Math.cos(this.yaw), q = {}; let stop = 0;
    war.grid.each(p.x + s * 2, p.z + c * 2, 9, u => { if (u.team === this.team || !u.alive || u.inside || u.def.kind === 'air' && u.pos.y > p.y + 2.5 || (this.hitL.get(u) || 0) > now) return; touch(p, u, q); const dx = q.x - p.x, dz = q.z - p.z, z = dx * s + dz * c, x = dx * c - dz * s, man = u.def.kind === 'man'; if (man && u.down) { if (hyp(x, z) > 1.1) return; } if (z < -.8 || z > (R.used ? 1.8 : 4) || Math.abs(x) > (z > 1.9 ? .75 : 1.0) + (man ? .1 : 0)) return;
      if (this.braced(u) && z < 4) { this.hitL.set(u, now + 2); stop = 1; war.arsenal.damage(this, { dmg: 420, pen: 16, by: u, w: { id: 'blade', cal: 20 }, dir: V(-s, .1, -c), at: V(p.x + s * 1.2, p.y + 1.3, p.z + c * 1.2), face: 'front', low: true }); war.audio.play('m_break', u.pos, { vol: .9 }); return; }
      if (!R.used && z > 1.5) { R.used = now; this.hitL.set(u, now + 1.2); this.wound(u, { k: 'lance', dmg: 560 * (this.speed / 13), pen: 17, push: 11, cal: 40 }, 1); war.audio.play(man ? 'm_clang' : 'm_steel', u.pos, { vol: 1.1 }); if (war.rnd() < .5) { war.audio.play('m_break', u.pos, { vol: .7, pitch: 1.3 }); war.fx.debris?.(V(u.pos.x, p.y + 1.4, u.pos.z), 5, .5, V(s * 4, 2.5, c * 4), 'wood'); } } else if (z < 1.9) { this.hitL.set(u, now + 1.4); this.wound(u, { k: 'trample', dmg: man ? 105 : 90, pen: 8, push: man ? 9 : 4, cal: 40 }, clamp(this.speed / 12, .4, 1.1)); war.audio.play('hit_body', p, { vol: .9 }); this.vel.x *= .93; this.vel.z *= .93; } if (!man && u.def.size[0] * u.def.size[1] > 2.4) stop = 2; });
    if (R.used && now - R.used > .7) R.used = 0; if (stop) { this.vel.x *= .25; this.vel.z *= .25; this.over(true); this.strike({ k: 'rear', anim: 'slam', T: 1.3, at: .5, r: 0, dmg: 0, cd: .1, snd: stop === 1 ? 'm_neigh' : undefined }, null, V(p.x + s * 3, p.y, p.z + c * 3)); }
  }
  over(stuck) {
    const now = this.war.time, p = this.pos, L = this.band(); this.rush = null; this.direct = null; this.sprint = 1; if (stuck && !this.pilot) { this.fT = now + 3.5 + this.war.rnd() * 2; this.rT = this.fT; this.again = 1; return; } if (this.pilot) return; this.away(L);
  }
  /** a place behind the enemy where everybody turns and closes up again */
  away(L) { const war = this.war, now = war.time, p = this.pos, o = L.find(u => u !== this && u.rally && now - u.rally.t0 < 5); if (o) { this.rally = { ...o.rally }; return; } const near = this.mind().near(p.x, p.z, 120, 12, c => c.u.def.kind !== 'air'); let cx = 0, cz = 0; for (const c of near) { cx += c.x; cz += c.z; } const n = near.length || 1, a = near.length ? Math.atan2(p.x - cx / n, p.z - cz / n) : this.yaw; for (const k of [0, .6, -.6, 1.2, -1.2]) { const x = p.x + Math.sin(a + k) * 42, z = p.z + Math.cos(a + k) * 42, q = war.world.nav.nearest('track', x, z, 12); if (q && hyp(q.x - p.x, q.z - p.z) > 22) { this.rally = { x: q.x, z: q.z, t: now + 8, t0: now }; return; } } }
  think() { super.think(); const now = this.war.time; if (this.again && now > this.fT && !this.rush) { this.again = 0; if (!this.pilot && this.alive) this.away(this.band()); } }
  drivePilot(dt) { const P = this.pilot, now = this.war.time; this.look = P.aim; this.can = this.rush ? 'Charging' : 'Hold the lance low and ride them down'; if (P.fire && !this.rush && now > this.rT) { this.rT = now + 2.4; this.go_(P.yaw, 26); return; } void dt; }
  drive(dt) { if (this.rush && this.pilot) { const P = this.pilot; this.pilot = null; super.drive(dt); this.pilot = P; } else super.drive(dt); }
}

// ================================================================================================ the Horse Archer
/** never lets anybody come close: rides round the enemy with him on the left side, shoots at a gallop, and backwards when he is chased */
export class Skirmisher extends Mount {
  mind_(c) {
    const war = this.war, now = war.time, p = this.pos, L = this.band(45), i = L.indexOf(this); if (!c) { const lead = L[0]; this.look = null; if (lead !== this && lead.dist(this) < 60 && !(lead.prey)) { this.status = 'Riding with the others'; this.keep(lead, (i % 2 ? 1 : -1) * 2.6 * Math.ceil(i / 2), -2.2 * i); return true; } return false; }
    const R = this.def.ring, d = c.d, near = this.mind().near(p.x, p.z, 30, 4, q => q.u.def.kind !== 'air')[0]; this.look = null; if (d > R * 1.9) return false; if (now < this.orbT && this.route.pts && !(near && now > (this.scT || 0))) { this.status = near ? 'Shooting while he gets away' : 'Circling and shooting'; return true; }
    this.orbT = now + 1.6 + war.rnd() * .8; let a = Math.atan2(p.x - c.x, p.z - c.z), r = R * (.85 + (i % 3) * .14); if (near) { this.scT = now + 1.2; const b = Math.atan2(p.x - near.x, p.z - near.z); a = b; const x = p.x + Math.sin(a + .5) * 34, z = p.z + Math.cos(a + .5) * 34, n = war.world.nav.nearest('track', x, z, 14); if (n && this.go(n.x, n.z, this.def.spd * 1.05, { tol: 3 })) { this.direct = null; this.status = 'Shooting while he gets away'; return true; } }
    for (const k of [this.side * .62, this.side * .3, -this.side * .6, -this.side * 1.1]) { const x = c.x + Math.sin(a + k) * r, z = c.z + Math.cos(a + k) * r, n = war.world.nav.nearest('track', x, z, 12); if (!n || hyp(n.x - p.x, n.z - p.z) < 6) continue; if (this.go(n.x, n.z, this.def.spd * .78, { tol: 4 })) { if (Math.sign(k) !== this.side) this.side = Math.sign(k); this.direct = null; this.status = 'Circling and shooting'; return true; } } return false;
  }
  constructor(...a) { super(...a); this.side = 1; }
  tryStrike() { return false; }
  drivePilot() { const P = this.pilot; this.look = null; this.can = 'Shoot while you ride'; void P; }
}

// ================================================================================================ the War Elephant
export class Elephant extends Mount {
  mad = 0; madT = 0; swT = 0;
  mind_(c) {
    const war = this.war, now = war.time, p = this.pos; if (this.mad) { this.status = 'Running wild'; return true; } if (!c) { // walks with the host
      return false; }
    this.look = c; this.status = 'Trampling on'; if (c.u.def.kind === 'man' && c.d < 26 && this.sees.has(c.u) && !this.act) { const e = Math.abs(wrap(angTo(p, c.u.pos) - this.yaw)); if (e < .5 && c.d > 6) { this.route.clear(); this.direct = { x: c.u.pos.x + Math.sin(this.yaw) * 9, z: c.u.pos.z + Math.cos(this.yaw) * 9, v: this.def.spd }; return true; } } return false;
  }
  /** the trunk takes a man round the waist and throws him over the lines */
  toss(A) { const war = this.war, u = A.u, s = Math.sin(this.yaw), c = Math.cos(this.yaw); if (!u?.alive || this.gap(u) > 3.4 || u.def.kind !== 'man') return; const a = this.yaw + (war.rnd() - .5) * 1.4; this.wound(u, { k: 'trunk', dmg: 170, pen: 20, push: 3, cal: 40 }, 1); u.knock?.({ dir: V(Math.sin(a), 1.1, Math.cos(a)), blast: 1.9, at: { ...u.pos } }); war.audio.play('hit_body', u.pos, { vol: 1.2 }); void s; void c; }
  more(dt) {
    const war = this.war, now = war.time, p = this.pos; if (!this.mad && this.hp < this.maxHp * .2 && !this.pilot) { this.mad = 1; this.madT = now + 11; this.madA = this.lastHitBy ? Math.atan2(p.x - this.lastHitBy.pos.x, p.z - this.lastHitBy.pos.z) + (war.rnd() - .5) : war.rnd() * 6.28; war.audio.play('m_trumpet', p, { vol: 1.3, pitch: 1.12 }); this.route.clear(); }
    if (this.mad === 1) { this.sprint = 1.45; this.madA += Math.sin(now * .9 + this.id) * .5 * dt; const s = Math.sin(this.madA), c = Math.cos(this.madA); if (this.speed < 2 && now > this.madT - 10) this.madA += 1.8 * dt; this.direct = { x: p.x + s * 30, z: p.z + c * 30, v: this.def.spd * 1.45 }; this.crush(true); if (now > this.madT) { this.mad = 2; this.sprint = 1; this.direct = null; } } else if (this.speed > 2.2) this.crush(false); if (this.mad === 2) this.mad = 3;
  }
  /** walks over whoever is in front of its feet; when it runs wild it does not ask whose men they are */
  crush(all) { const war = this.war, now = war.time, p = this.pos, s = Math.sin(this.yaw), c = Math.cos(this.yaw); if (now < this.swT) return; this.swT = now + .12; war.grid.each(p.x + s * 1.4, p.z + c * 1.4, 6, u => { if (u === this || !u.alive || u.inside || !all && u.team === this.team || u.def.kind === 'air' || (u.tramT || 0) > now) return; const dx = u.pos.x - p.x, dz = u.pos.z - p.z, x = dx * c - dz * s, z = dx * s + dz * c, r = u.def.size ? u.def.size[0] * .8 : .3; if (Math.abs(x) > 1.15 + r || z < -2.6 || z > 3.1 + r) return; u.tramT = now + 1.2; const man = u.def.kind === 'man'; this.wound(u, { k: 'stomp', dmg: man ? 240 : 170, pen: 16, push: man ? 7 : 6, cal: 60 }, clamp(this.speed / 5, .5, 1.3)); war.audio.play('hit_body', u.pos, { vol: 1 }); }); }
  taste(u, d, s) { return super.taste(u, d, s); }
}
export const RIDERS = { cavalry: Lancer, rider: Skirmisher, elephant: Elephant };
