// pilot.js: what a unit does while the player holds its controls. u.pilot = the wishes of the player (or of a script):
// mx,mz: where to walk or fly (world, length 0..1)  fwd,turn: pedals and steering  up: -1..1  yaw: where the player looks
// dir: look direction  aim: the point under the crosshair  art: impact point for guns that fire over hills  w: chosen weapon
// fire, zoom, run, low, flat: held buttons  reload, nade, act, smoke: asked for once  lock: {u,t}  mark: laser spot for guided missiles
import { angTo } from './unit.js';
import { clamp, wrap, damp } from './rigmath.js';

export const newPilot = (o = {}) => ({ mx: 0, mz: 0, fwd: 0, turn: 0, up: 0, yaw: 0, dir: { x: 0, y: 0, z: 1 }, aim: { x: 0, y: 0, z: 0 }, art: null, w: 0, fire: false, zoom: false, run: false, low: false, flat: false, act: false, lock: { u: null, t: 0 }, mark: { flare: true, spot: true, alive: true, x: 0, y: 0, z: 0, vel: { x: 0, y: 0, z: 0 } }, ...o });
const once = (P, k) => { if (!P[k]) return false; P[k] = false; return true; };
/** a player does not wait like a nervous conscript between two bursts */
function pace(u, w) { const d = w.def, now = u.war.time; w.next = now + (d.burst[1] === 1 ? d.pause[0] * .72 : d.type === 'bomb' || d.type === 'missile' || d.type === 'torp' ? Math.max(.35, d.rate) : d.type === 'shell' && d.rate > .15 ? d.rate * 1.45 : w.burst > 0 || d.burst[1] < 24 ? d.rate : d.pause[0] * .3); }
const guided = d => d.type === 'missile' && !d.airOnly;
/** what a missile is sent after: an aircraft it is locked on to, or the player's laser spot */
const quarry = (P, d) => d.airOnly ? (P.lock.u?.alive && P.lock.t >= (d.lock || 1) ? P.lock.u : null) : P.mark;

