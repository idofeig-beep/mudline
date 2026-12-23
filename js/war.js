// war.js: the battle itself. Fixed 30 Hz simulation (works without any graphics, see tools/sim.mjs) + the public API
// used by the interface: place/remove units, pick, statistics, hot spots for the cinematic camera.
import { TEAMS, UNITS, UNIT } from './units-data.js';
import { DEF, WPN } from './defs.js';
import { Arsenal } from './weapons.js';
import { Mind, sense } from './mind.js';
import { Man } from './men.js';
import { Machine } from './machines.js';
import { Heli, Jet, Fpv } from './aircraft.js';
import { Ship, COAST } from './ships.js';
import { rng, clamp } from './rigmath.js';
import { createModes, Bastion } from './modes.js';

const SENSE_MS = 1.6, THINK_MS = 2.2; // milliseconds per step
const STEP = 1 / 30, CELL = 16, GN = 128, GO = -1024;
const SPEC = {}; for (const id in DEF) SPEC[id] = { radius: .5, name: 'Vehicle crew', cat: 'infantry', domain: 'foot', good: [], bad: [], blurb: '', ...(UNIT[id] || {}), ...DEF[id], id };
// loose grid for neighbour queries
class Grid {
  constructor() { this.head = new Int32Array(GN * GN).fill(-1); this.next = []; this.list = []; }
  build(units) { this.head.fill(-1); const L = this.list; L.length = units.length; for (let i = 0; i < units.length; i++) { L[i] = units[i]; const p = units[i].pos, a = clamp((p.x - GO) / CELL | 0, 0, GN - 1), b = clamp((p.z - GO) / CELL | 0, 0, GN - 1), c = b * GN + a; this.next[i] = this.head[c]; this.head[c] = i; } }
  each(x, z, r, fn) { const a0 = clamp((x - r - GO) / CELL | 0, 0, GN - 1), a1 = clamp((x + r - GO) / CELL | 0, 0, GN - 1), b0 = clamp((z - r - GO) / CELL | 0, 0, GN - 1), b1 = clamp((z + r - GO) / CELL | 0, 0, GN - 1); for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) for (let i = this.head[b * GN + a]; i >= 0; i = this.next[i]) { const u = this.list[i], dx = u.pos.x - x, dz = u.pos.z - z; if (dx * dx + dz * dz <= r * r) fn(u); } }
}
const quiet = { play() { }, loop() { return { move() { }, set() { }, stop() { } }; }, unlock() { } };
const nothing = new Proxy({}, { get: (t, k) => k === 'then' ? undefined : (k === 'trail' || k === 'fire' || k === 'smoke') ? () => ({ move() { }, stop() { }, set() { }, pos: { set() { }, x: 0, y: 0, z: 0 } }) : k === 'flare' ? () => ({ alive: false }) : () => { } });

