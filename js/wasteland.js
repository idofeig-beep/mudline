// wasteland.js: how the Wasteland fights. Acid that goes on eating after the hit, small turrets that look after themselves, a man in a steel
// frame, a gun on four legs and the giant that has to turn its whole body to aim.
import { Man } from './men.js';
import { Machine } from './machines.js';
import { Heli } from './aircraft.js';
import { Walker, charged } from './future.js';
import { angTo } from './unit.js';
import { clamp, wrap, damp } from './rigmath.js';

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
      s.t = now + .5 + s.i * .04; let b = null, bs = -1e9; for (const [e, v] of this.sees) { if (!e.alive || e.down || e.submerged || now - v.t > 1.4) continue; const D = this.dist(e); if (D > d.range || Math.abs(wrap(angTo(p, e.pos) - base - rest)) > q.arc) continue; if (e.def.kind === 'air' && !d.air) continue; const k = -D / 80 + (e === this.target ? -1 : 0) + (e === s.u ? .7 : 0) + (e.def.id === 'antitank' ? 2 : 0) + (e.def.kind === 'air' ? 1.8 : e.def.kind === 'man' ? 1.1 : .4) - (this.sub.some(o => o !== s && o.u === e) ? .6 : 0); if (k > bs) { bs = k; b = e; } } s.u = b;
    }
    const t = s.u, at = this._tt || (this._tt = {}); let y = rest, el = 0; const sb = Math.sin(base), cb = Math.cos(base), hx = p.x + q.at[0] * cb + q.at[2] * sb, hz = p.z + q.at[2] * cb - q.at[0] * sb, hy = p.y + q.at[1] + (this.belly && q.on === 'turret' ? this.belly() - this.def.leg.y : 0);
    if (t) { const T = this.dist(t) / d.speed; t.aimPoint(at); at.x += t.vel.x * T; at.y += (t.vel.y || 0) * T; at.z += t.vel.z * T; const X = at.x - hx, Z = at.z - hz; y = rest + clamp(wrap(Math.atan2(X, Z) - base - rest), -q.arc, q.arc); el = clamp(Math.atan2(at.y - hy, Math.hypot(X, Z)) + Math.cos(y) * this.pitch - Math.sin(y) * this.roll, -.25, 1.25); }
    const ey = wrap(y - s.y), ep = el - s.p; s.y = wrap(s.y + clamp(ey * 8 * dt, -2.1 * dt, 2.1 * dt)); s.p += clamp(ep * 8 * dt, -1.7 * dt, 1.7 * dt); if (!t || Math.max(Math.abs(ey), Math.abs(ep)) > .06 || !this.ready(w)) return;
    const m = this.view?.fresh && this.view.muzzle(this.def.subs.length > 1 ? 'sub' + s.i : w.id) || { x: hx + Math.sin(base + s.y) * 1.4, y: hy + .1, z: hz + Math.cos(base + s.y) * 1.4 }; if (war.world.los(m.x, m.y, m.z, at.x, at.y, at.z) < .12 || war.arsenal.blocked(this, m.x, m.y, m.z, at.x, at.y, at.z, 1)) { w.next = now + .35; return; }
    war.arsenal.shoot(this, w, m, at, d.err * (this.dist(t) > d.best ? 1.35 : 1) * (t.def.kind === 'air' ? 1.2 : 1), t); this.spent(w); this.view?.shot('sub');
  }
};

/** tanks and trucks */
export class Wheels extends manned(Machine) { }
/** rockets that find men, machines and aircraft. Keeps its distance */
export class Hailstorm extends manned(Machine) {
  gunFor(e, d) { const w = this.w[0]; return !e.submerged && d < w.def.range && d > w.def.min ? w : null; }
  fightMove(c, L) { const war = this.war, now = war.time, D = this.def; if (c.d < 130 && !c.u.down) { this.fightAway(c, 260); return; } if (this.sees.has(c.u) || this.target) { this.mode = 'fight'; this.halt(); this.lostC = now; this.status = this.target ? 'Launching rockets' : 'Waiting for a target'; if (Math.abs(this.turret) > 1.9 && now - (this.reT || 0) > 7) { this.reT = now; } return; } super.fightMove(c, L); }
}