// ------------------------------------------------------------------ soldiers
export function manual(u, dt) {
  const P = u.pilot, war = u.war, now = war.time, D = u.def;
  if (u.mode !== 'pilot') { if (u.inPost) u.leavePost(); u.leave(); u.stop(); u.mode = 'pilot'; u.slide = null; u.locking = 0; u.blind = false; u.danger = null; if (u.action === 'treat' || u.action === 'repair') u.action = null; u.patient = null; }
  u.hide = false; u.lean = 0; u.leanX = u.leanZ = 0; u.peekEye = 0; u.contactT = -99; const mv = Math.hypot(P.mx, P.mz) > .1, busy = !!u.action && u.action !== 'reload' && u.action !== 'reloadTube';
  const st = P.flat ? 'prone' : P.low ? 'crouch' : 'stand'; if (st !== u.stance) u.setStance(st);
  if (P.w !== u.weaponIx && u.w[P.w] && !busy) { if (u.tube) u.pack(); u.swap(P.w); u.action = u.action === 'reload' ? null : u.action; }
  if (P.fire || P.zoom) u.hotT = now + (P.fire ? 1.4 : .3); u.dashing = P.run && mv && st === 'stand' && !P.fire && !P.zoom; u.up = now < (u.hotT || 0) && !u.dashing && !busy ? 1 : 0; const a = u.aim || (u.aim = {}); a.x = P.aim.x; a.y = P.aim.y; a.z = P.aim.z; u.face = P.yaw; u.lookYaw = P.yaw;
  if (now - u.lastHit > 6 && u.hp < 100) u.hp = Math.min(100, u.hp + 7 * dt); if (u.limp && u.hp > 95) u.limp = 0; if ((u.nades || 0) < Math.max(1, D.nades || 0) && now > (u.nadeR || 0)) { if (u.nadeR) u.nades = (u.nades || 0) + 1; u.nadeR = now + 16; }
  if (once(P, 'reload')) u.reloadNow();
  if (once(P, 'nade') && u.nades > 0 && !busy) { u.nades--; u.nadeR = now + 16; u.act('throw', 1.3); war.audio.play('pin', u.pos, { vol: .6 }); const y0 = P.yaw, L = Math.min(34, u.dist(P.aim)), at = { x: u.pos.x + Math.sin(y0) * L, y: P.aim.y, z: u.pos.z + Math.cos(y0) * L }; if (u.dist(P.aim) > 34) at.y = war.world.ground(at.x, at.z); war.arsenal.after(.6, () => { if (u.alive && !u.down) war.arsenal.throwGrenade(u, { x: u.pos.x + Math.sin(y0) * .4, y: u.pos.y + 1.8, z: u.pos.z + Math.cos(y0) * .4 }, at); }); }
  help(u, P, dt); u.walk(dt); u.point(dt); shootMan(u, P, dt);
  if (!busy) u.status = u.action?.startsWith('reload') ? 'Reloading' : 'Under your control';
}
/** walking wish for Man.walk */
export const stride = u => { const P = u.pilot, W = u.war.world, d = W.depth(u.pos.x, u.pos.z); let v = u.action?.startsWith('m_') ? 1.4 : u.action && u.action !== 'reload' && u.action !== 'throw' ? 0 : u.stance === 'prone' ? .9 : u.stance === 'crouch' ? 2.3 : u.dashing ? 6.6 : P.zoom ? 2.1 : 4.3; if (u.def.blow && !u.dashing && u.stance === 'stand') v = P.zoom ? 1.9 : 3.4; v *= (u.def.spd / 5.4) * (u.limp ? .65 : 1); if (d > .15 && u.pos.y < .2) v *= clamp(1 - d * .6, .4, 1); return v; };
// the action key: get a wounded friend up, repair a vehicle, lay a mine
/** health per second one man of the Wasteland gives a machine back */
export const mendRate = b => 34 + b.maxHp * .007;
function help(u, P, dt) {
  const war = u.war, D = u.def; u.can = ''; let b = null, bd = 2.6; war.grid.each(u.pos.x, u.pos.z, 9, f => { if (f === u || f.team !== u.team || !f.alive || f.inside) return; const d = f.dist(u); if (f.def.kind === 'man') { if (f.down && !(f.fall > 0) && d < bd) { bd = d; b = f; } } else if ((D.id === 'engineer' && f.def.kind === 'veh' || D.mends && f.def.grp === D.grp && (f.def.kind === 'veh' || f.landed)) && (f.hp < f.maxHp * .99 || f.lostTrack) && d < f.def.size[1] + 2.4 && !b) b = f; });
  if (!b) { if (u.action === 'treat' || u.action === 'repair') u.action = null; if (D.id === 'engineer' && u.mines > 0) { u.can = `E: lay a mine (${u.mines})`; if (once(P, 'act') && !u.action) { u.act('place', 2.2); u.acted = a => { if (a === 'place' && u.alive && !u.down) { u.mines--; war.arsenal.mine(u, u.pos.x + Math.sin(u.yaw) * .8, u.pos.z + Math.cos(u.yaw) * .8); } }; u.status = 'Laying a mine'; } } P.act = false; return; }
  const man = b.def.kind === 'man'; u.can = man ? 'Hold E: get them back on their feet' : 'Hold E: repair'; if (!P.hold) { if (u.action === 'treat' || u.action === 'repair') u.action = null; return; }
  if (man) { b.tended = war.time; b.crawlTo = null; if (u.action !== 'treat') { u.act('treat', D.id === 'medic' ? 2.2 : 5); u.acted = a => { if (a === 'treat' && b.alive && b.down) { b.revive(D.id === 'medic' ? 85 : 55); war.emit('revive', { by: u, unit: b }); } }; } u.status = 'Treating a wounded soldier'; }
  else { if (u.action !== 'repair') u.act('repair', 4); b.hp = Math.min(b.maxHp, b.hp + (D.mends ? mendRate(b) * 1.6 : b.maxHp * .055) * dt); if (b.hp > b.maxHp * .5) b.fix?.(); u.status = 'Repairing'; }
}
function shootMan(u, P, dt) {
  if (u.medFire) return u.medFire(P, dt); const war = u.war, now = war.time, w = u.gun(), d = w.def, A = war.arsenal; u.heat = Math.max(0, (u.heat || 0) - dt * 1.6);
  if (d.type === 'arc') return mortar(u, P, w);
  if (w.mag <= 0 && !(w.reload > 0) && w.total > 0) u.reloadNow(); if (!P.fire || u.action || u.upS < .7 || !u.ready(w)) return; const m = u.muzzle();
  if (d.type === 'bullet' || d.type === 'ray') {
    const st = u.stance === 'prone' ? .5 : u.stance === 'crouch' ? .72 : 1, err = d.err * st * (P.zoom ? .3 : 1) * (u.speed > .8 ? 1.8 : 1) * (1 + u.heat * .9) * (1 + u.supp * .4); A.shoot(u, w, m, P.aim, err, null); u.spent(w); pace(u, w); u.heat = Math.min(2.2, u.heat + (d.cal > 10 ? .8 : .17)); u.view?.kick(d.type === 'ray' ? 1.2 : d.cal > 10 ? 2.2 : w.id === 'mg' ? .7 : 1); return; }
  const t = d.type === 'missile' ? quarry(P, d) : null; if (d.type === 'missile' && !t) return; A.shoot(u, w, m, P.aim, d.type === 'rocket' ? d.err * .5 : .01, t); w.mag--; w.total--; P.lock.t = 0; u.view?.kick(2.5); u.view?.rocket(false); const s = Math.sin(u.aimYaw), c = Math.cos(u.aimYaw); war.fx.dust?.({ x: u.pos.x - s * 1.6, y: u.pos.y + .3, z: u.pos.z - c * 1.6 }, { x: -s, y: .3, z: -c }, 1.6, war.world.surface(u.pos.x, u.pos.z)); if (w.total > 0) u.reloadNow();
}
function mortar(u, P, w) {
  const war = u.war, p = u.pos; if (Math.hypot(P.mx, P.mz) > .1) { if (u.tube) u.pack(); if (u.action === 'place') u.action = null; return; } if (!u.tube) { if (P.fire || P.zoom) { u.swap(0); if (u.action !== 'place') { u.act('place', 1.7); u.acted = a => { if (a === 'place' && u.alive && !u.down) { u.tube = { yaw: u.yaw }; u.tubeT = war.time; u.view?.tube(true); } }; } } return; }
  const at = P.art || P.aim, D = u.dist(at); u.face = angTo(p, at); u.up = 0; u.tube.yaw = u.face; u.stT = 0; u.setStance('crouch'); if (!P.fire || u.action || !u.ready(w) || D < w.def.min || D > w.def.range || Math.abs(wrap(u.face - u.yaw)) > .3) return;
  u.act('mortar', 1.7); const to = { x: at.x, y: at.y, z: at.z }; war.arsenal.after(1, () => { if (!u.alive || u.down || !u.tube) return; const s = Math.sin(u.yaw), k = Math.cos(u.yaw); u.zero = 1; war.arsenal.shoot(u, w, { x: p.x + s * 1.15, y: p.y + 1.2, z: p.z + k * 1.15 }, to, w.def.err * .7, null); }); u.spent(w); w.mag = 1; w.next = war.time + 2.6;
}

