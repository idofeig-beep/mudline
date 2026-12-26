// wasteland.js: how the Wasteland fights. Acid that goes on eating after the hit, small turrets that look after themselves, a man in a steel
// frame, a gun on four legs and the giant that has to turn its whole body to aim.
import { Man } from './men.js';
import { Machine } from './machines.js';
import { Heli } from './aircraft.js';
import { Walker, charged, Glider } from './future.js';
import { angTo } from './unit.js';
import { clamp, wrap, damp } from './rigmath.js';
import { mendRate } from './pilot.js';

// ================================================================================================ repairs
/** Purgers and wardens patch up every machine of their own when nobody shoots at them. They have to kneel right beside it, and it stands still meanwhile */
class Hand extends Man {
  mend = null; mendT = 0; tapT = 0; skipM = null; skipMT = 0;
  safe() { const now = this.war.time; return now - this.contactT > 4 && now - this.lastNear > 4 && now - this.lastHit > 5; }
  free(m) { return m?.alive && m.team === this.team && !m.inside && m.def.grp === this.def.grp && m.def.kind !== 'man' && (m.def.kind !== 'air' || m.landed || m.pad) && this.war.time - m.lastHit > 4; }
  drop() { this.mend = null; if (this.action === 'repair') this.action = null; return false; }
  fixer() {
    const war = this.war, now = war.time, p = this.pos; if (this.down || this.inside) return false; if (!this.safe()) return this.drop();
    if (this.mend && (!this.free(this.mend) || this.mend.hp >= this.mend.maxHp * .985)) this.drop();
    if (!this.mend) { if (now < this.mendT) return false; this.mendT = now + 2.4 / this.def.mends + war.rnd(); if (war.rnd() > this.def.mends) return false; let b = null, bs = 1e9; for (const u of war.units) { if (u === this.skipM && now < this.skipMT || !this.free(u) || u.hp > u.maxHp * .86 && !u.lostTrack) continue; const d = this.dist(u); if (d > 120 || u.speed > 6 && d > 40) continue; if ((u.hands || []).filter(q => q !== this && q.alive && q.mend === u).length > 2) continue; const k = d * (.4 + u.hp / u.maxHp); if (k < bs) { bs = k; b = u; } } if (!b) return false; this.mend = b; b.hands = (b.hands || []).filter(q => q.alive && q.mend === b && q !== this).concat(this); this.goT = now; }
    const m = this.mend, sz = m.def.size, c = Math.cos(m.yaw), s = Math.sin(m.yaw), dx = p.x - m.pos.x, dz = p.z - m.pos.z, u = dx * c - dz * s, v = dx * s + dz * c, i = Math.max(0, m.hands.indexOf(this)); this.mode = 'engineer'; this.hide = false; this.aim = null; this.target = null; this.up = 0; this.lean = 0; if (this.dist(m) < 45) m.wantFix = now;
    const ox = Math.max(0, Math.abs(u) - sz[0]), oz = Math.max(0, Math.abs(v) - sz[1]), off = Math.hypot(ox, oz), side = u < 0 ? -1 : 1; // how far he is from its plates
    if (off > (this.action === 'repair' ? 2.5 : 1.3)) { this.action = null; this.setStance('stand'); this.status = 'Going to repair'; const V = clamp(v, -sz[1] * .7, sz[1] * .7) + (i - 1) * .8 * (m.hands.length > 1 ? 1 : 0), U = side * (sz[0] + .75), x = m.pos.x + U * c + V * s, z = m.pos.z - U * s + V * c; if (!this.go(x, z, off > 14 ? this.def.spd : 3.4, { tol: .5 }) && off > 2.6 || now - this.goT > 45) { this.skipM = m; this.skipMT = now + 20; this.mendT = now + 3; return this.drop(); } if (off < 3 && !this.route.pts) { this.pos.x += (x - p.x) * .18; this.pos.z += (z - p.z) * .18; } return true; }
    this.goT = now; this.stop(); this.setStance('crouch'); this.face = Math.atan2(m.pos.x + clamp(v, -sz[1], sz[1]) * s - p.x, m.pos.z + clamp(v, -sz[1], sz[1]) * c - p.z); if (m.speed > 1.2) { this.status = 'Waiting for the machine'; if (this.action === 'repair') this.action = null; return true; } if (this.action !== 'repair') this.act('repair', 4); this.status = `Repairing ${m.def.name}`; return true;
  }
  tick(dt) { super.tick(dt); const m = this.mend, war = this.war; if (!m || this.action !== 'repair' || this.pilot || this.down || !m.alive || !this.alive) return; m.hp = Math.min(m.maxHp, m.hp + mendRate(m) * dt); if (m.hp > m.maxHp * .5) m.fix?.();
    if (war.time > this.tapT) { this.tapT = war.time + .35 + war.rnd() * .7; const p = this.pos, x = p.x + Math.sin(this.face) * .85, z = p.z + Math.cos(this.face) * .85, y = p.y + .75 + war.rnd() * .3; war.fx.weld?.({ x, y, z }, { x: -Math.sin(this.face), y: .5, z: -Math.cos(this.face) }); if (war.rnd() < .5) war.audio.play('impact_metal', { x, y, z }, { vol: .22, pitch: 1.2 + war.rnd() * .5 }); } }
}
/** the nearest man who could patch this machine up */
const handFor = (m, R) => { let b = null, bd = R; for (const u of m.war.units) if (u.def.mends && u.team === m.team && u.alive && !u.down && !u.inside && !u.pilot && u.def.grp === m.def.grp && u.safe() && (!u.mend || u.mend === m)) { const d = m.dist(u); if (d < bd) { bd = d; b = u; } } return b; };
/** a damaged machine drives to them once it is out of the fight, and holds still while they work */
const patched = C => class extends C {
  seekT = 0; hand = null;
  think() { if (!this.pilot && this.beMended()) return; super.think(); }
  beMended() {
    const war = this.war, now = war.time, q = this.hp / this.maxHp; if (this.def.kind === 'air') return false; if (now - this.lastHit < 4 || this.cg0) { this.hand = null; return false; }
    if (this.wantFix && now - this.wantFix < 1.5 && q < .985) { this.halt(); this.faceTo = null; this.status = 'Being repaired'; this.hand = null; return true; }
    if (q > .72 || this.lostTrack) { this.hand = null; return false; } if (this.target && this.sees.has(this.target) && now - this.engT < 5) { this.hand = null; return false; } // still shooting at somebody
    if (this.hand && (!this.hand.alive || this.hand.down || !this.hand.safe() || this.hand.mend && this.hand.mend !== this)) this.hand = null;
    if (!this.hand && now > this.seekT) { this.seekT = now + 3 + war.rnd() * 2; this.hand = handFor(this, 130); } const h = this.hand; if (!h) return false; const d = this.dist(h); if (d < this.def.size[1] + 7) { this.halt(); this.status = 'Waiting for repairs'; if (!h.mend) h.mendT = 0; return true; }
    if (this.go(h.pos.x, h.pos.z, this.def.spd * .7, { tol: this.def.size[1] + 5 })) { this.status = 'Driving to a repair'; return true; } this.hand = null; this.seekT = now + 12; return false;
  }
};