export async function createWar({ R = null, world, fx = null, audio = null, cam = null, onProgress = () => { }, seed = 0 } = {}) {
  const listeners = {}, scores = {}; let acc = 0;
  const war = {
    R, world, cam, time: 0, ids: 0, stampId: 0, rnd: seed ? rng(seed) : Math.random, units: [], dead: [], fallers: [], big: [], defenders: [], minds: {}, spots: [], lastCas: -20, fx: fx || nothing, audio: audio || quiet, view: null, grid: new Grid(), WPN, mods: {}, game: null, rules: null, alpha: 0,
    on(t, f) { (listeners[t] || (listeners[t] = [])).push(f); return () => listeners[t].splice(listeners[t].indexOf(f), 1); }, emit(t, e) { for (const f of listeners[t] || []) f(e); },
    score(team) { return scores[team] || (scores[team] = { alive: 0, lost: 0, kills: 0, outposts: 0 }); },
  };
  // some calls may not exist yet on the other side: never let that stop a battle
  if (fx) war.fx = new Proxy(fx, { get: (t, k) => typeof t[k] === 'function' ? t[k].bind(t) : k in t ? t[k] : nothing[k] });
  war.arsenal = new Arsenal(war);

  // ------------------------------------------------------------------ creating units
  war.spawn = (id, team, x, z, yaw = 0, y) => {
    const def = SPEC[id]; if (!def) throw new Error('unknown unit ' + id); if (war.units.length > 420 && def.kind === 'man') return null; if (!war.minds[team]) war.minds[team] = new Mind(war, team); war.score(team); if (id === 'hq') { const u = new Bastion(war, def, team, x, world.ground(x, z), z, yaw); war.units.push(u); return u; }
    if (def.domain === 'foot' && !world.nav.ok('foot', x, z)) { const n = world.nav.nearest('foot', x, z, 10); if (n) { x = n.x; z = n.z; } } const C = def.kind === 'man' ? Man : def.kind === 'veh' ? Machine : def.kind === 'sea' ? Ship : def.heli ? Heli : def.jet ? Jet : Fpv; const gy = def.kind === 'sea' ? 0 : def.kind === 'air' ? Math.max(world.ground(x, z), world.depth(x, z) > .3 ? 14 : -1e9) : world.ground(x, z, y); const u = new C(war, def, team, x, gy, z, yaw); if (def.kind === 'veh') u.pos.y = u.prev.y = gy;
    war.units.push(u); if (def.size && def.size[1] > 11) war.big.push(u); if (def.aps || id === 'destroyer') war.defenders.push(u); if (war.view) war.view.attach(u); return u;
  };
  war.newMind = t => { war.minds[t] = new Mind(war, t); };
  /** height at which an aircraft enters. top = highest point the player can see there (jets come in low enough to be seen) */
  war.airY = (id, x, z, top) => { const d = SPEC[id], g = Math.max(world.height(x, z), 0), f = Math.max(g, war.canopy(x, z)); if (!d.jet) return d.heli ? Math.max(g + 11, f + 5) : Math.max(g + 5, f + 2.5); const lo = Math.max(g + 28, f + 12); return Math.max(lo, Math.min(g + d.alt * .75, top ?? 1e9)); };
  war.place = (id, team, x, z, yaw = 0, y) => { const c = war.canPlace(id, x, z); if (!c.ok) return null; const u = war.spawn(id, team, c.x, c.z, yaw); if (u && u.enter) u.enter(y ?? war.airY(id, c.x, c.z)); war.minds[team].next = Math.min(war.minds[team].next, war.time + .2); war.lastCas = Math.max(war.lastCas, war.time - 10); return u; };
  war.remove = u => { const i = war.units.indexOf(u); if (i >= 0) war.units.splice(i, 1); const j = war.dead.indexOf(u); if (j >= 0) war.dead.splice(j, 1); drop(u); u.alive = false; };
  const drop = u => { for (const L of [war.big, war.defenders, war.fallers]) { const i = L.indexOf(u); if (i >= 0) L.splice(i, 1); } u.wreckH?.remove?.(); u.wreckH = null; war.view?.detach(u); };
  war.clear = () => { war.capAt = war.time; for (const u of [...war.units, ...war.dead]) { drop(u); u.alive = false; } war.units.length = war.dead.length = war.fallers.length = war.big.length = war.defenders.length = 0; war.arsenal.clear(); for (const k in war.minds) delete war.minds[k]; for (const k in scores) delete scores[k]; war.spots.length = 0; for (const o of world.outposts || []) { o.owner = null; o.progress = 0; o.lostT = 0; o.setOwner?.(null, null); } war.grid.build(war.units); };
  war.canPlace = (id, x, z) => {
    const d = SPEC[id], W = world, no = reason => ({ ok: false, reason, x, y: W.ground(x, z), z }); if (!W.inside(x, z)) return no('Outside the battlefield'); const dep = W.depth(x, z), k = d.domain; let y = W.ground(x, z);
    if (k === 'heli' || k === 'drone' || k === 'jet') y = Math.max(y, 0); else if (k === 'ship' || k === 'sub' || k === 'boat') { const n = k === 'boat' ? 'boat' : 'ship', big = d.id === 'destroyer' ? 24 : 0; if (!W.nav.ok(n, x, z) || big && W.nav.room(x, z) < big) { let q = null; if (big) { for (let R = 8; R <= 90 && !q; R += 8) for (let i = 0; i < 20; i++) { const a = i * .314 + R, X = x + Math.cos(a) * R, Z = z + Math.sin(a) * R; if (W.inside(X, Z) && W.nav.ok('ship', X, Z) && W.nav.room(X, Z) >= big) { q = { x: X, z: Z }; break; } } } else q = W.nav.nearest(n, x, z, n === 'boat' ? 22 : 60); if (!q || dep < .1 && Math.hypot(q.x - x, q.z - z) > 26) return no(dep < .1 ? `${d.name || 'Boats'}: click on the water` : n === 'boat' ? 'Not enough water here' : 'Too shallow for a ship this size'); x = q.x; z = q.z; } y = 0; }
    else if (k === 'foot') { if (!W.nav.ok('foot', x, z)) { const n = W.nav.nearest('foot', x, z, 5); if (!n) return no(dep > 1 ? 'Too deep for soldiers' : 'Too steep here'); x = n.x; z = n.z; y = W.ground(x, z); } } else { const kind = k === 'track' ? 'track' : k === 'amphib' ? 'amphib' : 'wheel'; if (!W.nav.ok(kind, x, z)) { const n = W.nav.nearest(kind, x, z, 6); if (!n) return no(dep > .8 ? 'Too deep for this vehicle' : 'Trees or rocks are in the way'); x = n.x; z = n.z; y = W.ground(x, z); } }
    for (const u of war.units) { if (u.def.kind === 'air' && u.pos.y > y + 6 || d.jet) continue; if (Math.hypot(u.pos.x - x, u.pos.z - z) < (u.def.radius + d.radius) * .8) return no('Another unit is standing here'); } return { ok: true, reason: '', x, y, z };
  };
  war.pick = ray => { let b = null, bd = 1e9; const o = ray.ray.origin, d = ray.ray.direction; for (const u of war.units) { if (u.inside) continue; const h = war.arsenal.hitUnit(u, o.x, o.y, o.z, o.x + d.x * 1600, o.y + d.y * 1600, o.z + d.z * 1600, .25 + Math.hypot(u.pos.x - o.x, u.pos.z - o.z) * .006); if (h && h.t < bd) { bd = h.t; b = u; } } if (b) { const w = world.ray(o.x, o.y, o.z, d.x, d.y, d.z, bd * 1600); if (w && w.t < bd * 1600 - 2 && w.kind !== 'tree') return null; } return b; };
  war.stats = () => { const o = {}; for (const k in scores) o[k] = { ...scores[k], alive: 0, outposts: 0 }; for (const u of war.units) if (o[u.team] && !u.guest && u.def.id !== 'hq') o[u.team].alive++; for (const p of world.outposts || []) if (p.owner && o[p.owner]) o[p.owner].outposts++; return o; };

  // ------------------------------------------------------------------ attention for the cinematic camera
  war.heat = (pos, k, a, b) => { let s = null; for (const q of war.spots) if (Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < 38) { s = q; break; } if (!s) { s = { pos: { x: pos.x, y: pos.y, z: pos.z }, heat: 0, units: [], kind: 'fight' }; war.spots.push(s); } s.heat = Math.min(60, s.heat + k); const f = .12; s.pos.x += (pos.x - s.pos.x) * f; s.pos.y += (pos.y - s.pos.y) * f; s.pos.z += (pos.z - s.pos.z) * f; for (const u of [a, b]) if (u && u.def && u.alive && !s.units.includes(u)) { s.units.unshift(u); if (s.units.length > 8) s.units.pop(); } if (a?.def) s.kind = a.def.kind === 'air' || b?.def?.kind === 'air' ? 'air' : a.def.kind === 'sea' ? 'sea' : a.def.kind === 'veh' ? 'armor' : 'infantry'; };
  war.hot = () => { for (const s of war.spots) s.units = s.units.filter(u => u.alive && Math.hypot(u.pos.x - s.pos.x, u.pos.z - s.pos.z) < 240); const L = war.spots.filter(s => s.units.length).sort((a, b) => b.heat - a.heat); if (!L.length) { // calm: show units on the move
      const m = war.units.filter(u => !u.inside && (u.moving || true)).slice(0, 40); for (const u of m) if (L.length < 6 && !L.some(q => Math.hypot(q.pos.x - u.pos.x, q.pos.z - u.pos.z) < 40)) L.push({ pos: { ...u.pos }, heat: u.moving ? .5 : .2, units: [u], kind: 'march' }); } return L; };
  // gunfire is heard by everyone in range, at an imprecise place
  war.noise = (u, r) => { if (war.time < (u.noiseT || 0)) return; u.noiseT = war.time + 1.1; const done = {}; war.grid.each(u.pos.x, u.pos.z, r, f => { if (f.team === u.team || done[f.team] || f.def.kind === 'air') return; done[f.team] = 1; war.minds[f.team].rumor(u, 6 + Math.hypot(f.pos.x - u.pos.x, f.pos.z - u.pos.z) * .1); }); };
  war.hear = (u, by, q) => { if (!by || by.team === u.team || !war.minds[u.team]) return; u.heardBy = by; war.minds[u.team].rumor(by, 4 + Math.hypot(u.pos.x - by.pos.x, u.pos.z - by.pos.z) * .07 * (1 - q)); };
  war.warn = p => { const R = p.nade ? 8 : 24; war.grid.each(p.at.x, p.at.z, R, u => { if (u.def.kind !== 'man' || u.down || !u.alive || u.fall > 0 || u.inPost || war.rnd() > (p.nade ? .7 : .8)) return; u.danger = { x: p.at.x, z: p.at.z, t: war.time + (p.nade ? 2.1 : 3.2), nade: p.nade }; u.nextThink = Math.min(u.nextThink, war.time + .1 + war.rnd() * .35); if (p.nade && war.rnd() < .35) war.audio.play('shout_grenade', u.pos, { vol: .9 }); }); };
  // height of the tree tops on a coarse grid, so helicopters fly over the forest and not through it
  const CG = 160, CS = 12, tops = new Float32Array(CG * CG).fill(-99); let topsT = -99; const ci = v => clamp((v + 960) / CS | 0, 0, CG - 1);
  const buildTops = () => { tops.fill(-99); for (const t of world.trees || []) if (t.alive !== false) { const y = (t.y ?? world.height(t.x, t.z)) + (t.h || 8) * .97, r = Math.max(3, (t.h || 8) * .25), a0 = ci(t.x - r), a1 = ci(t.x + r), b0 = ci(t.z - r), b1 = ci(t.z + r); for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) if (y > tops[b * CG + a]) tops[b * CG + a] = y; } for (const b of world.buildings || []) if (b.alive) { const y = b.y + (b.floors || 1) * (b.fh || 3) + 4, c = ci(b.z) * CG + ci(b.x); tops[c] = Math.max(tops[c], y); } topsT = war.time; };
  war.canopy = (x, z) => { if (war.time - topsT > 30 || war.time < topsT) buildTops(); return tops[ci(z) * CG + ci(x)]; };
  world.onHazard = (pos, radius, power) => war.arsenal.splash(pos, radius, power * 30, power, null, null, { power });

  // ------------------------------------------------------------------ one fixed step
  let capT = 0;
  function step(dt) {
    war.time += dt; const U = war.units, now = war.time; if (now > (war.floorT || 0)) { war.floorT = now + 1; for (let i = war.dead.length - 1; i >= 0; i--) { const d = war.dead[i], k = d.def.kind; if (d.dying || k !== 'veh' && k !== 'man' || world.ground(d.pos.x, d.pos.z, d.pos.y + .8) > d.pos.y - 1.3) continue; if (k === 'veh') d.slide(); else d.slip(); } } for (const u of U) u.snapshot(); for (const u of war.fallers) if (!u.alive) u.snapshot(); war.grid.build(U);
    for (const k in war.minds) war.minds[k].update(dt); // looking around and thinking have a time budget per step; who does not get a turn now is first in line in the next step
    const n0 = U.length, off = n0 ? (war.turn = ((war.turn || 0) + 7) % n0) : 0, clock = performance.now(); let used = 0;
    for (let i = 0; i < n0; i++) { const u = U[(i + off) % n0]; if (now > u.nextSense && !u.inside && u.alive) { if ((i & 3) === 0) used = performance.now() - clock; if (used > SENSE_MS && now < u.nextSense + .4) continue; const p = .34 + war.rnd() * .2; u.nextSense = now + p; sense(war, u, p); } }
    let thought = 0; for (let i = 0; i < U.length; i++) { const u = i < n0 ? U[(i + off) % n0] : U[i]; if (u.alive && !u.inside) { const due = now > u.nextThink; if (due && thought > THINK_MS && now < u.nextThink + .5) { const keep = u.nextThink; u.nextThink = now + 1; u.tick(dt); if (u.nextThink === now + 1) u.nextThink = keep; } else if (due) { const t = performance.now(); u.tick(dt); thought += performance.now() - t; } else u.tick(dt); if (u.speed > 2 && u.def.kind !== 'man' && !u.submerged) war.noise(u, u.def.kind === 'air' ? (u.def.jet ? 700 : u.def.heli ? 380 : 60) : u.def.kind === 'sea' ? 260 : 130); if (!(u.pos.x > -1e5)) war.nan?.(u); } }
    for (let i = war.fallers.length - 1; i >= 0; i--) { const u = war.fallers[i]; if (u.dying) u.plunge(dt); if (!u.dying) war.fallers.splice(i, 1); } war.arsenal.step(dt);
    for (let i = U.length - 1; i >= 0; i--) if (!U[i].alive) { const u = U[i]; U.splice(i, 1); u.deadT = now; for (const L of [war.big, war.defenders]) { const j = L.indexOf(u); if (j >= 0) L.splice(j, 1); } war.dead.push(u); }
    if (now > capT) { capT = now + .25; capture(.25); tidy(); } for (let i = war.spots.length - 1; i >= 0; i--) { const s = war.spots[i]; s.heat -= dt * (1.1 + s.heat * .09); if (s.heat <= 0) war.spots.splice(i, 1); }
    war.rules?.(dt);
  }
  function capture(dt) { if (war.game?.noFlags || war.game?.over) return; const seaN = war.units.some(u => u.def.kind === 'sea'); for (const o of world.outposts || []) { const n = {}; war.grid.each(o.x, o.z, o.r, u => { if (u.alive && !u.down && !u.inside && (u.def.kind === 'man' || u.def.kind === 'veh') && Math.abs(u.pos.y - (o.y ?? u.pos.y)) < 14) n[u.team] = (n[u.team] || 0) + (u.def.kind === 'man' ? 1 : .7); }); if (seaN) for (const u of war.units) if (u.def.kind === 'sea' && u.alive && !u.submerged && Math.hypot(u.pos.x - o.x, u.pos.z - o.z) < COAST) n[u.team] = (n[u.team] || 0) + .8; const T = Object.keys(n); if (T.length !== 1) { if (T.length > 1) o.contest = war.time; else if (o.owner == null && o.progress > 0) { o.progress = Math.max(0, o.progress - dt / 20); o.setProgress?.(o.progress, o.capBy, teamColor(o.capBy)); } continue; } const t = T[0], rate = dt / 11 * Math.min(2.2, .55 + n[t] * .28) / (o.owner && o.owner !== t && war.mods[o.owner]?.dig || 1); if (o.owner === t) { if (o.progress < 1) { o.progress = Math.min(1, o.progress + rate); o.setProgress?.(o.progress, t, teamColor(t)); } heal(o, t, dt); continue; }
      if (o.owner != null) { o.progress = Math.max(0, o.progress - rate); o.setProgress?.(o.progress, o.owner, teamColor(o.owner)); if (o.progress <= 0) { o.lostT = war.time; o.owner = null; o.setOwner?.(null, null); o.progress = 0; } } else { if (o.capBy !== t) { o.capBy = t; o.progress = 0; } o.progress = Math.min(1, o.progress + rate); o.setProgress?.(o.progress, t, teamColor(t)); if (o.progress >= 1) { o.owner = t; war.capAt = war.time; o.setOwner?.(t, teamColor(t)); o.progress = 1; war.emit('capture', { outpost: o, team: t }); war.audio.play('radio', { x: o.x, y: (o.y || 0) + 2, z: o.z }, { vol: .8 }); } } } }
  const heal = (o, t, dt) => war.grid.each(o.x, o.z, o.r + 8, u => { if (u.team !== t || !u.alive || war.time - u.lastHit < 6) return; if (u.def.kind === 'man') { if (!u.down) { u.hp = Math.min(100, u.hp + 1.6 * dt); if (u.limp && u.hp > 95) u.limp = Math.max(0, u.limp - dt * .1); } } else u.hp = Math.min(u.maxHp, u.hp + u.maxHp * .004 * dt); });
  const teamColor = t => (TEAMS.find(q => q.id === t) || {}).color || '#888';
  // bodies and wrecks stay for a while, then disappear when nobody is looking
  function tidy() { const now = war.time, D = war.dead; let men = 0, veh = 0; for (const u of D) u.def.kind === 'man' ? men++ : veh++; for (let i = 0; i < D.length; i++) { const u = D[i], man = u.def.kind === 'man', age = now - u.deadT; if (u.dying) continue; const max = man ? (men > 50 ? 25 : 90) : (veh > 24 ? 60 : 300); if (u.gone || u.spent_ || !war.view || age > max && !war.view.visible(u) || age > max * 3) { if (!war.view && !man && age < 200) continue; D.splice(i, 1); drop(u); man ? men-- : veh--; i--; } } }

  // ------------------------------------------------------------------ frame
  war.update = dt => { acc += Math.min(dt, .25); let n = 0; while (acc >= STEP && n < 2) { step(STEP); acc -= STEP; n++; } if (acc >= STEP) acc = STEP * .99; war.alpha = acc / STEP; war.view?.update(dt, war.alpha); };
  /** where a unit is drawn right now: between its last two steps */
  war.at = (u, o = {}) => { const p = u.prev, q = u.pos, k = u.alive || u.dying ? war.alpha : 1; o.x = p.x + (q.x - p.x) * k; o.y = p.y + (q.y - p.y) * k; o.z = p.z + (q.z - p.z) * k; return o; };
  war.step = step; war.spec = SPEC; war.modes = createModes(war);

  // the first fight must not pay for cold code: fill the walkability maps and let one silent squad march for a moment
  if (R) { const keep = [war.fx, war.audio], N = world.nav; war.fx = nothing; war.audio = quiet; for (const k of N.kinds || ['foot', 'track', 'wheel', 'amphib', 'boat', 'ship']) { try { N.region(k, 0, 0); } catch { } await new Promise(r => setTimeout(r, 0)); } onProgress(.03, 'Equipping the soldiers'); const L = Object.values(world.outposts || []).slice(0, 3); try { for (const o of L) for (const id of ['rifleman', 'gunner', 'medic', 'antitank', 'abrams', 'matv', 'apache']) war.spawn(id, 'blue', o.x + 20 + Math.random() * 20, o.z + Math.random() * 20, 0); for (let i = 0; i < 90; i++) { step(STEP); if (i % 15 === 14) await new Promise(r => setTimeout(r, 0)); } } catch (e) { console.warn('warm-up', e); } war.clear(); war.time = 0; war.ids = 0; war.lastCas = -20; topsT = -99; capT = 0; war.floorT = 0; [war.fx, war.audio] = keep; }
  if (R) { onProgress(.05, 'Equipping the soldiers'); const { createViews } = await import('./views.js'); war.view = await createViews(war, onProgress); war.preload = war.view.preload; war.ghost = war.view.ghost; war.thumb = war.view.thumb; onProgress(1, 'Ready'); }
  else { war.preload = async () => { }; war.ghost = async () => null; war.thumb = async () => ''; }
  return war;
}