// ------------------------------------------------------------------ vehicles
/** pedals: [speed wish, turn wish] */
export function pedals(u, maxV) { const P = u.pilot; if (u.def.arty) { if (P.fwd || P.turn) u.deployed = 0; } return [P.fwd > 0 ? P.fwd * maxV : P.fwd * maxV * .45, P.turn * (P.fwd < 0 && !u.track ? -1 : 1)]; }
export function crew(u, dt) {
  const P = u.pilot, war = u.war, now = war.time, D = u.def; if (u.mode !== 'pilot') { u.mode = 'pilot'; u.halt(); u.revT = 0; u.retreat = null; u.fireMission = null; u.scan = 0; u.pos0 = null; u.faceTo = null; } u.can = u.lostTrack ? 'Track shot off. Hold E to repair it' : u.cargo ? `E: let the ${u.cargo.length} soldiers out` : u.smokes > 0 ? `Q: smoke (${u.smokes})` : '';
  if (u.lostTrack) { if (P.hold) { u.fixT = (u.fixT || 0) + dt; if (u.fixT > 6) { u.fixT = 0; u.fix(); } } } else if (u.cargo && (once(P, 'act') || u.unloading)) { if (u.speed < 1.5) u.unload(); else P.act = true; } if (now - u.lastHit > 9 && u.hp < u.maxHp * .6) u.hp += u.maxHp * .006 * dt; if (!u.lostTrack) u.fixT = 0;
  if (once(P, 'smoke') && u.smokes > 0) { const y = u.yaw + u.turret; u.smokeT = -99; u.maybeSmoke({ x: u.pos.x + Math.sin(y) * 40, z: u.pos.z + Math.cos(y) * 40 }, true); } u.status = 'Under your control';
}
export function gunner(u, dt) {
  const P = u.pilot, war = u.war, now = war.time, D = u.def, A = war.arsenal, w = u.w[P.w] || u.w[0], d = w.def, p = u.pos; u.target = P.lock.u; u.aimErr = 0; if (d.type === 'burn') return u.gunnery(dt); u.cooling?.(dt);
  if (d.type === 'arc') { const at = P.art || P.aim, L = u.dist(at), el = d.rocket ? .82 : .88, y = angTo(p, at); if (Math.abs(u.fwd) < .5 && !P.fwd && !P.turn) u.deployed = Math.min(1, u.deployed + dt / 1.4); const e = u.aimErr = u.aimWorld({ x: p.x + Math.sin(y) * 100, y: p.y + D.h * .8 + Math.tan(el) * 100, z: p.z + Math.cos(y) * 100 }, dt * 2.2); if (!P.fire || u.deployed < .95 || e > .04 || !u.ready(w) || L < d.min || L > d.range) return; u.zero = 1; A.shoot(u, w, u.muzzle(w.id), at, d.err * .7, null); u.spent(w); if (!d.rocket) w.next = now + d.pause[0] * .72; else if (w.burst > 0) w.next = now + d.rate; u.recoil = 1; if (!d.rocket) u.swayV += .7; u.view?.shot('main', w.mag); return; }
  if (d.airOnly) { const t = P.lock.u, at = t?.alive ? { x: t.pos.x, y: Math.max(t.pos.y, p.y + u.dist(t) * .35), z: t.pos.z } : P.aim; u.aimWorld(at, dt * 2); if (!P.fire || !u.ready(w)) return; const q = quarry(P, d); if (!q) return; A.shoot(u, w, u.muzzle('sam'), { x: q.pos.x, y: q.pos.y + 8, z: q.pos.z }, .02, q); u.spent(w); pace(u, w); w.next = now + 1.1; u.view?.shot('main', w.mag); return; }
  const e = u.aimErr = u.aimWorld(P.aim, dt * 1.5); if (!P.fire || !u.ready(w) || u.jam > 0 || D.tank && d.cal > 60 && now < (u.breech || 0)) return; const m = u.muzzle(w.id); let at = P.aim; const L = Math.hypot(at.x - m.x, at.y - m.y, at.z - m.z);
  if (e > .035 && !guided(d) || L < 3) { const y = u.yaw + u.turret, g = u.gunP - (Math.cos(u.turret) * u.pitch + Math.sin(u.turret) * -u.roll), c = Math.cos(g); at = { x: m.x + Math.sin(y) * c * 300, y: m.y + Math.sin(g) * 300, z: m.z + Math.cos(y) * c * 300 }; } // the gun has not come round yet: the shot goes where the barrel points
  A.shoot(u, w, m, at, d.err * .5 * (1 + u.speed / D.spd), guided(d) ? P.mark : null); u.spent(w); pace(u, w); u.shots++; if (d.cal > 60) { u.breech = w.next; u.recoil = 1; u.swayV += Math.cos(u.turret) * .5; u.view?.shot('main'); A.after(1.4, () => u.alive && u.view?.near && war.audio.play('reload_cannon', p, { vol: .5 })); } else u.view?.shot(w.id);
}