// ================================================================================================ small turrets
/** def.subs: [{w: which weapon, p: its part, on: 'hull' | 'turret', arc: how far it turns from its rest, rest, at: [x, y, z]}]. Each finds its own target */
const manned = C => class extends C {
  sub;
  constructor(...a) { super(...a); this.sub = (this.def.subs || []).map((s, i) => ({ y: s.rest || 0, p: 0, t: 0, u: null, i })); }
  tick(dt) { super.tick(dt); if (this.alive) for (const s of this.sub) this.turretStep(s, this.def.subs[s.i], dt); }
  gunFor(e, d) {
    if (e.submerged) return null; const w = this.w[0], D = w.def, k = e.def.kind; if (d > D.range || d < (D.min || 0)) return null; if (k === 'air') return D.air && (e.def.heli || e.def.role === 'kamikaze' || e.def.grp || this.def.aa || d < 320) ? w : null;
    if (k === 'man' && D.cal > 100 && this.sub.length && d < 150 && this.id % 3 && !(e.def.value > 3)) return null; return w;
  }
  turretStep(s, q, dt) {
    const war = this.war, now = war.time, w = this.w[q.w], d = w.def, p = this.pos, base = this.yaw + (q.on === 'turret' ? this.turret : 0), rest = q.rest || 0;
    if (now > s.t || s.u && !s.u.alive) {
      s.t = now + .5 + s.i * .04; let b = null, bs = -1e9; for (const [e, v] of this.sees) { if (!e.alive || e.down || e.submerged || now - v.t > 1.4) continue; const D = this.dist(e); if (D > d.range || Math.abs(wrap(angTo(p, e.pos) - base - rest)) > q.arc) continue; if (e.def.kind === 'air' && (!d.air || D > (d.airR || 1e9))) continue; const k = -D / 80 + (e === this.target ? -1 : 0) + (e === s.u ? .7 : 0) + (e.def.id === 'antitank' ? 2 : 0) + (e.def.kind === 'air' ? 1.8 : e.def.kind === 'man' ? 1.1 : .4) - (this.sub.some(o => o !== s && o.u === e) ? .6 : 0); if (k > bs) { bs = k; b = e; } } s.u = b;
    }
    const t = s.u, at = this._tt || (this._tt = {}); let y = rest, el = 0; const sb = Math.sin(base), cb = Math.cos(base), hx = p.x + q.at[0] * cb + q.at[2] * sb, hz = p.z + q.at[2] * cb - q.at[0] * sb, hy = p.y + q.at[1] + (this.belly && q.on === 'turret' ? this.belly() - this.def.leg.y : 0);
    if (t) { const T = this.dist(t) / d.speed; t.aimPoint(at); at.x += t.vel.x * T; at.y += (t.vel.y || 0) * T; at.z += t.vel.z * T; const X = at.x - hx, Z = at.z - hz; y = rest + clamp(wrap(Math.atan2(X, Z) - base - rest), -q.arc, q.arc); el = clamp(Math.atan2(at.y - hy, Math.hypot(X, Z)) + Math.cos(y) * this.pitch - Math.sin(y) * this.roll, -.25, 1.25); }
    const ey = wrap(y - s.y), ep = el - s.p; s.y = wrap(s.y + clamp(ey * 8 * dt, -2.1 * dt, 2.1 * dt)); s.p += clamp(ep * 8 * dt, -1.7 * dt, 1.7 * dt); if (!t || Math.max(Math.abs(ey), Math.abs(ep)) > .06 || !this.ready(w)) return;
    const m = this.view?.fresh && this.view.muzzle(this.def.subs.length > 1 ? 'sub' + s.i : w.id) || { x: hx + Math.sin(base + s.y) * 1.4, y: hy + .1, z: hz + Math.cos(base + s.y) * 1.4 }; if (war.world.los(m.x, m.y, m.z, at.x, at.y, at.z) < .12 || war.arsenal.blocked(this, m.x, m.y, m.z, at.x, at.y, at.z, 1)) { w.next = now + .35; return; }
    war.arsenal.shoot(this, w, m, at, d.err * (this.dist(t) > d.best ? 1.35 : 1) * (t.def.kind === 'air' ? d.airErr || 1.2 : 1), t); this.spent(w); this.view?.shot('sub');
  }
};

