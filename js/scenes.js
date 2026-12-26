// scenes.js: what goes on behind the main menu. Small battles all over the island in slow motion, one after another,
// each filmed by a slowly moving camera and hardly audible. Nothing of it is saved, and it is gone when a game begins.
const H = Math.hypot, rnd = Math.random, pick = L => L[rnd() * L.length | 0], many = (id, n) => Array(n).fill(id);
const SCENES = [ // who against whom, how far apart, from how high it is filmed
  [[...many('rifleman', 7), 'gunner', 'gunner', 'medic', 'cv90'], [...many('rifleman', 7), 'gunner', 'antitank', 't90'], 34, 3],
  [['abrams', 'abrams', ...many('rifleman', 5)], ['t90', 't90', 'btr', ...many('rifleman', 4)], 46, 4],
  [['strider', 'lancer', 'lancer', 'hound', 'hound'], ['t90', 'btr', ...many('rifleman', 6), 'antitank', 'antitank'], 44, 5],
  [[...many('rifleman', 8), 'gunner', 'gunner', 'abrams'], ['reaver', ...many('husk', 7)], 38, 4],
  [['crusher', 'outrider', ...many('purger', 5)], ['abrams', 'cv90', ...many('rifleman', 6)], 38, 4],
  [[...many('rifleman', 8), 'gunner', 'antiair', 'matv'], ['saucer', ...many('husk', 5)], 34, 5, { saucer: 24 }],
  [['juggernaut', 'aegis', 'lancer', 'lancer'], ['hulk', 'corroder', ...many('purger', 5)], 38, 4],
  [['apache', ...many('rifleman', 6), 'gunner'], ['t90', 'btr', ...many('rifleman', 6)], 44, 5, { apache: 24 }],
  [['hailstorm', 'crusher', 'warden', 'warden'], ['tripod', ...many('husk', 6)], 52, 6],
  [['glider', 'lancer', 'lancer', ...many('rifleman', 4)], ['beetle', ...many('husk', 6)], 40, 5],
  [['merkava', ...many('rifleman', 6), 'antitank'], ['juggernaut', 'phantom', 'lancer', 'lancer'], 42, 5],
  [['sentinel', 'aegis', ...many('rifleman', 5)], ['hind', 'btr', ...many('rifleman', 6)], 42, 5, { hind: 24 }],
  [[...many('purger', 6), 'warden', 'outrider'], ['brute', 'brute', ...many('husk', 5)], 32, 4],
];
const SHOW = 11, SLOW = .32;

