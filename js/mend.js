// mend.js: patching up, by hand. A medic kneels at the man, an engineer at the plates; nobody gets better just because one of them is near.
// How dangerous the place is decides whether they go: calm = always, under fire = now and then. Damaged machines wait for them out of sight, close by.
import { clamp } from './rigmath.js';
const H = Math.hypot, ground = c => c.u.def.kind !== 'air' && !c.u.submerged && !c.u.down;

/** 0 = calm, 1 = shots are falling here, more = right in front of the enemy */
export function risk(man, b) {
  const war = man.war, now = war.time, p = b.pos, L = man.mind().near(p.x, p.z, 150, 10, ground); let r = 0; for (const c of L) r += (1 - c.d / 160) * (now - (c.u.firedAt ?? -99) < 4 ? .9 : .4) * (b.def.kind === 'man' || c.u.def.kind !== 'man' ? 1 : .5);
  if (now - b.lastHit < 4) r += .5; if (now - (b.lastNear || -99) < 3) r += .3; if (now - man.lastNear < 2.5) r += .4; return r;
}
/** does he dare? Asked anew every few seconds, so that somebody under fire is not left alone for good */
export function dares(man, b) { const now = man.war.time, D = man.dare_; if (D && D.b === b && now < D.t) return D.go; const r = risk(man, b), k = r < .45 ? 1 : r < 1 ? .55 : r < 1.8 ? .3 : .12, go = man.war.rnd() < k; man.dare_ = { b, go, t: now + (go ? 9 : 4 + man.war.rnd() * 3), r }; return go; }

/** the place at the plates of a machine nearest to him: { off: how far he is from it, x, z, face } */
export function plates(man, m, i = 0, n = 1) {
  const p = man.pos, sz = m.def.size, c = Math.cos(m.yaw), s = Math.sin(m.yaw), dx = p.x - m.pos.x, dz = p.z - m.pos.z, u = dx * c - dz * s, v = dx * s + dz * c, off = H(Math.max(0, Math.abs(u) - sz[0]), Math.max(0, Math.abs(v) - sz[1])), V = clamp(v, -sz[1] * .7, sz[1] * .7) + (n > 1 ? (i - (n - 1) / 2) * .9 : 0), U = (u < 0 ? -1 : 1) * (sz[0] + .75), q = clamp(v, -sz[1], sz[1]);
  return { off, x: m.pos.x + U * c + V * s, z: m.pos.z - U * s + V * c, face: Math.atan2(m.pos.x + q * s - p.x, m.pos.z + q * c - p.z) };
}
/** can anybody patch this machine up, and is he near enough to be worth waiting for? */
export function helper(m, R = 150) { const war = m.war, now = war.time, h = m.help_ || (m.help_ = { t: 0, u: null }); if (now > h.t || h.u && (!h.u.alive || h.u.down)) { h.t = now + 2.5; h.u = null; let bd = R; for (const u of war.units) if (u.team === m.team && u.alive && !u.down && !u.inside && !u.pilot && (u.def.id === 'engineer' || u.def.mends && u.def.grp === m.def.grp)) { const d = m.dist(u) + ((u.mend || u.job?.u) && (u.mend || u.job.u) !== m ? 50 : 0); if (d < bd) { bd = d; h.u = u; } } } return h.u; }

/** out of sight, but close: behind a house or a wreck, else behind the soldiers. Never far, or nobody would ever reach it */
function shelter(m, c) {
  const W = m.war.world, p = m.pos, k = m.navKind(), h = m.def.h * .7, hid = (x, z) => W.los(c.x, (c.y ?? W.ground(c.x, c.z)) + 1.8, c.z, x, W.ground(x, z) + h, z) < .2, ok = (x, z) => W.nav.ok(k, x, z) && W.nav.region(k, x, z) === W.nav.region(k, p.x, p.z); if (hid(p.x, p.z)) return { x: p.x, z: p.z };
  let b = null, bd = 38; for (const q of W.cover.find(p.x, p.z, 38, c.x, c.z, { kind: 'vehicle', max: 8 })) { const d = H(q.x - p.x, q.z - p.z); if (d < bd && ok(q.x, q.z) && hid(q.x, q.z)) { bd = d; b = q; } }
  const a0 = Math.atan2(p.x - c.x, p.z - c.z); if (!b) for (let i = 0; i < 14; i++) { const a = a0 + (i % 2 ? 1 : -1) * (i >> 1) * .42, d = i < 7 ? 16 : 28, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d; if (d < bd && ok(x, z) && hid(x, z)) { b = { x, z }; break; } } if (b) return { x: b.x, z: b.z };
  let x = 0, z = 0, n = 0; for (const u of m.war.units) if (u.team === m.team && u.alive && !u.down && u.def.kind === 'man' && m.dist(u) < 48) { x += u.pos.x; z += u.pos.z; n++; } if (n > 2) { x = x / n + Math.sin(a0) * 14; z = z / n + Math.cos(a0) * 14; if (H(x - p.x, z - p.z) < 38 && ok(x, z)) return { x, z }; } // behind the soldiers
  x = p.x + Math.sin(a0) * 20; z = p.z + Math.cos(a0) * 20; return ok(x, z) ? { x, z } : { x: p.x, z: p.z };
}
/** a damaged machine and a man who could help: it waits for him in the nearest safe place. True while it does nothing else */
export function nurse(m, c) {
  const now = m.war.time, q = m.hp / m.maxHp; if (m.pilot || m.cg0) return false;
  if (m.wantFix && now - m.wantFix < 1.4 && q < .985 && now - m.lastHit > 1.5) { m.halt(); m.faceTo = null; m.status = 'Being repaired'; return true; }
  let R = m.rest_; if (q > (R ? .8 : .58) || m.lostTrack || now < (m.noRest || 0)) { m.rest_ = null; return false; } if (!helper(m)) { m.rest_ = null; return false; }
  if (!R) { if (now - m.lastHit > 25 && c && c.d < 150 && m.sees.has(c.u)) return false; const s = c ? shelter(m, c) : { x: m.pos.x, z: m.pos.z }; R = m.rest_ = { ...s, t: now, go: 0 }; m.halt(); if (c) m.maybeSmoke?.(c); }
  const d = H(R.x - m.pos.x, R.z - m.pos.z); if (now - R.t > 45 || now - R.t > 5 && now - m.lastHit < 1.2 && d < 7) { m.rest_ = null; m.noRest = now + 25; return false; } // nobody came, or they hit it here as well: back to work
  if (d > 6 && now - R.t < 14 && m.go(R.x, R.z, m.def.spd * .8, { tol: 4 })) { m.status = 'Getting out of sight'; return true; } m.halt(); m.faceTo = c && m.track ? Math.atan2(c.x - m.pos.x, c.z - m.pos.z) : null; m.status = 'Waiting for repairs'; return true;
}