// ================================================================================================ walking guns
class Brawler extends manned(Walker) {
  /** walks at the enemy until everything is in reach, then moves around him while the guns work */
  brawl(c, R, F) {
    const war = this.war, now = war.time, D = this.def, vis = this.sees.has(c.u), q = this.goalLeft(); this.mode = 'fight'; this.faceY = angTo(this.pos, c); this.sitW = 0; if (this.revT > now) { this.status = 'Backing off'; return; }
    if (q?.far && !(vis && c.d < 80 && c.u.def.kind !== 'man') && this.go(q.g.x, q.g.z, D.spd * (vis ? .6 : .9))) { this.status = q.name ? 'Pushing to ' + q.name : 'Attacking'; return; }
    if (vis) { this.lostC = now; if (c.d > R * 1.25 && this.go(c.x, c.z, D.spd * .75)) { this.status = 'Closing in'; return; } if (now - this.lastHit < 1.5 && c.u.def.kind !== 'man' && war.rnd() < .5) this.sitW = 1; if (this.circle(c, R, D.spd * F)) this.status = 'Firing on the move'; else { this.halt(); this.faceTo = this.faceY; this.status = 'All guns firing'; } return; }
    if (now - (this.lostC || 0) < 2) { this.halt(); this.faceTo = this.faceY; this.status = 'Watching for the enemy'; return; } if (!this.route.pts || now > (this.pushT || 0)) { this.pushT = now + 7; const n = war.world.nav.nearest('foot', c.x, c.z, 30); if (n) this.go(n.x, n.z, D.spd * .75); else this.march(); } this.status = 'Hunting them down';
  }
}
export class Hulk extends Brawler { fightMove(c) { this.brawl(c, c.u.def.kind === 'man' ? 70 : 105, .55); } }
export class Tick extends Brawler { fightMove(c) { this.brawl(c, c.u.def.kind === 'man' ? 110 : 170, .5); } }

// ================================================================================================ the giant
export class Doomsday extends manned(charged(Machine)) {
  gunFor(e, d) { const w = this.w[0]; if (e.submerged || e.def.kind === 'air' && !(e.def.wide && e.speed < 12) || d > w.def.range || d < w.def.min) return null; return e.def.kind === 'man' && d < 200 && this.war.rnd() < .6 ? null : w; }
  /** the barrel only swings a few degrees: the tracks do the rest */
  aimWorld(at, dt) { const p = this.pos, F = this.def.yawFix, y = wrap(Math.atan2(at.x - p.x, at.z - p.z) - this.yaw), e = super.aimWorld(at, dt); this.turret = clamp(this.turret, -F, F); if (Math.abs(y) > F * .7) this.turnTo = Math.atan2(at.x - p.x, at.z - p.z); else if (Math.abs(y) < F * .3) this.turnTo = null; return Math.max(e, Math.abs(wrap(y - this.turret))); }
  turnTo = null;
  drive(dt) { const P = this.pilot; if (!P && this.turnTo !== null && !(this.want > 0) && this.target) this.faceTo = this.turnTo; if (P && !P.turn && !P.fwd && this.turnTo !== null) { const e = wrap(this.turnTo - this.yaw); this.yaw = wrap(this.yaw + clamp(e, -this.def.turn * .8 * dt, this.def.turn * .8 * dt)); } super.drive(dt); }
  gunnery(dt) { if (this.w[0].chg && this.war.time - this.w[0].chgL < .3) { this.want = 0; this.route.clear(); } super.gunnery(dt); }
  fightMove(c, L) { const now = this.war.time, D = this.def; this.mode = 'fight'; if (this.target) { this.halt(); this.lostC = now; this.status = this.chargeK() > 0 ? 'Charging the gun' : 'Taking aim'; return; } if (now - (this.lostC || 0) < 3) { this.halt(); return; } if (c.d > 150 && this.go(c.x, c.z, D.spd * .8, { tol: 20 })) { this.status = 'Rolling forward'; return; } this.halt(); this.faceTo = angTo(this.pos, c); this.status = 'Waiting for a clear shot'; }
  hurt(h, k, ratio) { super.hurt(h, k, ratio); if (this.lostTrack && !h.mine && k < this.maxHp * .08) { this.lostTrack = 0; this.view?.tracks(0); } this.jam = 0; }
}
export const WASTE = { purger: Man, warden: Man, hulk: Hulk, outrider: Wheels, tick: Tick, corroder: Wheels, hailstorm: Hailstorm, vulture: Heli, crusher: Wheels, doomsday: Doomsday };