/** tanks and trucks */
export class Wheels extends patched(manned(Machine)) { }
/** a battle tank that burns: its gun throws one long beam of acid and has to cool down afterwards */
export class Corroder extends patched(manned(Machine)) {
  burn = {}; heat = 0; vent = 0; onT = 0;
  muzzle(which) { return super.muzzle(which === 'hbeam' ? 'acbeam' : which); }
  gunnery(dt) { Glider.prototype.laser.call(this, dt); }
  cooling(dt) { if (this.burn.on) { this.burn.on = false; } if (this.vent > 0) { this.vent -= dt / this.w[0].def.cool; if (this.vent <= 0) { this.vent = 0; this.heat = 0; } } }
  tick(dt) { super.tick(dt); if (this.pilot && !this.pilot.w) this.can = this.vent > 0 ? 'The gun is cooling' : `Heat ${Math.round(this.heat * 100)}%`; }
}
/** rockets that find men, machines and aircraft. Keeps its distance */
export class Hailstorm extends patched(manned(Machine)) {
  /** slow enough to go on firing while it backs away */
  fightAway(c, R) { const S = this.def; if (this.w[0].total > 0 && this.w[0].next - this.war.time < 4) { this.def = this.slowD ||= { ...S, spd: S.spd * .6 }; super.fightAway(c, R); this.def = S; } else super.fightAway(c, R); }
  /** the rockets find their way by themselves: the box only has to point roughly there, and up into the sky for a far target */
  aimWorld(at, dt) { const t = this.target; if (t?.alive && t.def.kind !== 'air') { const d = Math.hypot(at.x - this.pos.x, at.z - this.pos.z); if (d > this.w[0].def.loft) at = { x: at.x, y: this.pos.y + 3 + d * 1.35, z: at.z }; } return super.aimWorld(at, dt) * .2; }
  gunFor(e, d) { const w = this.w[0], k = e.def.kind !== 'air' ? 1 : e.speed > 60 ? .6 : 1.25; return !e.submerged && d < w.def.range * k && d > w.def.min ? w : null; }
  choose() { // helicopters and airships come first
    let b = null, bd = 1e9; for (const [e, v] of this.sees) { if (!e.alive || e.def.kind !== 'air' || e.speed > 60 || this.war.time - v.t > 3) continue; const d = this.dist(e); if (d < bd && this.gunFor(e, d)) { b = e; bd = d; } } if (b) { this.target = b; this.tw = this.w[0]; return { u: b, w: this.tw, d: bd }; } return super.choose(); }
  fightMove(c, L) { const war = this.war, now = war.time, D = this.def; if (c.d < 80 && !c.u.down) { this.mode = 'fight'; this.fightAway(c, 200); this.status = this.target ? 'Pulling back and firing' : 'Pulling back'; return; } if (this.sees.has(c.u) || this.target) { this.mode = 'fight'; this.halt(); this.lostC = now; this.status = this.target ? 'Launching rockets' : 'Waiting for a target'; if (Math.abs(this.turret) > 1.9 && now - (this.reT || 0) > 7) { this.reT = now; } return; } super.fightMove(c, L); }
}