// ------------------------------------------------------------------ helicopters
export function heliPilot(u, dt) {
  const P = u.pilot, D = u.def, p = u.pos, f = u.floor(p.x, p.z), over = p.y - f; if (u.mode !== 'pilot') { u.mode = 'pilot'; u.altWant = clamp(over, 6, 60); u.brk = null; u.breakT = 0; u.lz = null; u.unloading = false; }
  const m = Math.hypot(P.mx, P.mz); u.want.x = clamp(p.x + P.mx * 240, -1500, 1500); u.want.z = clamp(p.z + P.mz * 240, -1500, 1500); u.want.v = m * D.spd * (P.run ? 1.05 : .72); if (m < .05) { u.want.x = p.x; u.want.z = p.z; } u.altWant = clamp(u.altWant + P.up * dt * (u.altWant < 14 ? 8 : 17), 0, 130); u.face = P.yaw; u.settle = 0; u.hold = false;
  u.landing = u.altWant < 3.5 && u.speed < 8 && !(P.up > 0); if (P.up > 0 && u.altWant < 6) u.altWant = 6; if (u.landing) { u.settle = .05; if (over < 1) u.hold = true; }
  u.can = u.cargo ? over < 1.2 && u.speed < 2 ? `E: let the ${u.cargo.length} soldiers out` : `${u.cargo.length} soldiers on board. Land with C to let them out` : ''; if (u.cargo && over < 1.2 && u.speed < 2.5 && (P.act || u.unloading)) { u.unloading = true; if (u.war.time > (u.unT || 0)) { u.unT = u.war.time + .62; u.letOut(); } } P.act = false; if (u.war.time - u.lastHit > 9 && u.hp < u.maxHp * .6) u.hp += u.maxHp * .005 * dt; u.status = 'Under your control';
}
export function heliGuns(u, dt) {
  const P = u.pilot, war = u.war, w = u.w[P.w] || u.w[0], d = w.def, p = u.pos, at = P.aim, L = u.dist(at), a = wrap(angTo(p, at) - u.yaw), door = u.def.id === 'blackhawk' || u.def.id === 'chinook'; u.target = P.lock.u; u.gunYaw = wrap(u.gunYaw + clamp(wrap((door ? a : clamp(a, -1.7, 1.7)) - u.gunYaw), -4.5 * dt, 4.5 * dt)); u.gunP = damp(u.gunP, Math.atan2(at.y - p.y, L) + u.pitch, 10, dt);
  if (!P.fire || !u.ready(w)) return; if (d.type === 'rocket' && Math.abs(a) > .5 || guided(d) && Math.abs(a) > 1 || d.type !== 'rocket' && !guided(d) && Math.abs(wrap(a - u.gunYaw)) > .15) return; war.arsenal.shoot(u, w, u.muzzle(w.id), at, (d.err || .01) * .55 * (1 + u.speed * .01), guided(d) ? P.mark : null); u.spent(w); pace(u, w); u.view?.shot(w.id);
}

