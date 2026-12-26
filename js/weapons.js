// weapons.js: firing, projectiles in flight, hits, armour, explosions, mines.
import { EXTRA } from './maps.js';
import { WPN } from './defs.js';
import { clamp, lerp, wrap } from './rigmath.js';
import { soak, gas } from './acid.js';
import { fireRay, shieldT, shieldHit, blastThrough, met } from './rays.js';
const G = 9.8, V = (x = 0, y = 0, z = 0) => ({ x, y, z });
const gauss = r => (r() + r() + r() + r() - 2) * 1.22; // ~ normal, sigma .7

const back = h => h.dir ? V(-h.dir.x, -h.dir.y + .25, -h.dir.z) : V(0, 1, 0);

export class Arsenal {
  constructor(war) { this.war = war; this.shots = []; this.mines = []; this.flares = []; this.later = []; this.id = 1; }
  clear() { for (const p of this.shots) { p.trail?.stop(); this.war.view?.dropShot(p); } this.shots.length = 0; for (const m of this.mines) this.war.view?.dropMine(m); this.mines.length = 0; this.flares.length = 0; this.later.length = 0; }
  after(t, fn) { this.later.push({ t: this.war.time + t, fn }); }

  // ------------------------------------------------------------------ geometry helpers
  // shortest distance test between a shot segment and a unit; returns {t along segment 0..1, face, x,y,z} or null
  hitUnit(u, ax, ay, az, bx, by, bz, grow = 0) {
    if (u.hitTest) { const h = u.hitTest(ax, ay, az, bx, by, bz, grow); if (h !== undefined) return h; } const p = u.pos;
    if (u.def.kind === 'man') {
      const h = u.bodyH, r = .27 + grow, lie = h < .6; let sx = p.x, sz = p.z, sy = p.y + .15, ex = p.x, ez = p.z, ey = p.y + h - .15; if (lie) { const c = Math.cos(u.yaw), s = Math.sin(u.yaw); sx -= s * .8; sz -= c * .8; ex += s * .6; ez += c * .6; sy = p.y + .16; ey = p.y + .3; }
      const dx = bx - ax, dy = by - ay, dz = bz - az, ux = ex - sx, uy = ey - sy, uz = ez - sz, wx = ax - sx, wy = ay - sy, wz = az - sz, a = dx * dx + dy * dy + dz * dz, b = dx * ux + dy * uy + dz * uz, c = ux * ux + uy * uy + uz * uz, d = dx * wx + dy * wy + dz * wz, e = ux * wx + uy * wy + uz * wz, D = a * c - b * b;
      let s = D < 1e-6 ? 0 : clamp((b * e - c * d) / D, 0, 1), t = c < 1e-6 ? 0 : clamp((b * s + e) / c, 0, 1); s = clamp((b * t - d) / a, 0, 1); const qx = wx + dx * s - ux * t, qy = wy + dy * s - uy * t, qz = wz + dz * s - uz * t; if (qx * qx + qy * qy + qz * qz > r * r) return null;
      return { t: s, up: lie ? .5 : t, x: ax + dx * s, y: ay + dy * s, z: az + dz * s };
    }
    // box in the unit's own frame
    const c = Math.cos(u.yaw), s = Math.sin(u.yaw), L = (x, z) => [(x - p.x) * c - (z - p.z) * s, (x - p.x) * s + (z - p.z) * c], A = L(ax, az), B = L(bx, bz), hw = u.def.size[0] + grow, hl = u.def.size[1] + grow, y0 = (u.def.kind === 'air' ? -.6 : u.def.kind === 'sea' ? -2 : 0) - grow, y1 = u.def.h + grow; let t0 = 0, t1 = 1, face = 'top';
    const ay_ = ay - p.y, by_ = by - p.y; for (const [a, b, lo, hi, n0, n1] of [[A[0], B[0], -hw, hw, 'side', 'side'], [ay_, by_, y0, y1, 'top', 'top'], [A[1], B[1], -hl, hl, 'rear', 'front']]) { const d = b - a; if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return null; continue; } let u0 = (lo - a) / d, u1 = (hi - a) / d, f = n0; if (u0 > u1) { const q = u0; u0 = u1; u1 = q; f = n1; } if (u0 > t0) { t0 = u0; face = f; } if (u1 < t1) t1 = u1; if (t0 > t1) return null; }
    const x = ax + (bx - ax) * t0, y = ay + (by - ay) * t0, z = az + (bz - az) * t0; return { t: t0, face, x, y, z, side: A[0] > 0 ? 1 : -1, low: y - p.y < u.def.h * .42 };
  }
  // first unit on a segment
  sweep(ax, ay, az, bx, by, bz, skip, grow = 0) {
    let best = null; const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 60)), seen = ++this.war.stampId;
    for (let i = 0; i < n; i++) { const m = (i + .5) / n; this.war.grid.each(ax + (bx - ax) * m, az + (bz - az) * m, L / n / 2 + 12, u => { if (u.stampQ === seen || u === skip || u.inside) return; u.stampQ = seen; if (!u.alive && u.def.kind === 'man') return; const h = this.hitUnit(u, ax, ay, az, bx, by, bz, grow); if (h && (!best || h.t < best.t)) { best = h; best.u = u; } }); } // wrecks still stop bullets
    if (this.war.big.length) for (const u of this.war.big) { if (u.stampQ === seen || u === skip) continue; u.stampQ = seen; const h = this.hitUnit(u, ax, ay, az, bx, by, bz, grow); if (h && (!best || h.t < best.t)) { best = h; best.u = u; } }
    return best;
  }
  // is a friend in the way?
  blocked(u, ax, ay, az, bx, by, bz, wide = .55) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz) || 1; let hit = false;
    this.war.grid.each(ax + dx * .5, az + dz * .5, L / 2 + 4, f => { if (hit || f === u || f.team !== u.team || f.inside || (!f.alive && f.def.kind === 'man') || f === u.mount) return; const px = f.pos.x - ax, py = f.pos.y + f.def.h * .5 - ay, pz = f.pos.z - az, t = (px * dx + py * dy + pz * dz) / L; if (t < 1.2 || t > L - 1) return; const r = (f.def.kind === 'man' ? .35 : f.def.size[0]) + wide + t * .004, ex = px - dx / L * t, ey = (py - dy / L * t), ez = pz - dz / L * t; if (ex * ex + ez * ez < r * r && Math.abs(ey) < f.def.h * .5 + .5) hit = true; }); return hit;
  }

  // ------------------------------------------------------------------ firing one round
  // m: muzzle position, at: aim point, w: weapon runtime state {id,def,...}, err: angular error sigma
  shoot(u, w, m, at, err, tgt) {
    err = err || 0; const war = this.war, d = w.def, r = war.rnd, fx = war.fx, au = war.audio; let dx = at.x - m.x, dy = at.y - m.y, dz = at.z - m.z; const dist = Math.hypot(dx, dy, dz) || 1; dx /= dist; dy /= dist; dz /= dist;
    u.firedAt = war.time; u.lastShot = war.time; war.heat(u.pos, d.cal > 60 ? 6 : d.cal > 20 ? 2.5 : 1, u, tgt); war.noise(u, d.noise);
    if (d.type === 'arc') return this.lob(u, w, m, at, err, tgt); if (d.type === 'ray') return fireRay(this, u, w, m, at, err, tgt);
    if (d.type === 'bomb') return this.add({ type: 'bomb', d, u, team: u.team, p: V(m.x, m.y, m.z), v: V(u.vel.x, u.vel.y, u.vel.z), tgt, view: 'bomb' });
    if (d.type === 'torp') { au.play(d.snd, m); fx.splash?.(V(m.x, 0, m.z), 1.6); return this.add({ type: 'torp', d, u, team: u.team, p: V(m.x, -1.6, m.z), v: V(dx * d.speed * .6, 0, dz * d.speed * .6), tgt, life: 34, at: V(at.x, at.y, at.z) }); }
    if (d.type === 'depth') { au.play(d.snd, m, { vol: .6 }); const T = clamp(dist / 28, .7, 2.4), jx = (r() - .5) * 14, jz = (r() - .5) * 14; return this.add({ type: 'depth', d, u, team: u.team, p: V(m.x, m.y, m.z), v: V((at.x + jx - m.x) / T, T * G / 2, (at.z + jz - m.z) / T), tgt, view: 'bomb', scale: .8 }); }
    // aiming error, two axes
    const e1 = gauss(r) * err, e2 = gauss(r) * err * .75, hx = -dz, hz = dx, hl = Math.hypot(hx, hz) || 1; dx += hx / hl * e1; dz += hz / hl * e1; dy += e2; const n = Math.hypot(dx, dy, dz); dx /= n; dy /= n; dz /= n; const dir = V(dx, dy, dz);
    if (u.view || !war.view) fx.muzzle(d.fx, m, dir, d.acid);
    if (d.type === 'missile') { if (d.gas && tgt && tgt.def?.kind !== 'air' && !u.pilot) tgt = this.spread(u, tgt); au.play(d.snd, m); return this.add({ type: 'missile', d, u, team: u.team, p: V(m.x, m.y, m.z), v: V(dx * d.speed * .35, dy * d.speed * .35 + (d.top ? 8 : 0), dz * d.speed * .35), tgt, life: 11, view: 'missile', scale: d.cal > 120 ? 1.5 : 1, trail: fx.trail(d.acid ? 'acid' : 'missile'), burn: 0, lead: 0 }); }
    if (d.type === 'rocket') { au.play(d.snd, m, { vol: d.cal > 80 ? 1 : .8, own: !!u.pilot && !u.pilot.script }); return this.add({ type: 'rocket', d, u, team: u.team, p: V(m.x, m.y, m.z), v: V(dx * d.speed, dy * d.speed + (u.def.kind === 'man' ? dist * .016 : dist * .012), dz * d.speed), tgt, life: 6, view: 'rocket', scale: d.cal > 80 ? 1 : .8, trail: fx.trail('rocket') }); }
    au.play(d.snd, m, { vol: (d.snd === 'cannon' || d.snd === 'naval' ? 1.1 : 1) * (d.vol || 1), pitch: d.pitch || 1, id: u.id, own: !!u.pilot && !u.pilot.script, rate: d.rate }); if (d.cal >= 76 && d.type === 'shell') { au.play('boom_deep', m, { vol: d.cal > 400 ? 1.5 : .55, pitch: d.cal > 400 ? .7 : 1.15 }); war.cam?.shake?.(m, Math.min(d.cal / 110, 4.5)); if (u.def.kind === 'sea') war.world.vis?.water?.stir?.(m.x + dx * 9, m.z + dz * 9, 7, -.22, .5); }
    if (d.type === 'shell') { if (!d.blob && d.cal < 60 && (d.glow || d.rate > .06 || (this.trc = (this.trc || 0) + 1) % 3 === 0)) { const h = war.world.ray(m.x, m.y, m.z, dx, dy, dz, d.range * 1.1), L = h ? h.t : d.range * 1.1; fx.tracer(m, V(m.x + dx * L, m.y + dy * L, m.z + dz * L), { team: u.team, cal: d.cal, speed: d.speed, glow: d.glow }); } const drop = d.arcs ? this.superelev(dist, d.speed) : dist / d.speed * G * .5 * .35; return this.add({ type: 'shell', d, u, team: u.team, p: V(m.x, m.y, m.z), v: V(dx * d.speed, dy * d.speed + (d.arcs ? drop * d.speed : drop), dz * d.speed), g: d.arcs ? 1 : .35, tgt, life: 3.2, tracer: d.cal < 60, t0: war.time, trail: d.cal >= 60 && !d.blob ? fx.trail('shell') : null }); }
    // bullets: solved at once, effects and damage arrive after the flight time
    const R = d.range * 1.25; let ex = m.x + dx * R, ey = m.y + dy * R, ez = m.z + dz * R; const wh = war.world.ray(m.x, m.y, m.z, dx, dy, dz, R); let L = R; if (wh) { L = wh.t; ex = wh.x; ey = wh.y; ez = wh.z; } let uh = this.sweep(m.x, m.y, m.z, ex, ey, ez, u), sh = null; if (uh) { L *= uh.t; ex = uh.x; ey = uh.y; ez = uh.z; } if (war.shields.length) { const q = shieldT(war, u.team, m.x, m.y, m.z, ex, ey, ez); if (q <= 1) { sh = met; uh = null; ex = m.x + (ex - m.x) * q; ey = m.y + (ey - m.y) * q; ez = m.z + (ez - m.z) * q; L *= q; } } const T = L / d.speed;
    if (d.tracer && r() < d.tracer || L > 60 && r() < .12) fx.tracer(m, V(ex, ey, ez), { team: u.team, cal: d.cal, speed: d.speed, glow: d.glow });
    if (r() < .5) fx.casing?.(V(m.x - dx * .5, m.y, m.z - dz * .5), V(-dz * 1.6, 1.6, dx * 1.6), d.cal);
    this.after(T, () => {
      const p = V(ex, ey, ez); this.suppress(m, p, u, (d.sup || 1) * (d.cal > 10 ? 1.6 : 1));
      if (sh) shieldHit(war, sh, ex, ey, ez, d.dmg * (.6 + d.pen * .04), u); else if (uh) { const flesh = uh.u.def.kind === 'man' || uh.u.def.flesh; fx.impact(uh.u.def.hull ? 'metal' : uh.u.def.flesh || uh.u.def.alien ? 'hide' : flesh ? 'flesh' : 'metal', p, V(-dx, -dy, -dz), d.cal); if (!flesh) au.play('impact_metal', p, { vol: .6 }); const fall = clamp(1.15 - L / d.range * .45, .6, 1); this.damage(uh.u, { dmg: d.dmg * fall * (.75 + r() * .5), pen: d.pen, by: u, w: d, dir, face: uh.face, at: p, up: uh.up, low: uh.low, side: uh.side }); }
      else if (wh) this.scenery(wh, p, d);
    });
  }
  // a bullet in a wall, tree or the ground: the world leaves a mark there
  scenery(wh, p, d) { const W = this.war.world, r = this.war.rnd; let s; if (W.bulletHit) s = W.bulletHit(wh, d.cal) || 'mud'; else { s = wh.kind === 'tree' ? 'wood' : wh.kind === 'rock' ? 'rock' : wh.kind === 'water' ? 'water' : wh.kind === 'building' || wh.kind === 'bridge' ? 'concrete' : W.surface(p.x, p.z); this.war.fx.impact(s, p, V(wh.nx, wh.ny, wh.nz), d.cal); } if (r() < .4) this.war.audio.play(s === 'wood' ? 'impact_wood' : s === 'water' ? 'impact_water' : s === 'metal' ? 'impact_metal' : s === 'concrete' || s === 'rock' || s === 'brick' ? (r() < .5 ? 'ricochet' : 'impact_dirt') : 'impact_dirt', p, { vol: .7 }); }
  /** a salvo covers the whole area: every rocket takes another enemy near the target, or bare ground between them */
  spread(u, t) { const r = this.war.rnd, L = []; for (const [e] of u.sees) if (e.alive && e !== t && e.def.kind !== 'air' && !e.submerged && Math.hypot(e.pos.x - t.pos.x, e.pos.z - t.pos.z) < 75) L.push(e); if (r() < .30) return t; if (L.length && r() < .62) return L[r() * L.length | 0]; const a = r() * 6.28, d = 12 + r() * 30, x = t.pos.x + Math.sin(a) * d, z = t.pos.z + Math.cos(a) * d; return { spot: true, alive: true, pos: V(x, Math.max(0, this.war.world.ground(x, z)), z), vel: V(0, 0, 0), def: { h: 0, kind: 'spot' } }; }
  superelev(dist, v) { return clamp(dist * G / (2 * v * v), 0, .5); }
  // bullets passing close pin people down
  suppress(a, b, by, k) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz) || 1; let crack = null;
    this.war.grid.each(b.x, b.z, 9, u => { if (u.team === by.team || u.def.kind !== 'man' || !u.alive) return; const t = clamp(((u.pos.x - a.x) * dx + (u.pos.y + 1 - a.y) * dy + (u.pos.z - a.z) * dz) / (L * L), 0, 1), q = Math.hypot(a.x + dx * t - u.pos.x, a.y + dy * t - u.pos.y - 1, a.z + dz * t - u.pos.z); if (q < 5) { u.supp = Math.min(1.4, u.supp + k * .16 * (1 - q / 5.5)); u.lastNear = this.war.time; this.war.hear(u, by, .35); if (q < 2.5) crack = u; } });
    if (crack && this.war.rnd() < .5) this.war.audio.play('bullet_crack', crack.pos, { vol: .8 });
  }
  // indirect fire: solve the high arc for a fixed charge
  lob(u, w, m, at, err, tgt) {
    const d = w.def, war = this.war, r = war.rnd, D0 = Math.hypot(at.x - m.x, at.z - m.z), s = D0 * err * (1 + (u.zero ? 0 : .8)), a = r() * 6.28, q = Math.sqrt(r()) * s * 1.6; const tx = at.x + Math.cos(a) * q, tz = at.z + Math.sin(a) * q, dx = tx - m.x, dz = tz - m.z, D = Math.hypot(dx, dz) || 1, hy = at.y - m.y;
    const el = d.rocket ? .82 : d.cal < 100 ? 1.15 : .88, t2 = 2 * (D * Math.tan(el) - hy) / G, T = Math.sqrt(Math.max(t2, .5)), vh = D / T, vy = vh * Math.tan(el); const v = V(dx / D * vh, vy, dz / D * vh), n = Math.hypot(v.x, v.y, v.z);
    war.fx.muzzle(d.fx, m, V(v.x / n, v.y / n, v.z / n)); war.audio.play(d.snd, m, { vol: 1.1 }); if (d.cal > 100) { war.audio.play('boom_deep', m, { vol: .7, pitch: 1.1 }); war.cam?.shake?.(m, d.rocket ? .7 : 1.5); }
    // real flight is faster than the arc suggests: speed up time so shells arrive in 3-9 s
    const k = clamp(T / clamp(2.4 + D / 210, 2.6, 8.5), .6, 4); this.add({ type: 'arc', d, u, team: u.team, p: V(m.x, m.y, m.z), v, k, T: T / k, life: T / k + 3, tgt, view: d.rocket ? 'missile' : d.cal < 100 ? 'bomb' : null, scale: d.rocket ? 2.2 : 1, trail: war.fx.trail(d.rocket ? 'missile' : 'lob'), at: V(tx, at.y, tz) }); return { x: tx, z: tz, T: T / k };
  }
  add(p) { p.id = this.id++; p.t = 0; p.life = p.life || 9; this.shots.push(p); this.war.view?.addShot(p); return p; }
  throwGrenade(u, from, at, pack) { const T = clamp(Math.hypot(at.x - from.x, at.z - from.z) / 15, .8, 1.9); this.add({ type: 'nade', d: pack ? { blast: [6.5, 560], power: 9, pen: 34, cal: 90 } : { blast: [6.5, 125], power: 1, pen: 6, cal: 40 }, u, team: u.team, p: from, v: V((at.x - from.x) / T, (at.y - from.y) / T + G * T / 2, (at.z - from.z) / T), fuse: T + .7 + this.war.rnd() * .8, life: 6, view: 'grenade' }); }

  // ------------------------------------------------------------------ simulation step
  step(dt) {
    const war = this.war, W = war.world, S = this.shots, now = war.time; for (let i = this.later.length - 1; i >= 0; i--) if (this.later[i].t <= now) { const f = this.later[i].fn; this.later[i] = this.later[this.later.length - 1]; this.later.pop(); f(); }
    for (let i = this.flares.length - 1; i >= 0; i--) { const f = this.flares[i]; f.t -= dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vy -= 6 * dt; f.vx *= .985; f.vz *= .985; if (f.t <= 0) this.flares.splice(i, 1); }
    for (let i = S.length - 1; i >= 0; i--) {
      const p = S[i]; p.t += dt; let dead = p.t > p.life; const a = p.p, v = p.v; p.o = { x: a.x, y: a.y, z: a.z };
      if (!dead) switch (p.type) {
        case 'shell': { p.trail?.move(a, dt); v.y -= G * p.g * dt; const n = this.move(p, dt); if (n) dead = true; else if (p.d.prox && p.tgt && p.tgt.alive && p.tgt.def.kind === 'air') { const q = p.tgt.pos, d = Math.hypot(q.x - a.x, q.y + 1 - a.y, q.z - a.z); if (d < p.d.prox + Math.min(2.5, p.tgt.def.size[0] * .4)) { this.boom(p, a, p.tgt); dead = true; } else if (p.t > .3 && war.rnd() < .01) { war.fx.explosion('air', a, .35); dead = true; } } break; }
        case 'rocket': { v.y -= G * .22 * dt; p.trail?.move(a, dt); if (this.aps(p) || this.move(p, dt)) dead = true; break; }
        case 'missile': dead = this.guide(p, dt); break;
        case 'bomb': case 'depth': { v.y -= G * (p.type === 'bomb' ? 1.25 : 1) * dt; if (p.type === 'bomb' && p.at) { p.gy ??= p.at.y ?? Math.max(0, war.world.ground(p.at.x, p.at.z)); const h_ = Math.max(0, a.y - p.gy), k = Math.max(.2, (v.y + Math.sqrt(v.y * v.y + 24.5 * h_)) / 12.25); v.x += clamp((p.at.x - a.x) / k - v.x, -26, 26) * dt * 1.4; v.z += clamp((p.at.z - a.z) / k - v.z, -26, 26) * dt * 1.4; }
          if (p.type === 'depth' && p.sunk !== undefined) { a.x += v.x * dt * .1; a.z += v.z * dt * .1; a.y -= 7 * dt; if (a.y < p.sunk) { this.explode(V(a.x, a.y, a.z), p.d, p.u, null, 'water'); dead = true; } break; }
          if (p.type === 'depth' && a.y <= .1 && W.depth(a.x, a.z) > 0) { p.sunk = -Math.min(7, W.depth(a.x, a.z) - .5); war.fx.splash?.(V(a.x, 0, a.z), 1); if (p.mesh) p.mesh.visible = false; break; } if (this.move(p, dt)) dead = true; break; }
        case 'arc': { const h = dt * p.k; v.y -= G * h; const n = this.move(p, h); if (!p.whistle && p.t > p.T - 2.1 && p.d.cal > 60) { p.whistle = 1; war.audio.play('incoming_shell', p.at, { vol: .9 }); war.warn(p); } p.trail?.move(a, dt); if (p.trail && v.y < 0 && p.d.rocket) { p.trail.stop(); p.trail = null; } if (n) dead = true; break; }
        case 'torp': { const t = p.tgt && p.tgt.alive ? p.tgt.pos : p.at, dx = t.x - a.x, dz = t.z - a.z, L = Math.hypot(dx, dz) || 1, y = Math.atan2(v.x, v.z), w = clamp(wrap(Math.atan2(dx, dz) - y), -(p.tgt && p.tgt.def && p.tgt.def.ship === 'boat' ? .13 : .35) * dt, (p.tgt && p.tgt.def && p.tgt.def.ship === 'boat' ? .13 : .35) * dt), s = Math.min(p.d.speed, Math.hypot(v.x, v.z) + 9 * dt); v.x = Math.sin(y + w) * s; v.z = Math.cos(y + w) * s; a.x += v.x * dt; a.z += v.z * dt; war.fx.wake?.('t' + p.id, V(a.x, 0, a.z), V(v.x / s, 0, v.z / s), s, .5); const h = this.sweep(p.o.x, -.5, p.o.z, a.x, -.5, a.z, p.u, .4); if (h && h.u !== p.u && p.t > 1.2) { this.damage(h.u, { dmg: p.d.dmg * (.8 + war.rnd() * .4), pen: p.d.pen, by: p.u, w: p.d, face: 'side', at: V(h.x, 0, h.z), dir: V(v.x / s, 0, v.z / s) }); this.explode(V(h.x, 0, h.z), p.d, p.u, h.u, 'water'); dead = true; } else if (W.depth(a.x, a.z) < 1.4) { this.explode(V(a.x, 0, a.z), p.d, p.u, null, 'water'); dead = true; } break; }
        case 'nade': { v.y -= G * dt; const g = W.ground(a.x, a.z, a.y); a.x += v.x * dt; a.y += v.y * dt; a.z += v.z * dt; if (!p.still) { const L = Math.hypot(v.x, v.y, v.z) || 1, h = W.ray(p.o.x, p.o.y, p.o.z, v.x / L, v.y / L, v.z / L, L * dt + .05); if (h && h.kind !== 'water') { a.x = h.x + h.nx * .06; a.y = h.y + h.ny * .06; a.z = h.z + h.nz * .06; const q = v.x * h.nx + v.y * h.ny + v.z * h.nz; v.x = (v.x - 1.35 * q * h.nx) * .5; v.y = (v.y - 1.35 * q * h.ny) * .42; v.z = (v.z - 1.35 * q * h.nz) * .5; if (L > 2) war.audio.play('grenade_bounce', a, { vol: .6 }); if (L < 1) p.still = 1; } else if (a.y < g + .04) { a.y = g + .04; v.y = Math.abs(v.y) * .3; v.x *= .55; v.z *= .55; } } else { v.x = v.y = v.z = 0; } if (!p.warned && p.t > .55) { p.warned = 1; war.warn({ at: a, d: p.d, team: p.team, nade: 1 }); } if (p.t > p.fuse) { this.boom(p, V(a.x, a.y + .15, a.z)); dead = true; } break; }
      }
      if (dead) { p.trail?.stop(); war.view?.dropShot(p); S.splice(i, 1); } else if (Math.abs(a.x) > 1700 + EXTRA || Math.abs(a.z) > 1700 + EXTRA) { p.t = 1e9; }
    }
    this.stepMines();
  }
  // straight step with collision; detonates and returns the hit
  move(p, dt) {
    const a = p.p, v = p.v, W = this.war.world, nx = a.x + v.x * dt, ny = a.y + v.y * dt, nz = a.z + v.z * dt, L = Math.hypot(v.x, v.y, v.z) * dt || 1e-6; let h = null, T = 1; const r = W.ray(a.x, a.y, a.z, v.x * dt / L, v.y * dt / L, v.z * dt / L, L); if (r) T = r.t / L;
    const u = this.sweep(a.x, a.y, a.z, a.x + (nx - a.x) * T, a.y + (ny - a.y) * T, a.z + (nz - a.z) * T, p.t < .35 || p.d.type === 'bomb' ? p.u : null); if (u && !(u.u.team === p.team && u.u.def.kind === 'air' && u.u.alive) && !(p.t < .5 && u.u.team === p.team && u.u !== p.tgt)) h = { u: u.u, x: u.x, y: u.y, z: u.z, hit: u }; else if (r) h = { x: r.x, y: r.y, z: r.z, wh: r };
    if (this.war.shields.length) { const q = shieldT(this.war, p.team, a.x, a.y, a.z, h ? h.x : nx, h ? h.y : ny, h ? h.z : nz); if (q <= 1) { const s = met, d = p.d, x = a.x + ((h ? h.x : nx) - a.x) * q, y = a.y + ((h ? h.y : ny) - a.y) * q, z = a.z + ((h ? h.z : nz) - a.z) * q; a.x = x; a.y = y; a.z = z; shieldHit(this.war, s, x, y, z, (d.dmg || 0) * .75 + (d.blast ? d.blast[1] * .5 : 0), p.u); if (d.blast) { this.wh = null; this.explode(V(x, y, z), d, p.u, s.u, 'air', p.team); } return { shield: s, x, y, z }; } }
    if (!h) { a.x = nx; a.y = ny; a.z = nz; return null; } a.x = h.x; a.y = h.y; a.z = h.z; this.boom(p, V(h.x, h.y, h.z), h.u, h.hit, h.wh); return h;
  }
  guide(p, dt) {
    const war = this.war, a = p.p, v = p.v, d = p.d; p.burn += dt; const s0 = Math.hypot(v.x, v.y, v.z) || 1, s = Math.min(d.speed, s0 + d.speed * 1.6 * dt); let t = p.tgt; if (t && !t.alive && !t.flare) { p.tgt = t = null; } p.trail?.move(a, dt);
    if (t) {
      if (!t.flare && t.def.kind === 'air') this.countermeasures(p, t);
      const q = t.flare ? t : t.pos, vel = t.vel || { x: 0, y: 0, z: 0 }, off = t.flare ? 0 : t.def.kind === 'air' ? .8 : t.def.h * .5; let dx = q.x - a.x, dy = q.y + off - a.y, dz = q.z - a.z, L = Math.hypot(dx, dy, dz) || 1; const tt = Math.min(L / s, 2.2); dx += vel.x * tt; dy += (vel.y || 0) * tt; dz += vel.z * tt; const H = Math.hypot(dx, dz); if (d.top && H > (t.spot ? 320 : 90)) dy += Math.min(46, H * .22); else if (t.def && t.def.kind !== 'air' && H > 60) dy += Math.min(9, H * .03); L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
      const c = clamp((v.x * dx + v.y * dy + v.z * dz) / s0, -1, 1), an = Math.acos(c), mx = d.turn * dt * (t.spot ? 2.6 : p.t < .35 ? .4 : d.hunter && t.def?.kind === 'air' ? t.speed > 60 ? .7 : 1.6 : 1), k = an < 1e-4 ? 1 : Math.min(1, mx / an); let x = v.x / s0 * (1 - k) + dx * k, y = v.y / s0 * (1 - k) + dy * k, z = v.z / s0 * (1 - k) + dz * k; const n = Math.hypot(x, y, z) || 1; v.x = x / n * s; v.y = y / n * s; v.z = z / n * s; if (an > 1.75 && p.t > .8) p.tgt = null; // overshot
      const D = Math.hypot(q.x - a.x, q.y + off - a.y, q.z - a.z), near = t.spot ? 0 : t.flare ? 4 : t.def.kind === 'air' ? Math.min(7, t.def.size[0] * .7 + 2) : 0; if (near && D < near + s * dt * .5) { this.boom(p, V(a.x, a.y, a.z), t.flare ? null : t); return true; }
    } else { v.x *= s / s0; v.y = v.y * s / s0 - 12 * dt; v.z *= s / s0; }
    if (this.aps(p)) return true; return !!this.move(p, dt);
  }
  /** six flares out of an aircraft. Missiles really do follow them */
  puff(t) { const war = this.war; t.flares--; t.flareT = war.time; const s = Math.sin(t.yaw), c = Math.cos(t.yaw); for (let i = 0; i < 6; i++) this.after(i * .11, () => { if (!t.alive) return; const sd = i % 2 ? 1 : -1, f = { x: t.pos.x, y: t.pos.y, z: t.pos.z, vx: (t.vel?.x || 0) * .5 + c * sd * 11, vy: -3, vz: (t.vel?.z || 0) * .5 - s * sd * 11, t: 3.2, flare: true, alive: true }; f.vel = { x: f.vx, y: -6, z: f.vz }; this.flares.push(f); war.fx.flare?.(V(f.x, f.y, f.z), V(f.vx, f.vy, f.vz)); if (i === 0) war.audio.play('flare_pop', t.pos); }); }
  countermeasures(p, t) {
    const war = this.war, D = Math.hypot(t.pos.x - p.p.x, t.pos.y - p.p.y, t.pos.z - p.p.z); t.warned = war.time; t.threatM = p; if (D < 210 && !p.dodged && t.flares > 0 && !t.dead) { p.dodged = 1; this.puff(t); this.after(.25, () => { if (war.rnd() < (p.d.hunter ? t.speed > 60 ? .75 : .25 : p.d.guide === 'ir' ? .62 : p.d.guide === 'radar' ? .34 : .4) * (t.def.heli ? .8 : 1) && this.flares.length) p.tgt = this.flares[this.flares.length - 1]; }); }
  }
  // active protection of the heavy tank, point defence of warships
  aps(p) {
    const war = this.war; for (const u of war.defenders) { if (!u.alive || u.team === p.team) continue; const dx = u.pos.x - p.p.x, dy = u.pos.y + 1.5 - p.p.y, dz = u.pos.z - p.p.z, D = Math.hypot(dx, dy, dz), s = Math.hypot(p.v.x, p.v.y, p.v.z) || 1; if (u.def.aps) { if (D < 9 + s / 30 * 1.2 && D > 2 && u.apsN > 0 && war.time > u.apsT && (dx * p.v.x + dy * p.v.y + dz * p.v.z) / (D * s) > .7) { u.apsN--; u.apsT = war.time + .9; war.fx.muzzle('auto', V(u.pos.x - dx / D * 2.4, u.pos.y + 2.4, u.pos.z - dz / D * 2.4), V(-dx / D, -dy / D, -dz / D)); war.fx.explosion('air', p.p, .7); war.audio.play('expl_small', p.p, { vol: 1.1 }); war.emit('intercept', { unit: u }); return true; } }
      else if (D < 260 && p.type === 'missile' && war.time > (u.ciwsT || 0) && (dx * p.v.x + dy * p.v.y + dz * p.v.z) / (D * s) > .8) { u.ciwsT = war.time + .16; u.ciwsAim = p; const m = u.muzzle ? u.muzzle('ciws') : V(u.pos.x, u.pos.y + 14, u.pos.z); war.fx.tracer(m, V(p.p.x, p.p.y, p.p.z), { team: u.team, cal: 20, speed: 1000 }); war.audio.play('ciws', m, { vol: .7, id: u.id }); if (war.rnd() < .075) { war.fx.explosion('air', p.p, 1); war.audio.play('expl_air', p.p); return true; } } }
    return false;
  }
  // ------------------------------------------------------------------ detonation
  boom(p, at, u, hit, wh) {
    const d = p.d, war = this.war; if (u && p.type !== 'nade') { const v = p.v, s = Math.hypot(v.x, v.y, v.z) || 1, dir = V(v.x / s, v.y / s, v.z / s); let face = hit?.face; if (!face && u.def.kind !== 'man') { const y = wrap(Math.atan2(-v.x, -v.z) - u.yaw); face = v.y < -s * .55 ? 'top' : Math.abs(y) < .8 ? 'front' : Math.abs(y) > 2.3 ? 'rear' : 'side'; } if (d.top && u.def.kind === 'veh') face = 'top'; if (d.dmg) this.damage(u, { dmg: d.dmg * (.8 + war.rnd() * .4), pen: d.pen, by: p.u, w: d, dir, face, at, up: hit?.up, low: hit?.low, side: hit?.side }); }
    if (d.glow && !(at.y < .3 && !u && war.world.depth(at.x, at.z) > .5)) { this.wh = null; war.fx.plasmaBurst?.(at, d.glow * .55, u && u.def.kind !== 'man'); war.audio.play('al_burst', at, { vol: clamp(.45 + d.glow * .22, .4, 1), pitch: clamp(1.35 - d.glow * .2, .8, 1.3) }); war.heat(at, 2, p.u); if (d.glow > 1.3) war.cam?.shake?.(at, d.glow * .16); war.world.blast(at.x, at.y, at.z, d.blast[0] * .7, d.power); this.splash(at, d.blast[0], d.blast[1], d.pen, p.u, u, d); return; }
    if (d.acid) { const wet = !u && at.y < .3 && war.world.depth(at.x, at.z) > .5, air = u?.def.kind === 'air' || !u && !wh, k = d.acid; this.wh = null; const big = k > 200, med = k > 20; war.audio.play(big ? 'acid_big' : med ? 'acid_burst' : 'acid_hit', at, { vol: big ? 1.5 : med ? clamp(.6 + k / 160, .6, 1.3) : clamp(.35 + k / 22, .4, .8), pitch: med && !big ? clamp(1.2 - k / 300, .8, 1.15) : 1 }); if (d.power >= 1) { war.cam?.shake?.(at, clamp(d.power / 7, .12, 3)); war.heat(at, 2 + d.power, p.u); } if (big) { war.audio.play('expl_big', at, { vol: 1.3 }); war.audio.play('boom_deep', at, { vol: 1.5, pitch: .75 }); war.fx.explosion('bomb', at, 1.1, false); } if (!air) war.world.blast(at.x, at.y, at.z, d.blast[0] * .75, d.power); else if (d.power < 2 && wh && war.world.bulletHit && !u) war.world.bulletHit(wh, d.cal); war.fx.acidBurst?.(at, k, wet ? 'water' : air ? 'air' : u ? u.def.kind === 'man' ? 'man' : 'solid' : 'ground', wh && wh.kind !== 'water' ? { x: wh.nx || 0, y: wh.ny ?? 1, z: wh.nz || 0 } : null); if (d.gas && !(air && at.y - Math.max(0, war.world.height(at.x, at.z)) > 9)) gas(war, at.x, at.z, d.gas[0], d.gas[1], p.u); this.splash(at, d.blast[0], d.blast[1], d.pen, p.u, u, d); return; }
    if (!d.blast) return; const water = !u && wh?.kind === 'water' || !u && at.y < .3 && war.world.depth(at.x, at.z) > .5; this.wh = u ? null : wh; this.explode(at, d, p.u, u, water ? 'water' : u && u.def.kind === 'air' ? 'air' : d.kinetic ? 'heat' : d.cal < 60 ? (d.cal < 41 && p.type !== 'nade' ? 'small' : 'grenade') : d.type === 'bomb' ? 'bomb' : d.type === 'arc' && d.cal > 100 ? 'artillery' : d.cal > 95 || p.type === 'shell' ? 'shell' : p.type === 'nade' ? 'grenade' : 'heat', p.team);
  }
  explode(at, d, by, skip, kind, team) {
    const war = this.war, [R, D] = d.blast, pw = d.power || 1; const big = pw >= 12 ? 'expl_big' : pw >= 2 ? 'expl_med' : 'expl_small';
    if (kind === 'small') { if (this.wallT !== war.time) { this.wallT = war.time; this.wallN = 0; } // breaking walls is dear: one shell per step does it, the others only spark
      if (this.wh && this.wh.kind !== 'water' && war.world.bulletHit && (this.wh.kind !== 'building' || this.wallN++ < 1)) war.world.bulletHit(this.wh, d.cal); else war.fx.impact(skip ? 'metal' : war.world.surface(at.x, at.z), at, V(0, 1, 0), d.cal); { const hull = skip && (skip.def.kind === 'sea' || skip.def.kind === 'air'), fly = by?.def?.kind === 'air'; war.fx.explosion(hull ? 'heat' : 'grenade', at, hull ? .42 : fly ? .75 : .4, hull); war.audio.play('expl_small', at, { vol: hull ? .9 : fly ? .75 : .5 }); } }
    else { war.fx.explosion(kind, at, kind === 'bomb' ? 1.25 : kind === 'artillery' ? 1 : kind === 'air' ? clamp(pw / 2.2, .7, 1.7) : skip?.def?.kind === 'sea' ? 1.5 : 1, !!skip && skip.def?.kind !== 'man' && (skip.def?.kind === 'sea' || skip.def?.kind === 'air')); if (kind === 'water' && skip?.def?.kind === 'sea') { war.fx.explosion('vehicle', V(at.x, 2, at.z), clamp(pw / 8, .7, 1.7), true); war.audio.play('expl_big', at, { vol: 1.2 }); } /* a torpedo or depth charge that finds a hull: fire as well as water */ war.audio.play(kind === 'water' ? 'expl_water' : kind === 'air' ? 'expl_air' : big, at, { vol: clamp(.6 + pw / 14, .6, 1.4) }); if (pw >= 2.4) war.audio.play('boom_deep', at, { vol: clamp(.3 + pw / 12, .4, 1.3), pitch: clamp(1.25 - pw / 40, .8, 1.2) }); }
    if (pw >= 1) { war.cam?.shake?.(at, clamp(pw / 7, .15, 2.4)); war.heat(at, pw >= 8 ? 10 : 2 + pw, by); } if (kind !== 'air') war.world.blast(at.x, at.y, at.z, R * .8, pw);
    this.splash(at, R, D, d.pen, by, skip, d);
  }
  splash(at, R, D, pen, by, skip, d) {
    const war = this.war, W = war.world, list = []; war.grid.each(at.x, at.z, R * 3 + 6, u => list.push(u)); for (const u of war.big) if (!list.includes(u) && Math.hypot(u.pos.x - at.x, u.pos.z - at.z) < R + u.def.size[1]) list.push(u);
    for (const u of list) { if (u.inside || !u.alive) continue; const man = u.def.kind === 'man', cy = u.pos.y + (man ? u.bodyH * .5 : u.def.h * .5), dx = u.pos.x - at.x, dy = cy - at.y, dz = u.pos.z - at.z; let q = Math.hypot(dx, dy, dz) - (man ? .3 : Math.min(u.def.size[0], u.def.size[1]) * .9); q = Math.max(0, q);
      if (man && q < R * 3) { u.supp = Math.min(1.6, u.supp + clamp(1.5 - q / R * .5, 0, 1.2)); u.lastNear = war.time; if (by && by.team !== u.team) war.hear(u, by, .2); } if (u === skip || q > R) continue; const f = 1 - q / R; let k = D * f * f * (.75 + war.rnd() * .5); if (by && by.team === u.team && by !== u) k *= .55; if (war.shields.length) { k *= blastThrough(war, u.team, at, u.pos.x, cy, u.pos.z); if (k < .5) continue; }
      if (man) { const s = W.los(at.x, at.y + .5, at.z, u.pos.x, u.pos.y + Math.min(1.1, u.bodyH * .7), u.pos.z); k *= s < .25 ? .16 : .5 + s * .5; if (u.bodyH < .6) k *= .55; const L = Math.hypot(dx, dz) || 1; this.damage(u, { dmg: k, pen: 0, by, w: d, dir: V(dx / L, .35, dz / L), at, blast: f * clamp((d.power || 1) / 2, .5, 3) }); }
      else { const side = pen * (q < .4 ? 1 : f * .8); this.damage(u, { dmg: k * 1.2, pen: side, by, w: d, dir: V(dx, dy, dz), at, face: dy < -1 && u.def.kind === 'veh' ? 'top' : 'side', low: true, splash: true }); } }
  }
  // ------------------------------------------------------------------ damage model
  damage(u, h) {
    if (u.def.kind === 'air') { const ours = u.def.grp !== 'aliens', dog = h.by?.def?.kind === 'air' && h.by.def.grp !== 'aliens', ms = h.w?.type === 'missile'; if (ours && h.by && h.by.team === u.team && h.splash) return; /* aircraft of the army and the future can take some fire, only a missile hits them with full force. Among themselves they hit a little harder */ const f = ours ? ms ? dog ? 1.15 : 1 : dog ? .95 : h.w?.flak || .6 : dog ? 1.2 : 1; if (f !== 1) h = { ...h, dmg: h.dmg * f }; }
    const war = this.war; if (!u.alive || u.inside) return; if (u.takeHit && u.takeHit(h)) return; if (h.w?.acid) soak(war, u, h); const def = u.def, r = war.rnd; if (h.w?.hunter && def.kind === 'air') h = { ...h, dmg: h.dmg * (u.speed > 60 ? .7 : 1.7) }; /* rockets made for helicopters and airships: a fast jet is hard to catch */ if (def.airK && h.by?.def?.kind === 'air') h = { ...h, dmg: h.dmg * def.airK, pen: h.pen * 1.6 }; /* too big to hide from what comes from above */ if (def.tough || u.marked > war.time) h = { ...h, dmg: h.dmg * (def.tough || 1) * (u.marked > war.time ? 1.3 : 1) }; { const md = war.mods[u.team], f = (u.pilot && !u.pilot.script ? .55 : 1) * (md && def.id !== 'hq' ? (def.kind === 'man' ? md.armor : md.plate) ?? 1 : 1) * (h.by && h.by.team !== u.team ? war.mods[h.by.team]?.dmg || 1 : 1); if (f !== 1) h = { ...h, dmg: h.dmg * f }; } if (h.by && h.by.team !== u.team) { u.lastHit = war.time; u.lastHitBy = h.by; war.hear(u, h.by, .6); }
    if (def.kind === 'man') {
      let k = h.dmg * (h.by && h.by !== u && h.by.team === u.team && !h.blast ? .3 : 1); const head = h.up > .86 && r() < .6 && !h.blast; if (head) k *= 2.4; else if (h.up !== undefined && h.up < .42) k *= .7; if (u.down) k *= .6; u.hp -= k; u.supp = Math.min(1.5, u.supp + .5); if (u.def.alien) war.fx.gore?.(h.at || u.pos, h.dir || V(0, 1, 0), clamp(k / 90, .25, .8), 'ichor'); else war.fx.blood?.(h.at || u.pos, h.dir || V(0, 1, 0), clamp(k / 45, .5, 1.6)); war.audio.play('hit_body', h.at || u.pos, { vol: clamp(.6 + k / 90, .6, 1.2) }); u.flinch(h, k); war.emit('hit', { unit: u, by: h.by, amount: k });
      if (u.hp <= 0) { const over = -u.hp; if (!u.down && !head && over < (h.blast ? 60 : 55) && r() < (h.blast ? .5 : .74)) u.goDown(h); else this.kill(u, h); } else if (h.blast > .55 && !u.down) u.knock(h); else if (r() < .55) war.audio.play('pain', u.pos, { vol: .8 }); return;
    }
    const A = def.arm, a = h.face === 'front' ? A[0] : h.face === 'rear' ? A[2] : h.face === 'top' ? A[3] : A[1], ratio = h.pen / Math.max(.4, a * (1 - u.corr * .62) * (.88 + r() * .24)); let k; if (ratio >= 1) k = h.dmg * (.85 + r() * .4); else if (ratio > .62) k = h.dmg * lerp(.12, .55, (ratio - .62) / .38); else k = h.dmg * .012 * ratio; if (def.heli && h.pen < 6 && !h.splash) k = Math.max(k, h.dmg * .06); /* rifles wear a helicopter down, slowly */ if (def.kind === 'air' && h.pen < 6) k *= .55; if (def.kind === 'sea' && h.pen < 5) k *= .25;
    if (ratio < .62 && h.w?.cal > 60 && !h.splash) { war.audio.play('hit_bounce', h.at || u.pos, { vol: 1.2 }); if (h.at) war.fx.armor?.(h.at, back(h), .8, true); }
    else if ((def.kind === 'air' || def.kind === 'sea') && h.at && k > u.maxHp * .03) { const f = clamp(k / u.maxHp * 3, .3, 1); war.audio.play('hit_armor', h.at, { vol: 1 + f * .7, pitch: def.kind === 'sea' ? .8 : 1.15 }); war.fx.armor?.(h.at, back(h), .3 + .7 * f); }
    else if (ratio >= .62 && h.w?.cal > 14 && !h.splash && h.at) { const big = h.w.cal > 60; war.audio.play('hit_armor', h.at, { vol: big ? 1.2 : .45, pitch: big ? 1 : 1.4 }); war.fx.armor?.(h.at, back(h), big ? 1 : .16); }
    u.hp -= k; if (k > .4) war.emit('hit', { unit: u, by: h.by, amount: k }); if (k > 30) u.view?.kick?.(h, clamp(k / 260, .12, 1)); u.view?.mark?.(h, k, ratio); u.hurt?.(h, k, ratio); if (k > 40) war.heat(u.pos, 4, h.by, u); if (u.hp <= 0) this.kill(u, h);
  }
  kill(u, h) {
    if (!u.alive) return; const war = this.war; u.alive = false; u.hp = 0; u.deadT = war.time; const by = h.by; if (by && by !== u && by.team !== u.team) { by.kills++; war.score(by.team).kills++; if (u.def.kind !== 'man' && by.def.kind === 'man' && war.rnd() < .7) war.arsenal.after(1.4, () => by.alive && war.audio.play('shout_destroyed', by.pos)); if (by.boss) by.boss.kills++; } war.score(u.team).lost++; u.die(h); war.emit('kill', { victim: u, killer: by, weapon: h.w }); war.heat(u.pos, u.def.kind === 'man' ? 4 : 12, by, u);
  }
  // ------------------------------------------------------------------ mines
  mine(u, x, z) { const m = { x, z, y: this.war.world.ground(x, z), team: u.team, u, id: this.id++ }; this.mines.push(m); this.war.view?.addMine(m); }
  stepMines() { const war = this.war; for (let i = this.mines.length - 1; i >= 0; i--) { const m = this.mines[i]; let go = null; war.grid.each(m.x, m.z, 5, u => { if (go || !u.alive || u.team === m.team || u.def.kind !== 'veh') return; const c = Math.cos(u.yaw), s = Math.sin(u.yaw), dx = m.x - u.pos.x, dz = m.z - u.pos.z, lx = Math.abs(dx * c - dz * s), lz = Math.abs(dx * s + dz * c); if (lx < u.def.size[0] && lz < u.def.size[1]) go = u; }); if (go) { this.mines.splice(i, 1); war.view?.dropMine(m); this.damage(go, { dmg: 420, pen: 60, by: m.u, w: { cal: 100 }, face: 'side', at: V(m.x, m.y, m.z), low: true, side: 1, mine: true, dir: V(0, 1, 0) }); this.explode(V(m.x, m.y + .2, m.z), { blast: [4, 80], power: 4, pen: 10, cal: 100 }, m.u, go, 'shell'); } } }
}
