// rays.js: what future weapons add to the arsenal. Light beams and rail slugs (solved at once), beams that burn for seconds, and
// projected shields that stop fast things coming from outside while slow ones (people, drones, thrown grenades) walk through.
import { clamp } from './rigmath.js';
import { hexWall, hexState, hexAt, hexHit, hexBreak, hexWorld } from './hex.js';
const gauss = r => (r() + r() + r() + r() - 2) * 1.22;

// ------------------------------------------------------------------ shields
// {u, kind 'cap'|'arc', x,y,z, r, h, yaw, half, hp, max, on, up 0..1, hits[] for the picture}
export function makeShield(u, o) { const s = { u, kind: 'cap', x: 0, y: 0, z: 0, r: 10, h: 0, yaw: 0, half: 1, hp: o.max, max: o.max, on: false, up: 0, hitT: -99, downT: -99, hits: [], n: 0, fell: 0, ...o }; s.hex = hexState(hexWall(s)); u.war.shields.push(s); return s; }
export function dropShield(u) { const L = u.war.shields; for (let i = L.length - 1; i >= 0; i--) if (L[i].u === u) L.splice(i, 1); }
/** how far along a->b (0..1) the first hostile shield is met from outside; 2 = none. The shield is left in `met` */
export let met = null;
export function shieldT(war, team, ax, ay, az, bx, by, bz) {
  let best = 2; met = null; const L = war.shields; for (let i = 0; i < L.length; i++) {
    const s = L[i]; if (!s.on || s.u.team === team) continue; const dx = bx - ax, dy = by - ay, dz = bz - az, px = ax - s.x, py = ay - s.y, pz = az - s.z;
    if (s.kind === 'cap') { const a = dx * dx + dy * dy + dz * dz, b = px * dx + py * dy + pz * dz, c = px * px + py * py + pz * pz - s.r * s.r; if (c <= 0) continue; const D = b * b - a * c; if (D < 0) continue; const t = (-b - Math.sqrt(D)) / a; if (t >= 0 && t <= 1 && t < best && hexAt(s, ax + dx * t, ay + dy * t, az + dz * t) >= 0) { best = t; met = s; } }
    else { const a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - s.r * s.r; if (c <= 0 || a < 1e-9) continue; const D = b * b - a * c; if (D < 0) continue; const t = (-b - Math.sqrt(D)) / a; if (t < 0 || t > 1 || t >= best) continue; const y = py + dy * t; if (y < -.2 || y > s.h) continue; const X = px + dx * t, Z = pz + dz * t; let q = Math.atan2(X, Z) - s.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); if (Math.abs(q) > s.half + .1 || hexAt(s, ax + dx * t, ay + dy * t, az + dz * t) < 0) continue; best = t; met = s; } }
  return best;
}
/** a shield takes `k` damage at a point: ripples for the picture, and in the end it falls */
export function shieldHit(war, s, x, y, z, k, by, quiet) {
  s.hp -= k * (by && war.mods[by.team]?.dmg || 1); s.hitT = war.time; const H = s.hits, q = H.length < 8 ? {} : H.shift(); q.x = x; q.y = y; q.z = z; q.t = war.time; q.k = clamp(k / 90, .25, 1.6); H.push(q); s.n++;
  if (!quiet) { const L = Math.hypot(x - s.x, y - s.y, z - s.z) || 1; war.fx.shieldSpark?.({ x, y, z }, { x: (x - s.x) / L, y: (y - s.y) / L, z: (z - s.z) / L }, clamp(k / 120, .2, 1.8)); war.audio.play('shield_hit', { x, y, z }, { vol: clamp(.35 + k / 260, .35, 1.1), pitch: clamp(1.25 - k / 900, .8, 1.25) }); }
  if (by) { s.u.lastHit = war.time; s.u.lastHitBy = by; war.hear(s.u, by, .6); }
  if (s.hp > 0 && s.on) { const L = hexHit(s, x, y, z, k, war.time); if (L.length) { war.audio.play('shield_hit', { x, y, z }, { vol: 1, pitch: .62 }); if (!s.crT || war.time - s.crT > .12) { s.crT = war.time; war.audio.play('shield_fall', { x, y, z }, { vol: Math.min(.55, .16 + L.length * .06), pitch: 1.5 + war.rnd() * .3 }); } for (const c of L.slice(0, 5)) war.fx.shieldPanel?.(hexWorld(s, c), s); } }
  if (s.hp <= 0 && s.on) { hexBreak(s, x, y, z, war.time); s.on = false; s.hp = 0; s.downT = war.time; s.fell = 1; war.audio.play('shield_fall', s.u.pos, { vol: 1 }); war.fx.shieldFall?.(s); war.heat(s.u.pos, 6, s.u, by); s.u.shieldDown?.(); }
}
/** a blast outside does little to those under a shield. Returns what is left (0..1) for a unit at x,y,z */
export function blastThrough(war, team, at, x, y, z) { if (!war.shields.length) return 1; const t = shieldT(war, null, at.x, at.y, at.z, x, y, z); return t <= 1 && met ? met.u.team === team ? .06 : .5 : 1; }