// ------------------------------------------------------------------ jets
export function jetPilot(u) { const P = u.pilot, p = u.pos, q = u.wp || (u.wp = {}); if (u.mode !== 'pilot') { u.mode = 'pilot'; u.brkDir = 0; u.phase = 'pilot'; P.thr ??= 1; } const out = Math.max(Math.abs(p.x), Math.abs(p.z)) > 2100; u.away = out; q.x = out ? 0 : p.x + P.dir.x * 900; q.z = out ? 0 : p.z + P.dir.z * 900; q.y = p.y + (out ? 0 : P.dir.y * 900); q.v = P.thr || 1; if (once(P, 'smoke')) u.flareNow(); u.status = 'Under your control'; }
/** where a bomb let go now comes down: the first thing its path meets, be it a treetop or the slope of a hill */
export const drop = u => { const W = u.war.world, V = u.vel; let x = u.pos.x, y = u.pos.y - 1, z = u.pos.z, vy = V.y; for (let i = 0; i < 40; i++) { const h = Math.max(y - Math.max(0, W.height(x, z)), 1), dt = Math.min(.5, .12 + h / 400), ny = y + vy * dt - 6.125 * dt * dt, nx = x + V.x * dt, nz = z + V.z * dt, L = Math.hypot(nx - x, ny - y, nz - z) || 1; if (h < 60) { const q = W.ray(x, y, z, (nx - x) / L, (ny - y) / L, (nz - z) / L, L); if (q) return { x: q.x, y: q.y, z: q.z }; } vy -= 12.25 * dt; x = nx; y = ny; z = nz; if (y < 0) break; } return { x, y: Math.max(0, y), z }; };
export function jetGuns(u) {
  const P = u.pilot, war = u.war, A = war.arsenal, w = u.w[P.w] || u.w[0], d = w.def; u.target = P.lock.u; if (!P.fire || !u.ready(w)) return; const m = u.muzzle(w.id), off = u.nose(P.aim);
  if (d.type === 'bomb') { const at = drop(u); A.shoot(u, w, m, at, 0, null); A.shots[A.shots.length - 1].at = { x: at.x + (war.rnd() - .5) * 4, y: at.y, z: at.z + (war.rnd() - .5) * 4 }; u.spent(w); pace(u, w); u.view?.shot('bomb', w.mag); P.fire = false; return; }
  if (d.type === 'missile') { const t = quarry(P, d); if (!t) return; A.shoot(u, w, m, P.aim, .02, t); const b = A.shots[A.shots.length - 1]; b.v.x += u.vel.x * .8; b.v.y += u.vel.y * .8; b.v.z += u.vel.z * .8; u.spent(w); pace(u, w); w.next = war.time + 1; P.lock.t = 0; u.view?.shot(w.id, w.mag); return; }
  let at = P.aim; if (off > .16) { const c = Math.cos(u.pitch); at = { x: m.x + Math.sin(u.yaw) * c * 500, y: m.y - Math.sin(u.pitch) * 500, z: m.z + Math.cos(u.yaw) * c * 500 }; } A.shoot(u, w, m, at, d.err * .7, null); u.spent(w); pace(u, w); u.view?.shot(w.id);
}

