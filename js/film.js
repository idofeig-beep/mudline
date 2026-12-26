// film.js: "Last moments". While the headquarters is in trouble the battle is written down (sync.js, the same way it is sent to friends);
// when it has fallen, that record is played once more in slow motion, filmed by a camera nobody can steer.
import { record, replay } from './sync.js';
const H = Math.hypot, sm = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }, LEAD = 8, TAIL = 6.6;

export function createFilm({ R, world, war, fx, cam, audio, time, B, $ }) {
  let rec = null, segs = [], hush = [], G = null, fell = 0, foe = null, rep = null, on = false, idx = 0, L = [], shot = null, real = 0, done = null, ending = 0, was = false, t1 = 0; const eye = { x: 0, y: 0, z: 0 }, dark = $('dark'), box = $('reel');
  const night = k => { dark.style.opacity = k; };

  // ---------------------------------------------------------------- writing it down
  function arm(g) {
    disarm(); segs = []; fell = 0; foe = null; G = g; if (!g || g.kind !== 'last' || !g.house) return; const h = g.house; Object.assign(eye, { x: h.x, y: h.y + 4, z: h.z });
    rec = record({ war, world, extra: () => ({}), mine: () => null, send: b => { if (typeof b === 'string') return; if (b[1] === 1) { const w = rec.world(); segs.push({ t: war.time, P: [], w: { log: w.log.slice(), holes: w.holes.slice(), broken: w.broken } }); if (segs.length > 3) segs.shift(); } segs.at(-1)?.P.push(b); } });
    war.record = rec; rec.clear(); for (const [x, k] of [[world, 'update'], [fx, 'update']]) { const f = x[k], r = rec; x[k] = (...a) => r.quiet(() => f.apply(x, a)); hush.push(() => { x[k] = f; }); }
  }
  function disarm() { if (!rec) return; rec.stop(); if (war.record === rec) war.record = null; for (const f of hush) f(); hush = []; rec = null; }
  war.on('over', e => { if (!rec || on || e.winner === G?.home) return; fell = war.time; const h = G.house, k = G.hq?.lastHitBy, near = war.units.filter(u => u.alive && !u.down && u.team !== G.home && H(u.pos.x - h.x, u.pos.z - h.z) < 240); foe = (k?.alive && near.includes(k) ? k : null) || near.sort((a, b) => a.def.value * -6 + H(a.pos.x - h.x, a.pos.z - h.z) * .2 - (b.def.value * -6 + H(b.pos.x - h.x, b.pos.z - h.z) * .2))[0] || null; if (foe) { let x = 0, z = 0; for (const u of near) { x += u.pos.x / near.length; z += u.pos.z / near.length; } foe = { id: foe.id, a: Math.atan2(x - h.x, z - h.z) }; } });
  /** every frame of the battle: writes only when it may soon be over, and starts a new chapter every few seconds */
  function watch() {
    if (!rec) return; const q = G.hq; if (fell) { if (war.time > fell + TAIL + .4) disarm(); return; } const hot = q && q.hp < q.maxHp * .82; if (hot && !rec.eyes.length) { rec.eyes.push(eye); rec.fresh(); segs = []; } else if (!hot && rec.eyes.length) { rec.eyes.length = 0; segs = []; } if (hot && segs.length && war.time - segs.at(-1).t > 7) rec.fresh();
  }

  // ---------------------------------------------------------------- showing it
  const clearView = (p, y1, r) => { const h = G.house; let s = 0; for (const [dx, y, dz] of [[0, y1, 0], [r, y1 * .6, 0], [-r, y1 * .6, 0], [0, y1 * .6, r], [0, y1 * .6, -r]]) { const L = H(h.x + dx - p.x, h.z + dz - p.z) || 1, k = Math.max(0, (L - 9) / L); s += world.los(p.x, p.y, p.z, p.x + (h.x + dx - p.x) * k, p.y + (h.y + y - p.y) * k, p.z + (h.z + dz - p.z) * k) > .4 ? 1 : 0; } return s; };
  /** a place to film from, near the wished direction, with the house in plain sight */
  function spot(a, d, y, low) { const h = G.house; let b = null, bs = -1e9; for (let i = 0; i < 22; i++) for (const f of [1, .8, 1.25]) { const A = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .28, x = h.x + Math.sin(A) * d * f, z = h.z + Math.cos(A) * d * f, g = Math.max(world.ground(x, z), world.water?.(x, z) ?? -9, 0), p = { x, y: (low ? g : Math.max(g, h.y)) + y, z, a: A, d: d * f }, q = { x, z }; let s = clearView(p, 6, 5) * 1.2 - i * .16 - (f !== 1 ? .3 : 0); if (world.push(q, 1, p.y - .8, 1.4, false)) s -= 4; if (s > bs) { bs = s; b = p; } } return b; }
  async function play(after) {
    if (on || !segs.length || !fell) return false; on = true; done = after; ending = 0; night(1); was = B.contains('clean'); B.add('film', 'clean'); disarm(); await new Promise(r => setTimeout(r, 380));
    let i = segs.findLastIndex(s => s.t <= fell - LEAD); if (i < 0) i = 0; L = segs.slice(i).flatMap(s => s.P); idx = 0; const w = segs[i].w; war.remote = null; war.clear(); fx.reset?.(); await world.reset(); if (!on) return false;
    const h = G.house, soft = Object.create(fx); soft.explosion = (k, p, s, ...r) => { if (Math.abs(war.time - fell) < .3 && H(p.x - h.x, p.z - h.z) < 4) { if (k === 'bomb') return; if (k === 'ammo') s = Math.min(s, .9); } return fx.explosion(k, p, s, ...r); }; /* the last blast would hide how it comes down */ war.fx = soft;
    rep = replay({ war, world, onExtra() { }, mine: () => null, still: true }); war.fx = fx; rep.clear(); war.remote = rep; rep.world(w); war.time = segs[i].t; time.scale = time.target = 1;
    const a = foe ? foe.a : Math.random() * 6.28; shot = { a: spot(a + .75, 36, 10), c: spot(a - .55, 27, 1.7, true), d: spot(a - 1.5, 27, 5), k: '' }; real = 0; feed(2);
    for (let n = 0; n < 900 && war.time < fell - LEAD + .1 && (rep.waiting || idx < L.length); n++) { feed(2); rep.step(1 / 30); if (n % 40 === 39) await new Promise(r => setTimeout(r, 0)); } // what lies before is hurried through in the dark
    if (!on) return false; cam.rig = { pre, post() { } }; R.cut = true; t1 = 0; audio.duck?.(1); return true;
  }
  const feed = n => { while (rep.waiting < n && idx < L.length) rep.read(L[idx++]); };
  const put = (x, y, z, tx, ty, tz, f, dt, hand = .8) => cam.pose(x, y, z, Math.atan2(tx - x, tz - z), Math.atan2(ty - y, H(tx - x, tz - z)), f, dt, hand);
  function pre(dt) {
    const h = G.house, t = war.time - fell, S = shot, k = t < -3.9 ? 'a' : t < -1.1 ? 'b' : t < 3.6 ? 'c' : 'd'; if (k !== S.k) { S.k = k; S.t = 0; R.cut = true; if (k === 'b') { const u = foe && rep.units.get(foe.id); S.u = u?.alive ? u : null; } } S.t += dt; const e = S.t;
    if (k === 'b' && S.u) { const u = S.u, p = war.at ? war.at(u, S.p ||= { x: 0, y: 0, z: 0 }) : u.pos, r = u.def.kind === 'man' ? 1.1 : (u.def.size?.[1] || 3), a = Math.atan2(h.x - p.x, h.z - p.z), s = a + .32 - e * .018, d = r * 2.1 + 3.4, y = u.def.kind === 'man' ? 1.9 : (u.def.h || 2.5) * .9 + 1.6, x = p.x - Math.sin(s) * d, z = p.z - Math.cos(s) * d; put(x, Math.max(p.y + y, world.ground(x, z, p.y + 3) + .8), z, h.x, h.y + 4, h.z, 40, dt, 1.2); }
    else if (k === 'a' || k === 'b') { const q = S.a, A = q.a + e * .022 + (k === 'b' ? .5 : 0), d = q.d - e * .7, x = h.x + Math.sin(A) * d, z = h.z + Math.cos(A) * d; put(x, Math.max(q.y, world.ground(x, z) + 2), z, h.x, h.y + 3.5, h.z, k === 'b' ? 30 : 42, dt, .7); }
    else if (k === 'c') { const q = S.c, d = q.d - Math.min(4, e * .25), x = h.x + Math.sin(q.a) * d, z = h.z + Math.cos(q.a) * d; put(x, Math.max(q.y, world.ground(x, z, q.y + 1) + 1), z, h.x, h.y + 5.6 - Math.max(0, Math.min(3.2, (t - .6) * 1.3)), h.z, 44, dt, 1); }
    else { const q = S.d, f = sm(e / 9), d = q.d + f * 16, A = q.a - e * .02, x = h.x + Math.sin(A) * d, z = h.z + Math.cos(A) * d; put(x, Math.max(q.y + f * 13, world.ground(x, z) + 2), z, h.x, h.y + 2, h.z, 44, dt, .5); }
  }
  /** every frame while the film runs; true = nothing else has to be done */
  function update(dt) {
    if (!on) { watch(); return false; } if (!cam.rig || !rep) return true; real += dt; feed(2); const t = war.time - fell; time.target = ending ? time.target : t < -3.9 ? .55 : t < -.5 ? .4 : t < .6 ? .2 : t < 3.6 ? .3 : .45; night(ending ? Math.min(1, (ending += dt) / .7) : Math.max(0, 1 - real / .6));
    if (!ending && (t > TAIL - .3 || idx >= L.length && !rep.waiting)) ending = .001; if (ending > .75) stop(); return true;
  }
  /** back to the result; the last picture stays */
  function stop() { if (!on) return; on = false; time.scale = time.target = 0; if (cam.rig) cam.rig = null; B.remove('film'); B.toggle('clean', was); setTimeout(() => night(0), 60); const f = done; done = null; f?.(); }
  /** the battle is left: nothing of the record may stay */
  function end() { if (on) { done = null; stop(); } disarm(); if (rep) { rep.stop(); if (war.remote === rep) war.remote = null; rep = null; } segs = []; fell = 0; G = null; }
  const skip = () => { if (on && real > .5 && !ending) ending = .001; }; box.addEventListener('pointerdown', skip);
  return { arm, end, update, play, skip, get on() { return on; }, get ready() { return !!fell && segs.length > 0; }, get size() { return segs.reduce((a, s) => a + s.P.reduce((b, p) => b + p.length, 0), 0); } };
}
