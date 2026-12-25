// unit.js: what every unit has in common, plus the helper that steers along a navigation path.
import { WPN } from './defs.js';
import { clamp, wrap } from './rigmath.js';

export class Unit {
  pilot = null; can = ''; aimErr = 0; guest = false; acid = 0; corr = 0; acidBy = null; acidT = -99; acidN = 0; alive; bodyH; born; boss; carer; ciwsAim; ciwsT; crawlTo; crew; danger; dead; deadT; def; down; dying; fail; fall; firedAt; flareT; flares; fwd; goal; gone; heading; heardBy; hp; i; id; inside; kills; lastHit; lastHitBy; lastShot; lookYaw; lostT; maxHp; mount; moving; nextSense; nextThink; noiseT; notice; pos; prev; pts; px; pz; sees; solo; speed; spent_; squad; stampQ; status; stuckT; submerged; supp; t; target; team; tended; threatM; u; up; vel; view; w; wantFix; war; warned; yaw; // declared up front: keeps the objects fast
  constructor(war, def, team, x, y, z, yaw) {
    this.war = war; this.id = ++war.ids; this.def = def; this.team = team; this.pos = { x, y, z }; this.vel = { x: 0, y: 0, z: 0 }; this.prev = { x, y, z, yaw }; this.yaw = yaw; this.speed = 0; this.hp = this.maxHp = def.hp; this.alive = true; this.down = false; this.status = 'Ready'; this.target = null; this.kills = 0; this.crew = def.crewN || 1; this.sees = new Map(); this.notice = new Map(); this.firedAt = -99; this.lastShot = -99; this.lastHit = -99; this.supp = 0; this.bodyH = def.h; this.nextThink = war.time + war.rnd() * .3; this.nextSense = war.time + war.rnd() * .4; this.born = war.time; this.flares = def.flares || 0; this.stampQ = 0; this.moving = false;
    this.w = def.w.map(k => ({ id: k, def: WPN[k], mag: WPN[k].mag, burst: 0, next: 0, reload: 0, total: def.ammo && k === def.w[0] ? def.ammo : 1e9 }));
  }
  navKind() { const d = this.def.domain; return d === 'foot' ? 'swim' : d === 'track' ? this.def.swim ? 'amphib' : 'track' : d === 'wheel' ? 'wheel' : d === 'amphib' ? 'amphib' : d === 'boat' ? 'boat' : d === 'ship' || d === 'sub' ? 'ship' : 'foot'; }
  eye() { return { x: this.pos.x, y: this.pos.y + this.def.h, z: this.pos.z }; }
  aimPoint(o = {}) { o.x = this.pos.x; o.y = this.pos.y + this.def.h * .55; o.z = this.pos.z; return o; }
  dist(o) { const p = o.pos || o; return Math.hypot(p.x - this.pos.x, p.z - this.pos.z); }
  mind() { return this.war.minds[this.team]; }
  snapshot() { const p = this.prev, q = this.pos; p.x = q.x; p.y = q.y; p.z = q.z; p.yaw = this.yaw; }
  // weapon magazine/burst clockwork. Returns true when a round may leave now
  ready(w) { const now = this.war.time; if (w.reload > 0 || now < w.next || w.total <= 0) return false; return w.mag > 0; }
  spent(w) { const d = w.def, r = this.war.rnd, now = this.war.time; w.mag--; w.total--; if (w.burst <= 0) w.burst = d.burst[0] + Math.floor(r() * (d.burst[1] - d.burst[0] + 1)); w.burst--; w.next = now + (w.burst > 0 ? d.rate * (.9 + r() * .2) : d.pause[0] + r() * (d.pause[1] - d.pause[0])); if (w.mag <= 0 && d.reload) this.startReload(w); else if (w.mag <= 0) w.mag = d.mag; }
  startReload(w) { w.reload = w.def.reload; w.burst = 0; }
  tickWeapons(dt) { for (const w of this.w) if (w.reload > 0) { w.reload -= dt; if (w.reload <= 0) { w.mag = w.def.mag; w.reload = 0; } } }
  hurt() { } die() { }
}
// keeps a path and says where to head next
export class Route {
  wk = 0; wx = 0; wz = 0; ruts = 0; rutT = -99; shun = null;
  /** running on the spot, against a wall or in circles: true when `far` metres of effort brought less than `net` metres. The next route then keeps away from what is in front */
  rut(dt, sp, far, net, dx, dz) { this.wk += sp * dt; if (this.wk < far) return 0; const p = this.u.pos, now = this.u.war.time, d = Math.hypot(p.x - this.wx, p.z - this.wz); this.wk = 0; this.wx = p.x; this.wz = p.z; if (d >= net) { if (now - this.rutT > 8) this.ruts = 0; return 0; } this.rutT = now; this.ruts++; (this.shun ||= []).push({ x: p.x + dx * 2.2, z: p.z + dz * 2.2, r: net + 1, cost: 26, t: now + 14 }); if (this.shun.length > 4) this.shun.shift(); this.clear(); return this.ruts; }
  constructor(u) { this.u = u; this.pts = null; this.i = 0; this.goal = null; this.t = -9; this.fail = 0; this.stuckT = 0; this.px = 0; this.pz = 0; }
  clear() { this.pts = null; this.goal = null; this.stuckT = 0; }
  // (re)plan when the goal moved; returns false when there is no way
  to(x, z, opt = {}) { const now = this.u.war.time; if (this.goal && Math.hypot(this.goal.x - x, this.goal.z - z) < (opt.tol || 2.5) && this.pts) return true; if (now - this.t < .5 && this.pts) return true; const W0 = this.u.war; if (W0.pathStep !== now) { W0.pathStep = now; W0.pathN = 0; W0.pathMs = 0; } if (this.pts ? W0.pathN >= 3 || W0.pathMs > 1.2 : W0.pathMs > 4) return !!this.pts; W0.pathN++; this.t = now; const T0 = performance.now(); const p = this.u.pos, n = this.u.war.world.nav.path(this.u.navKind(), p.x, p.z, x, z, this.dodge(opt.avoid)); W0.pathMs += performance.now() - T0; if (n === undefined) { this.t = now - .3; return !!this.pts; } /* the way is still being worked out */ this.goal = { x, z }; this.i = 0; this.stuckT = 0; if (!n || !n.length) { this.pts = null; this.fail++; return false; } this.pts = n; this.fail = 0; return true; }
  dodge(a) { const now = this.u.war.time; if (this.shun) { this.shun = this.shun.filter(s => s.t > now); if (!this.shun.length) this.shun = null; } return this.shun ? { avoid: a ? [...this.shun, ...a] : this.shun } : a ? { avoid: a } : {}; }
  // current waypoint; advances when close. null = arrived
  next(r = 1.1) { if (!this.pts) return null; const p = this.u.pos; while (this.i < this.pts.length) { const q = this.pts[this.i], last = this.i === this.pts.length - 1, d = Math.hypot(q.x - p.x, q.z - p.z); if (q.pin && !last && this.u.def.kind === 'veh' && !this.u.def.flesh) { const n = this.pts[this.i + 1], ax = n.x - q.x, az = n.z - q.z, bx = p.x - q.x, bz = p.z - q.z, l = Math.hypot(ax, az) || 1, tight = q.pin === 1; if (d < (tight ? 1.8 : 4) || ax * bx + az * bz > 0 && d < 14 && Math.abs(ax * bz - az * bx) / l < (tight ? 1.8 : 3)) { this.i++; continue; } return q; } /* the head of a bridge counts only for those who are really on it */ if (d < (last ? Math.min(r, .7 + r * .3) : r)) { this.i++; continue; } if (!last) { const n = this.pts[this.i + 1], ax = n.x - q.x, az = n.z - q.z, bx = p.x - q.x, bz = p.z - q.z; if (d < r * 3 && ax * bx + az * bz > 0) { this.i++; continue; } } return q; } this.pts = null; return null; }
  left() { if (!this.pts) return 0; let d = 0, p = this.u.pos; for (let i = this.i; i < this.pts.length; i++) { d += Math.hypot(this.pts[i].x - p.x, this.pts[i].z - p.z); p = this.pts[i]; } return d; }
  // call while trying to move: true when no progress for a while
  stuck(dt, need = .5, T = 1.6) { const p = this.u.pos; this.stuckT += dt; if (Math.hypot(p.x - this.px, p.z - this.pz) > need) { this.px = p.x; this.pz = p.z; this.stuckT = 0; } return this.stuckT > T; }
}
export const angTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export { clamp, wrap };
// 'a T-90', 'an Apache', and names in the way a soldier would say them
export const an = n => (/^(a|e|i|o|u(?!-)|f-|fpv)/i.test(n) ? 'an ' : 'a ') + n;