// ------------------------------------------------------------------ the racing drone: fly it into something
export function fpvPilot(u, dt) {
  const P = u.pilot, war = u.war, W = war.world, p = u.pos, V = u.vel, S = u.def.spd * (P.run ? 1.35 : 1), s = Math.sin(P.yaw), c = Math.cos(P.yaw), d = P.dir; u.mode = 'pilot'; const side = P.side || 0, wx = d.x * P.fwd * S - c * side * S * .7, wz = d.z * P.fwd * S + s * side * S * .7, wy = d.y * P.fwd * S + P.up * 10, k = 1 - Math.exp(-2.6 * dt), ax = (wx - V.x) * k, ay = (wy - V.y) * k, az = (wz - V.z) * k; V.x += ax; V.y += ay; V.z += az; if (p.y > u.floor(p.x, p.z) + 140) V.y = Math.min(V.y, 0);
  const L = Math.hypot(V.x, V.y, V.z) || 1, h = W.ray(p.x, p.y, p.z, V.x / L, V.y / L, V.z / L, L * dt + .25), q = war.arsenal.sweep(p.x, p.y, p.z, p.x + V.x * dt, p.y + V.y * dt, p.z + V.z * dt, u, .3); if (P.fire && u.war.time - u.born > .5) { u.boom(null, null); return; } if (q && q.u.team !== u.team) { u.boom(q.u, q); return; } if (h) { if (L > 9 && h.kind !== 'tree') { u.boom(null, null); return; } V.x = V.x * -.3 + h.nx * 4; V.y = V.y * -.3 + h.ny * 4 + 1; V.z = V.z * -.3 + h.nz * 4; }
  p.x = clamp(p.x + V.x * dt, -1500, 1500); p.y += V.y * dt; p.z = clamp(p.z + V.z * dt, -1500, 1500); u.speed = Math.hypot(V.x, V.z); u.moving = true; u.yaw = wrap(u.yaw + wrap(P.yaw - u.yaw) * Math.min(1, 12 * dt)); u.lookYaw = u.yaw; const vf = V.x * s + V.z * c, vs = V.x * c - V.z * s; u.pitch = damp(u.pitch, clamp(vf * .022, -.6, .8), 7, dt); u.roll = damp(u.roll, clamp(-vs * .035, -.8, .8), 7, dt); u.status = 'Under your control';
}