export function createScenes({ R, world, war, fx, cam, audio, time, $, clock }) {
  let on = false, dark = 1, st = 'off', t = 0, cur = null, next = null, last = [], prev = null, h0 = 4, fails = 0; const el = $('dark'), N = () => world.nav, sides = [['blue', 'red'], ['red', 'blue'], ['green', 'red'], ['blue', 'yellow'], ['green', 'yellow']];
  const night = k => { dark = k; el.style.opacity = k; };
  function deal() { let i; do i = rnd() * SCENES.length | 0; while (last.includes(i)); last.push(i); if (last.length > Math.min(7, SCENES.length - 2)) last.shift(); const S = SCENES[i], ids = [...new Set([...S[0], ...S[1]])].filter(q => war.spec[q]); const n = { S, ready: false }; war.preload(ids).then(() => { n.ready = true; }, () => { n.ready = true; }); return n; }
  /** open ground where both sides see each other, on this map, near a place worth looking at */
  function ground(d) {
    const F = world.outposts, lim = world.map?.half ? world.map.half * .8 : 640; let b = null, bs = -1e9;
    for (let i = 0; i < 46; i++) { const o = F.length && i % 4 ? pick(F) : { x: (rnd() - .5) * 2 * lim, z: (rnd() - .5) * 2 * lim }, a = rnd() * 6.283, r = 20 + rnd() * 90, c = N().nearest('track', o.x + Math.sin(a) * r, o.z + Math.cos(a) * r, 30); if (!c) continue; const reg = N().region('track', c.x, c.z), w = rnd() * 6.283, A = N().nearest('track', c.x - Math.sin(w) * d / 2, c.z - Math.cos(w) * d / 2, 8, reg), B = N().nearest('track', c.x + Math.sin(w) * d / 2, c.z + Math.cos(w) * d / 2, 8, reg); if (!A || !B) continue;
      const ha = world.height(A.x, A.z), hb = world.height(B.x, B.z), hc = world.height(c.x, c.z); if (Math.min(ha, hb, hc) < .25) continue; const s = world.los(A.x, ha + 1.8, A.z, B.x, hb + 1.8, B.z) * 2 - Math.abs(ha - hb) * .12 - Math.max(0, hc - Math.max(ha, hb)) * .4 - (prev ? Math.max(0, 1 - H(c.x - prev.x, c.z - prev.z) / 160) * 2 : 0) - world.trees.reduce((n, q) => n + (q.alive && H(q.x - c.x, q.z - c.z) < 30 ? 1 : 0), 0) * .16 + rnd() * .5; if (s > bs) { bs = s; b = { A, B, c, w }; } }
    return bs > .8 ? b : null;
  }
  function line(ids, P, yaw, team, air) { // soldiers in loose ranks in front, machines behind and beside them
    const s = Math.sin(yaw), c = Math.cos(yaw), out = []; let m = 0, v = 0; const men = ids.filter(i => war.spec[i]?.kind === 'man').length, W = Math.max(4, Math.ceil(men / 2)); for (const id of ids) { const d = war.spec[id]; if (!d) continue; let x, z; if (d.kind === 'man') { const col = m % W, row = m / W | 0; x = (col - (W - 1) / 2) * 2.6 + (rnd() - .5) * 1.4; z = 3 - row * 3.2 + (rnd() - .5) * 1.8; m++; } else { const w = (d.size?.[0] || 2) + 3.4; x = (v % 2 ? 1 : -1) * (v ? w * Math.ceil(v / 2) + 2 : 3); z = -7 - (d.size?.[1] || 3) * .6 - (v > 2 ? 9 : 0); v++; }
      const X = P.x + x * c + z * s, Z = P.z - x * s + z * c, q = d.kind === 'air' ? { x: X, z: Z } : N().nearest(d.kind === 'man' ? 'foot' : d.domain || 'track', X, Z, 9); if (!q) continue; const u = war.spawn(id, team, q.x, q.z, yaw); if (!u) continue; if (d.kind === 'air') u.enter?.(world.height(q.x, q.z) + (air?.[id] || 26)); out.push(u); } return out;
  }
  /** where they meet: over the shoulder of one side towards the other, close enough to see faces, nothing in the way. The fight stands right of the menu */
  function camera(h) {
    const U = war.units.filter(u => u.alive && !u.down && !u.inside), tm = [...new Set(U.map(u => u.team))]; if (tm.length < 2) return null; const land = L => { const Q = L.filter(u => u.def.kind !== 'air'); return Q.length ? Q : L; }, X = land(U.filter(u => u.team === tm[0])), Y = land(U.filter(u => u.team === tm[1])), big = [...war.units, ...war.dead].filter(u => u.def.kind !== 'man'); let P = null, pd = 1e9; for (const a of X) for (const b of Y) { const q = H(a.pos.x - b.pos.x, a.pos.z - b.pos.z) + rnd() * 9; if (q < pd) { pd = q; P = [a, b]; } }
    const mid = (L, o) => { let G = L.filter(u => u.def.kind !== 'air' && H(u.pos.x - o.pos.x, u.pos.z - o.pos.z) < 15); if (!G.length) G = [o]; const n = G.length; let x = 0, z = 0; for (const u of G) { x += u.pos.x / n; z += u.pos.z / n; } return { x, z, G, r: Math.max(2, ...G.map(u => H(u.pos.x - x, u.pos.z - z) * .55 + (u.def.size?.[1] || .5) * .8)), top: Math.max(...G.map(u => u.def.kind === 'air' ? 3 : u.def.h || 1.8)) }; }, A = mid(X, P[0]), B = mid(Y, P[1]);
    let b = null, bs = -1e9; for (let i = 0; i < 110; i++) { const [n, o] = i % 2 ? [A, B] : [B, A], sd = i % 4 < 2 ? 1 : -1, w = Math.atan2(n.x - o.x, n.z - o.z), a = w + sd * (.3 + rnd() * .9), D = n.r * 1.25 + 4.5 + rnd() * 5, x = n.x + Math.sin(a) * D, z = n.z + Math.cos(a) * D, gy = Math.max(world.ground(x, z), world.water?.(x, z) ?? -9, 0), y = gy + (h * .5 + n.top * .35) * (.7 + rnd() * .6) + .5; if (world.push({ x, z }, 1.2, y - .8, 1.4, false)) continue;
      const k = .32, tx = n.x + (o.x - n.x) * k, tz = n.z + (o.z - n.z) * k, v = Math.atan2(tx - x, tz - z); let s = -Math.abs(gy - world.height(n.x, n.z)) * .1 - Math.max(0, D - 14) * .06; const see = L => L.reduce((q, u) => q + Math.min(1, world.los(x, y, z, u.pos.x, u.pos.y + 1.2, u.pos.z)), 0) / L.length; s += see(n.G.slice(0, 6)) * 2.2 + see(o.G.slice(0, 6)) * 2; for (const d of [-.35, -.12, .3, .55]) if (world.los(x, y, z, x + Math.sin(v + d) * 11, y + .2, z + Math.cos(v + d) * 11) < .5) s -= .9; for (const u of big) { const dx = u.pos.x - x, dz = u.pos.z - z, q = H(dx, dz, u.def.kind === 'air' ? u.pos.y - y : 0), r = (u.def.size?.[1] || 3) + (u.def.tall ? 3 : 0); if (q < r + 4.5) s -= 4; else if (q < r + 9 && Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - v), Math.cos(Math.atan2(dx, dz) - v))) < .3) s -= .8; } /* not inside a machine, and none right in front of the lens */ for (const q of [-1.7, 1.7]) if (world.push({ x: x + Math.cos(v) * q, z: z - Math.sin(v) * q }, .7, y - .8, 1.2, false)) s -= 1; if (s > bs) { bs = s; b = { x, y, z, near: { x: n.x, z: n.z }, o: { x: o.x, z: o.z }, k, sd: rnd() < .5 ? 1 : -1 }; } }
    return b && bs > 1.6 ? b : null;
  }
  function stage() {
    war.clear(); fx.reset?.(); const S = next.S, g = ground(S[2]); if (!g) return false; const [a, b] = pick(sides); line(S[0], g.A, g.w, a, S[4]); line(S[1], g.B, g.w + Math.PI, b, S[4]); if (war.units.length < 6) return false; prev = g.c; h0 = S[3]; next = null; return true;
  }
  const pre = dt => { const c = cur; if (!c) return; c.t += dt; const e = c.t, tx = c.near.x + (c.o.x - c.near.x) * c.k, tz = c.near.z + (c.o.z - c.near.z) * c.k, ty = world.height(tx, tz) + 1.5, a = Math.atan2(tx - c.x, tz - c.z), s = c.sd * (e * .26 - 1.4), x = c.x + Math.cos(a) * s + Math.sin(a) * e * .12, z = c.z - Math.sin(a) * s + Math.cos(a) * e * .12, y = Math.max(c.y, world.ground(x, z, c.y + 1) + .7), L = H(tx - x, tz - z), wide = R.camera.aspect > 1.2; cam.pose(x, y, z, Math.atan2(tx - x, tz - z) + (wide ? .2 : 0), Math.atan2(ty - y, L), 44, dt, .7); };
  function start() { if (on) return; on = true; st = 'dark'; t = 0; fails = 0; night(1); audio.duck?.(0); next = deal(); }
  function stop() { if (!on) return; on = false; st = 'off'; cur = next = null; if (cam.rig?.scene) cam.rig = null; war.clear(); night(0); audio.duck?.(1); clock?.(); }
  function update(dt, want) {
    if (want !== on) want ? start() : stop(); if (!on) return; t += dt; time.target = SLOW;
    if (st === 'dark') { time.target = 1; if (!next) next = deal(); if (t > .5 && next.ready) { if (stage()) { fails = 0; st = 'warm'; t = 0; cur = null; cam.rig = { scene: true, pre, post() { } }; R.cut = true; } else if (++fails > 6) { next = null; fails = 0; } } }
    else if (st === 'warm') { time.target = 1; for (let i = 0; i < 2; i++) war.update(1 / 30); if (t > .85) { cur = camera(h0); t = 0; if (!cur) { st = 'dark'; t = .5; } else { cur.t = 0; st = 'show'; R.cut = true; time.scale = SLOW; } next = deal(); } } // they are in the middle of it when the light comes on
    else if (st === 'show') { night(Math.max(0, 1 - t / .9, (t - SHOW) / .7)); audio.duck?.(.2 * (1 - dark)); if (t > SHOW + .75) { st = 'dark'; t = .4; night(1); audio.duck?.(0); } }
  }
  return { update, stop, get on() { return on; } };
}