// ================================================================================================ walking guns
class Brawler extends patched(manned(Walker)) {
  /** walks at the enemy until everything is in reach, then moves around him while the guns work */
  brawl(c, R, F) {
    const war = this.war, now = war.time, D = this.def, vis = this.sees.has(c.u), q = this.goalLeft(); this.mode = 'fight'; this.faceY = angTo(this.pos, c); this.sitW = 0; if (this.revT > now) { this.status = 'Backing off'; return; }
    if (q?.far && !(vis && c.d < 80 && c.u.def.kind !== 'man') && this.go(q.g.x, q.g.z, D.spd * (vis ? .6 : .9))) { this.status = q.name ? 'Pushing to ' + q.name : 'Attacking'; return; }
    if (vis) { this.lostC = now; if (c.d > R * 1.25 && this.go(c.x, c.z, D.spd * .75)) { this.status = 'Closing in'; return; } if (now - this.lastHit < 1.5 && c.u.def.kind !== 'man' && war.rnd() < .5) this.sitW = 1; if (this.circle(c, R, D.spd * F)) this.status = 'Firing on the move'; else { this.halt(); this.faceTo = this.faceY; this.status = 'All guns firing'; } return; }
    if (now - (this.lostC || 0) < 2) { this.halt(); this.faceTo = this.faceY; this.status = 'Watching for the enemy'; return; } if (!this.route.pts || now > (this.pushT || 0)) { this.pushT = now + 7; const n = war.world.nav.nearest('foot', c.x, c.z, 30); if (n) this.go(n.x, n.z, D.spd * .75); else this.march(); } this.status = 'Hunting them down';
  }
}
export class Hulk extends Brawler { fightMove(c) { this.brawl(c, c.u.def.kind === 'man' ? 80 : 130, .6); } }