// ------------------------------------------------------------------ ships
const AUTO = { ciws: 1, sam: 1, hmg: 1 };
export function helm(u) { const P = u.pilot; if (u.mode !== 'pilot') { u.mode = 'pilot'; u.route.clear(); u.want = 0; u.plan = null; u.beach = null; u.faceTo = null; u.creep = 0; } if (u.def.sub) { if (P.up > 0) u.deepWant = 0; else if (P.up < 0) u.deepWant = 1; } u.can = u.def.sub ? u.submerged ? 'Space: surface' : 'C: dive' : u.cargo ? 'E near a beach: let the squad out' : '';
  if (u.cargo && (P.act || u.unloading)) { const n = u.war.world.nav.nearest('foot', u.pos.x + Math.sin(u.yaw) * 5, u.pos.z + Math.cos(u.yaw) * 5, 9); if (n && u.speed < 3) { u.unloading = true; if (u.war.time > (u.unT || 0)) { u.unT = u.war.time + .7; const id = u.cargo.shift(), m = u.war.spawn(id, u.team, n.x, n.z, u.yaw); if (m) { m.boss = u; m.nextThink = u.war.time + 1; } if (!u.cargo.length) { u.cargo = null; u.unloading = false; } } } else if (!n) u.unloading = false; } P.act = false; u.status = 'Under your control'; return [P.fwd > 0 ? P.fwd * u.def.spd : P.fwd * u.def.spd * .3, P.turn]; }
/** true when the ship's own gunners look after this weapon */
export const own = (u, w) => w !== u.w[u.pilot.w] && AUTO[w.id];
export function shipGun(u, w, g, dt, LOB) {
  const P = u.pilot, war = u.war, A = war.arsenal, now = war.time, d = w.def, p = u.pos, at = P.aim, L = u.dist(at), main = w === u.w[0]; u.target = P.lock.u;
  if (d.type === 'missile') { if (!P.fire || !u.ready(w)) return; const t = quarry(P, d); if (!t) return; const m = u.muzzle(w.id); A.shoot(u, w, m, { x: m.x + (at.x - m.x) * .15, y: m.y + 60, z: m.z + (at.z - m.z) * .15 }, .02, t); if (w.id === 'cruise') war.fx.explosion('water', { x: m.x, y: 0, z: m.z }, .7); u.spent(w); pace(u, w); w.next = now + 2; u.view?.shot(w.id); return; }
  if (d.type === 'torp') { if (!P.fire || !u.ready(w) || Math.abs(wrap(angTo(p, at) - u.yaw)) > .8) return; A.shoot(u, w, u.muzzle('torpedo'), { x: at.x, y: 0, z: at.z }, 0, null); u.spent(w); pace(u, w); w.next = now + 2.5; return; }
  if (d.type === 'depth') { if (!P.fire || !u.ready(w)) return; const m = u.muzzle('depth'), k = Math.min(L, d.range); m.y += 1; A.shoot(u, w, m, { x: p.x + Math.sin(P.yaw) * k, y: 0, z: p.z + Math.cos(P.yaw) * k }, 0, null); u.spent(w); pace(u, w); return; }
  const y = wrap(angTo(p, at) - u.yaw), slew = (w.id === 'hmg' || w.id === 'ciws' ? 3 : (u.def.slew || .6) * 1.7) * dt; let e; if (main) { e = wrap(y - u.turret); u.turret = wrap(u.turret + clamp(e, -slew, slew)); u.gunP = damp(u.gunP, clamp(Math.atan2(at.y - p.y - 6, L) + (d.arcs ? A.superelev(L, d.speed) : 0), -.1, 1.2), 5, dt); } else { e = wrap(y - g.yaw); g.yaw = wrap(g.yaw + clamp(e, -slew, slew)); g.p = Math.atan2(at.y - p.y - 6, L); } u.aimErr = Math.abs(e); if (!P.fire || Math.abs(e) > .06 || !u.ready(w)) return; const m = u.muzzle(w.id), lob = LOB && L > LOB.min && L < LOB.range && war.world.los(m.x, m.y + 1, m.z, at.x, at.y + 1, at.z) < .1;
  A.shoot(u, lob ? { ...w, def: LOB } : w, m, at, lob ? 0 : d.err * .5, null); u.spent(w); pace(u, w); if (main) { u.recoil = 1; u.view?.shot('main'); } else u.view?.shot(w.id);
}