// ------------------------------------------------------------------ light in the air
/** what smoke and rain leave of a beam between two points (0..1) */
export function clear(war, ax, ay, az, bx, by, bz) {
  let v = 1; for (const s of war.world.solids?.smokes || []) { const dx = bx - ax, dy = by - ay, dz = bz - az, px = s.x - ax, py = s.y - ay, pz = s.z - az, A = dx * dx + dy * dy + dz * dz + 1e-9, t = clamp((px * dx + py * dy + pz * dz) / A, 0, 1), d2 = (px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2, r2 = s.r * s.r; if (d2 < r2) v *= Math.exp(-3.4 * Math.sqrt(r2 - d2) * s.k); }
  if (war.R?.look?.rain) v *= Math.exp(-Math.hypot(bx - ax, by - ay, bz - az) / 520); return v;
}
const V = (x, y, z) => ({ x, y, z });
/** first thing on a ray: {t metres, x,y,z, wh world hit | uh unit hit | sh shield} */
export function trace(A, u, ax, ay, az, dx, dy, dz, R, skip) {
  const war = A.war, wh = war.world.ray(ax, ay, az, dx, dy, dz, R); let t = wh ? wh.t : R; const o = { t, wh, uh: null, sh: null }; const uh = A.sweep(ax, ay, az, ax + dx * t, ay + dy * t, az + dz * t, skip || u, .04); if (uh) { o.t = t *= uh.t; o.uh = uh; o.wh = null; }
  if (war.shields.length) { const q = shieldT(war, u.team, ax, ay, az, ax + dx * t, ay + dy * t, az + dz * t); if (q <= 1) { o.t = t *= q; o.sh = met; o.uh = o.wh = null; } } o.x = ax + dx * t; o.y = ay + dy * t; o.z = az + dz * t; return o;
}
/** one pulse of light or one rail slug, called by Arsenal.shoot */
export function fireRay(A, u, w, m, at, err, tgt) {
  const war = A.war, d = w.def, r = war.rnd, fx = war.fx; let dx = at.x - m.x, dy = at.y - m.y, dz = at.z - m.z, L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L; const e1 = gauss(r) * err, e2 = gauss(r) * err * .7, hl = Math.hypot(dx, dz) || 1; dx += -dz / hl * e1; dz += dx / hl * e1; dy += e2; L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L; const dir = V(dx, dy, dz);
  war.audio.play(d.snd, m, { vol: d.vol || 1, id: u.id, own: !!u.pilot && !u.pilot.script, rate: d.rate }); if (d.rail) { war.audio.play('boom_deep', m, { vol: .3, pitch: 1.5 }); war.cam?.shake?.(m, .5); }
  let ax = m.x, ay = m.y, az = m.z, left = d.range * 1.2, pen = d.pen, dmg = d.dmg, skip = u, n = d.rail ? 3 : 1, end = null; while (n-- > 0 && left > 2) {
    const q = trace(A, u, ax, ay, az, dx, dy, dz, left, skip); end = q; const v = d.rail ? 1 : clear(war, m.x, m.y, m.z, q.x, q.y, q.z), p = V(q.x, q.y, q.z), dist = Math.hypot(q.x - m.x, q.y - m.y, q.z - m.z), fall = clamp(1.12 - dist / d.range * .4, .6, 1) * v; A.suppress(m, p, u, d.sup || 1);
    if (q.sh) { shieldHit(war, q.sh, q.x, q.y, q.z, dmg * fall * (d.rail ? 1.15 : .9), u); break; }
    if (q.uh && skip !== u && q.uh.u.team === u.team) break; // what is left of a slug does not go on into friends
    if (q.uh) { const flesh = q.uh.u.def.kind === 'man'; if (d.rail) fx.impact(q.uh.u.def.alien ? 'hide' : flesh ? 'flesh' : 'metal', p, V(-dx, -dy, -dz), d.cal); else fx.beamHit?.(p, V(-dx, -dy, -dz), flesh ? 'flesh' : 'metal', clamp(dmg / 120, .3, 1.3)); if (!flesh && !d.rail) war.audio.play('impact_metal', p, { vol: .4, pitch: 1.3 }); A.damage(q.uh.u, { dmg: dmg * fall * (.85 + r() * .3), pen: pen * (.5 + .5 * v), by: u, w: d, dir, face: q.uh.face, at: p, up: q.uh.up, low: q.uh.low, side: q.uh.side }); if (!d.rail) break; pen *= .62; dmg *= .7; skip = q.uh.u; ax = q.x + dx * .3; ay = q.y + dy * .3; az = q.z + dz * .3; left -= q.t + .3; continue; }
    if (q.wh) { if (d.rail) { A.scenery(q.wh, p, d); fx.explosion('grenade', p, .55); war.audio.play('expl_small', p, { vol: .7 }); if (q.wh.kind !== 'water') war.world.blast(p.x, p.y, p.z, 1.4, 2.2); A.splash(p, 2.2, 45, 6, u, null, d); } else { if (q.wh.kind !== 'water' && r() < .5) war.world.bulletHit?.(q.wh, d.cal); fx.beamHit?.(p, V(q.wh.nx, q.wh.ny, q.wh.nz), q.wh.kind === 'water' ? 'water' : war.world.hitSurface?.(q.wh) || 'mud', clamp(dmg / 120, .3, 1.3)); } } break; }
  if (end) d.rail ? fx.rail?.(m, V(end.x, end.y, end.z)) : fx.pulse?.(m, V(end.x, end.y, end.z), { w: d.wide || 1, team: u.team, life: d.life || .16, tint: d.fx === 'glow' ? [.5, 1, .82] : undefined }); u.view?.lit?.(m); return end;
}
/** a beam that stays on. Call every step while it burns; `b` keeps its state: {to, dwell, unit, acc, k}. dir = where the barrel points */
export function burnRay(A, u, w, b, m, dx, dy, dz, dt, power = 1) {
  const war = A.war, d = w.def, q = trace(A, u, m.x, m.y, m.z, dx, dy, dz, d.range * 1.1), t = b.to || (b.to = V(0, 0, 0)), v = d.acid ? 1 : clear(war, m.x, m.y, m.z, q.x, q.y, q.z); t.x = q.x; t.y = q.y; t.z = q.z; b.k = v * power; b.t = war.time; b.kind = q.sh ? 'shield' : q.uh ? q.uh.u.def.kind === 'man' ? 'flesh' : 'metal' : q.wh ? q.wh.kind === 'water' ? 'water' : 'ground' : ''; const n = b.n || (b.n = V(0, 1, 0)); if (q.wh) { n.x = q.wh.nx; n.y = q.wh.ny; n.z = q.wh.nz; } else { n.x = -dx; n.y = -dy; n.z = -dz; }
  const e = q.uh?.u || q.sh?.u || null; if (e !== b.unit) { b.unit = e; b.dwell = 0; } b.dwell += dt; b.acc = (b.acc || 0) + dt; if (b.acc < .1) return q; const D = d.dmg * b.acc * v * power * clamp(.55 + b.dwell * .7, .55, 1.5); b.acc = 0; war.heat(u.pos, .8, u, e); u.firedAt = war.time;
  if (q.sh) shieldHit(war, q.sh, q.x, q.y, q.z, D * .9, u, (b.dwell * 10 | 0) % 3); else if (q.uh) { const up = d.sky && e.def.kind === 'air', pen = Math.max(d.pen * clamp(.7 + b.dwell * .55, .7, 1.55), up ? Math.max(...e.def.arm) * 1.6 : 0) * (.55 + .45 * v); /* made to cut aircraft open: no skin holds it off for long */ A.damage(e, { dmg: D * (e.def.kind === 'man' ? 2.4 : up ? d.sky : 1), pen, by: u, w: d, dir: V(dx, dy, dz), face: q.uh.face, at: V(q.x, q.y, q.z), up: q.uh.up, low: false, side: q.uh.side, splash: true, burn: 1 }); }
  else if (q.wh && q.wh.kind !== 'water') { war.fx.scorch?.(t, n, .22 + .1 * war.rnd()); if (war.rnd() < .25) { if (q.wh.kind === 'building') war.world.bulletHit?.(q.wh, 30); else A.splash(t, 1.6, 26, 3, u, null, d); } } A.suppress(m, t, u, .6); return q;
}
/** what carries a shield tells the others where they can hide: behind (x, z), seen from where yaw points. It has to be told again all the time, or it is forgotten */
export function screen(war, w, team, x, z, yaw) { const C = war.world.cover?.walls; if (!C) return; w.team = team; w.x = x; w.z = z; w.s = Math.sin(yaw); w.c = Math.cos(yaw); w.t = war.time; w.on = true; if (!C.includes(w)) C.push(w); }
export function oldScreens(war) { const C = war.world.cover?.walls; if (C) for (let i = C.length - 1; i >= 0; i--) if (!(war.time - C[i].t < .6 && war.time >= C[i].t)) { C[i].on = false; C.splice(i, 1); } }