// ================================================================================================ the giant
/** the longest gun there is. Once it has begun to charge it goes on charging, whatever happens around it, and then it fires */
export class Doomsday extends patched(manned(Machine)) {
  turnTo = null; cg0 = 0; cgL = 0;
  gunFor(e, d) { const w = this.w[0]; if (e.submerged || e.def.kind === 'air' && !(e.def.wide && e.speed < 12) || d > w.def.range || d < w.def.min || e === this.skip && this.war.time < this.skipT) return null; return w; }
  choose() { const t = this.target, now = this.war.time, s = t && this.sees.get(t); if (this.cg0 && t?.alive && s && now - s.t < 4 && this.gunFor(t, this.dist(t))) { this.tw = this.w[0]; return { u: t, w: this.tw, d: this.dist(t) }; } return super.choose(); }
  /** the barrel swings far to both sides; what lies further back, the tracks turn towards */
  aimWorld(at, dt) { const p = this.pos, F = this.def.yawFix, y = wrap(Math.atan2(at.x - p.x, at.z - p.z) - this.yaw), e = super.aimWorld(at, dt); this.turret = clamp(this.turret, -F, F); if (Math.abs(y) > F * .8) this.turnTo = Math.atan2(at.x - p.x, at.z - p.z); else if (Math.abs(y) < F * .5) this.turnTo = null; return Math.max(e, Math.abs(wrap(y - this.turret))); }
  begin() { const w = this.w[0], now = this.war.time; this.cgL = now; if (this.cg0 || !super.ready(w)) return; this.cg0 = now; this.war.audio.play(w.def.csnd, this.pos, { vol: w.def.cvol || .7 }); }
  ready(w) { if (!super.ready(w)) return false; if (w !== this.w[0]) return true; this.begin(); return this.war.time - this.cg0 >= w.def.charge; }
  spent(w) { super.spent(w); if (w === this.w[0]) this.cg0 = 0; }
  chargeK() { return this.cg0 ? clamp((this.war.time - this.cg0) / this.w[0].def.charge, 0, 1) : 0; }
  tick(dt) { const P = this.pilot, now = this.war.time; if (this.cg0) { if (P) { this.cgL = now; if (!P.w && now - this.cg0 >= this.w[0].def.charge) P.fire = true; } /* one click is enough: it charges and fires by itself */ else if (now - this.cgL > 3) this.cg0 = 0; } super.tick(dt); }
  drive(dt) { const P = this.pilot; if (!P && this.turnTo !== null && !(this.want > 0) && this.target) this.faceTo = this.turnTo; if (P && !P.turn && !P.fwd && this.turnTo !== null) { const e = wrap(this.turnTo - this.yaw); this.yaw = wrap(this.yaw + clamp(e, -this.def.turn * .8 * dt, this.def.turn * .8 * dt)); } super.drive(dt); }
  gunnery(dt) {
    const war = this.war, now = war.time, w = this.w[0], D = w.def; if (now > (this.tgtT || 0)) { this.tgtT = now + .35; this.choose(); } const t = this.target; if (!t?.alive || !this.tw) return super.gunnery(dt);
    const d = this.dist(t), left = Math.max(0, this.cg0 ? D.charge - (now - this.cg0) : 0), T = d / D.speed + left, at = this._at || (this._at = {}); t.aimPoint(at); at.x += t.vel.x * T; at.z += t.vel.z * T; const e = this.aimWorld(at, dt); if (e > .45) return; if (!this.ready(w) || e > .03) return;
    const m = this.muzzle('doom'), L = Math.hypot(at.x - m.x, at.y - m.y, at.z - m.z) || 1, h = war.world.ray(m.x, m.y, m.z, (at.x - m.x) / L, (at.y - m.y) / L, (at.z - m.z) / L, Math.min(L, 55)); if (h && h.kind !== 'tree' && h.kind !== 'water' && h.t < 45 || war.arsenal.blocked(this, m.x, m.y, m.z, at.x, at.y, at.z, 2.5)) { this.noLos = (this.noLos || 0) + dt; if (this.noLos > 3) { this.noLos = 0; this.skip = t; this.skipT = now + 6; this.choose(); } return; } this.noLos = 0; // trees do not stop a shell of this size
    war.arsenal.shoot(this, w, m, at, D.err * (1 + this.speed / this.def.spd), t); this.spent(w); this.shots++; this.engT = now; this.recoil = 1; this.swayV += Math.cos(this.turret) * .5; this.view?.shot('main'); this.status = 'Firing'; war.arsenal.after(2, () => this.alive && this.view?.near && war.audio.play('reload_cannon', this.pos, { vol: .7, pitch: .7 }));
  }
  fightMove(c, L) { const now = this.war.time, D = this.def; this.mode = 'fight'; if (this.target) { this.lostC = now; this.status = this.chargeK() > 0 ? 'Charging the gun' : this.w[0].next > now ? 'Reloading the gun' : 'Taking aim'; const d = this.dist(this.target); if (this.chargeK() > .55 && !(this.noLos > .5) || d < 420 && !(this.noLos > .5)) this.halt(); else if (this.go(this.target.pos.x, this.target.pos.z, D.spd * .7, { tol: 20 })) return; this.halt(); return; } if (now - (this.lostC || 0) < 3) { this.halt(); return; } if (c.d > 120 && this.go(c.x, c.z, D.spd * .85, { tol: 20 })) { this.status = 'Rolling forward'; return; } this.halt(); this.faceTo = angTo(this.pos, c); this.status = 'Waiting for a clear shot'; }
  hurt(h, k, ratio) { super.hurt(h, k, ratio); if (this.lostTrack && !h.mine && k < this.maxHp * .08) { this.lostTrack = 0; this.view?.tracks(0); } this.jam = 0; }
}
// ================================================================================================ the gunship
/** does not dart in and out like the others: it comes close, hangs around its victim and fires with everything until nothing is left */
export class Vulture extends Heli {
  pad = null; padT = 0;
  /** badly hurt and nobody around: now and then it comes down beside the men and lets them work on it */
  comeDown() {
    const war = this.war, now = war.time, p = this.pos, M = this.mind(), q = this.hp / this.maxHp, L = this.pad; if (now - this.lastHit < 3 || now - (this.warned || -9) < 3 || now < this.breakT) { if (L) { this.pad = null; this.padT = now + 25; this.hold = false; this.settle = 0; } return false; }
    if (!L) { if (q > .55 || now < this.padT) return false; this.padT = now + 9 + war.rnd() * 8; const h = war.rnd() < .7 && handFor(this, 320); if (!h) return false; if (!this.quiet(h.pos, 90) && war.rnd() > .15) return false; const z = this.findLZ({ x: h.pos.x, z: h.pos.z, R: [7, 34] }); if (!z) return false; this.pad = { x: z.x, z: z.z, t: now + 75, h }; return this.comeDown(); }
    if (q > .97 || now > L.t || !L.h.alive && !(this.hands || []).some(u => u.alive && u.mend === this)) { this.pad = null; this.padT = now + 20; this.hold = false; this.settle = 0; return false; }
    this.target = null; this.phase = null; const d = Math.hypot(L.x - p.x, L.z - p.z); if (d > 24 && !L.in) { this.move(L.x, L.z, this.def.spd * .7, d > 150 ? this.def.alt * .7 : 15); this.status = 'Flying to a repair'; L.t = now + 75; return true; }
    this.move(L.x, L.z, 5, 6); this.status = 'Landing for repairs'; if (d < 5 || L.in) { L.in = 1; this.settle = .05; this.face = this.yaw; if (p.y - this.floor(p.x, p.z) < .9) { this.hold = true; this.wantFix = now; this.status = (this.hands || []).some(u => u.action === 'repair' && u.mend === this) ? 'Being repaired' : 'Waiting for repairs'; } } return true;
  }
  think() {
    if (this.spool >= .8 && !this.pilot) { this.settle = 0; this.hold = false; this.face = null; if (this.comeDown() || !(this.hp < this.maxHp * .34) && this.subHunt()) return; }
    const war = this.war, now = war.time, p = this.pos, D = this.def, low = this.hp < this.maxHp * .22; if (!low) { this.scare = 0; this.sore = false; } if (this.spool < .8 || low || now < this.breakT && this.brk || now - (this.warned || -9) < .5) return super.think();
    let c = this.best(u => u.def.kind !== 'air', 1100); const air = [...this.sees].find(([e]) => e.alive && e.def.kind === 'air' && !e.def.jet && this.dist(e) < 330); if (air && (!c || c.d > 240 || this.id % 2)) c = { u: air[0], x: air[0].pos.x, z: air[0].pos.z, d: this.dist(air[0]) }; if (!c) { this.phase = null; return super.think(); }
    const R = c.u.def.kind === 'man' ? 105 : c.u.def.kind === 'air' ? 170 : 145, seen = this.sees.has(c.u); this.settle = 0; this.hold = false; this.phase = 'fire'; this.target = seen ? c.u : this.target?.alive && this.sees.has(this.target) ? this.target : null; const aT = angTo(p, this.target?.pos || c); this.face = aT; if (now > (this.orbT || 0)) { this.orbT = now + 7 + war.rnd() * 9; if (war.rnd() < .5) this.orb *= -1; }
    const a = Math.atan2(p.x - c.x, p.z - c.z), far = c.d > R * 1.7, b = a + (far ? 0 : this.orb * .34); this.move(c.x + Math.sin(b) * R, c.z + Math.cos(b) * R, far ? D.spd * .95 : 13, D.alt * (c.u.def.kind === 'man' ? .8 : 1)); if (far) this.status = 'Closing in'; else if (!/^Firing/.test(this.status) || !this.target) this.status = this.target ? 'Hunting it down' : 'Searching for targets';
  }
}
export const WASTE = { purger: Hand, warden: Hand, hulk: Hulk, outrider: Wheels, corroder: Corroder, hailstorm: Hailstorm, vulture: Vulture, crusher: Wheels, doomsday: Doomsday };
