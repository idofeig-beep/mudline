// war.js: the battle itself. Fixed 30 Hz simulation (works without any graphics, see tools/sim.mjs) + the public API
// used by the interface: place/remove units, pick, statistics, hot spots for the cinematic camera.
import { TEAMS, UNITS, UNIT, GROUPS } from './units-data.js';
import { DEF, WPN } from './defs.js';
import { Arsenal } from './weapons.js';
import { Mind, sense } from './mind.js';
import { Man } from './men.js';
import { Machine } from './machines.js';
import { Heli, Jet, Fpv } from './aircraft.js';
import { Ship, COAST } from './ships.js';
import { rng, clamp } from './rigmath.js';
import { createModes, Bastion } from './modes.js';
import { FUTURE } from './future.js';
import { stepBeasts } from './beasts.js';
import { ALIENS, stepAliens, onGlob } from './aliens.js';
import { MEDIEVAL, stepMedieval } from './medieval.js';
import { RIDERS } from './riders.js';
import { ENGINES } from './engines.js';
import { dropShield, oldScreens } from './rays.js';

const SENSE_MS = 1.6, THINK_MS = 2.2; // milliseconds per step
const STEP = 1 / 30, CELL = 16, GN = 128, GO = -1024;
const SPEC = {}; for (const id in DEF) SPEC[id] = { radius: .5, name: 'Vehicle crew', cat: 'infantry', domain: 'foot', good: [], bad: [], blurb: '', ...(UNIT[id] || {}), ...DEF[id], id }; for (const id in SPEC) if (GROUPS.includes(SPEC[id].cat) && (SPEC[id].grp = SPEC[id].cat)) { SPEC[id].future = SPEC[id].grp === 'future' ? 1 : 0; SPEC[id].cat = { man: 'infantry', air: 'air', sea: 'naval' }[SPEC[id].kind] || 'armor'; } // the card section is 'Future'; cameras and rules go by what it is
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
    R, world, cam, time: 0, ids: 0, stampId: 0, rnd: seed ? rng(seed) : Math.random, units: [], dead: [], fallers: [], big: [], defenders: [], shields: [], /** left behind by living things: pools of acid, thrown lumps, poison and nets, pushes, and what was heard */ pools: [], globs: [], ails: [], shoves: [], lifts: [], flings: [], clouds: [], arrows: [], flamed: [], heard: new Map(), minds: {}, spots: [], flagsOn: true, /** sandbox without flags: nobody is in a hurry */ get calm() { return !this.flagsOn && !this.game; }, lastCas: -20, fx: fx || nothing, audio: audio || quiet, view: null, grid: new Grid(), WPN, mods: {}, game: null, rules: null, alpha: 0,
    on(t, f) { (listeners[t] || (listeners[t] = [])).push(f); return () => listeners[t].splice(listeners[t].indexOf(f), 1); }, emit(t, e) { for (const f of listeners[t] || []) f(e); },
    score(team) { return scores[team] || (scores[team] = { alive: 0, lost: 0, kills: 0, outposts: 0 }); },
  };
  // some calls may not exist yet on the other side: never let that stop a battle
  if (fx) war.fx = new Proxy(fx, { get: (t, k) => typeof t[k] === 'function' ? t[k].bind(t) : k in t ? t[k] : nothing[k] });
  war.arsenal = new Arsenal(war); war.onGlob = (q, h) => onGlob(war, q, h);

  // ------------------------------------------------------------------ creating units
  war.spawn = (id, team, x, z, yaw = 0, y) => {
    const def = SPEC[id]; if (!def) throw new Error('unknown unit ' + id); if (war.units.length > 420 && def.kind === 'man') return null; if (!war.minds[team]) war.minds[team] = new Mind(war, team); war.score(team); if (id === 'hq') { const u = new Bastion(war, def, team, x, world.ground(x, z), z, yaw); war.units.push(u); return u; }
    if (def.domain === 'foot' && !world.nav.ok('foot', x, z)) { const n = world.nav.nearest('foot', x, z, 10); if (n) { x = n.x; z = n.z; } } const C = FUTURE[id] || ALIENS[id] || MEDIEVAL[id] || RIDERS[id] || ENGINES[id] || (def.kind === 'man' ? Man : def.kind === 'veh' ? Machine : def.kind === 'sea' ? Ship : def.heli ? Heli : def.jet ? Jet : Fpv); const gy = def.kind === 'sea' ? 0 : def.kind === 'air' ? Math.max(world.ground(x, z), world.depth(x, z) > .3 ? 14 : -1e9) : world.ground(x, z, y); const u = new C(war, def, team, x, gy, z, yaw); if (def.kind === 'veh') u.pos.y = u.prev.y = gy;
    war.units.push(u); if (def.size && def.size[1] > 11 || def.wide) war.big.push(u); if (def.aps || id === 'destroyer') war.defenders.push(u); if (war.view) war.view.attach(u); return u;
  };
  /** a unit that comes out of another one belongs to the same player */
  war.bear = (by, id, x, z, yaw, y) => { const u = war.spawn(id, by.team, x, z, yaw, y); if (u && by.own) u.own = by.own; return u; };
  war.newMind = t => { war.minds[t] = new Mind(war, t); };
  /** height at which an aircraft enters. top = highest point the player can see there (jets come in low enough to be seen) */
  war.airY = (id, x, z, top) => { const d = SPEC[id], g = Math.max(world.height(x, z), 0), f = Math.max(g, war.canopy(x, z)); if (!d.jet) return d.heli ? Math.max(g + 11, f + 5) : Math.max(g + 5, f + 2.5); const lo = Math.max(g + 28, f + 12); return Math.max(lo, Math.min(g + d.alt * .75, top ?? 1e9)); };
  war.place = (id, team, x, z, yaw = 0, y) => { const c = war.canPlace(id, x, z); if (!c.ok) return null; const u = war.spawn(id, team, c.x, c.z, yaw); if (u && u.enter) u.enter(y ?? war.airY(id, c.x, c.z)); war.minds[team].next = Math.min(war.minds[team].next, war.time + .2); war.lastCas = Math.max(war.lastCas, war.time - 10); return u; };
  war.remove = u => { const i = war.units.indexOf(u); if (i >= 0) war.units.splice(i, 1); const j = war.dead.indexOf(u); if (j >= 0) war.dead.splice(j, 1); drop(u); u.alive = false; };
  const drop = u => { for (const L of [war.big, war.defenders, war.fallers]) { const i = L.indexOf(u); if (i >= 0) L.splice(i, 1); } u.wreckH?.remove?.(); u.wreckH = null; if (u.shield) dropShield(u); war.view?.detach(u); };
  war.clear = () => { war.capAt = war.time; for (const u of [...war.units, ...war.dead]) { drop(u); u.alive = false; } war.units.length = war.dead.length = war.fallers.length = war.big.length = war.defenders.length = war.shields.length = 0; for (const q of [...war.pools, ...war.globs, ...war.clouds]) q.fx?.stop?.(); war.arrows.length = war.flamed.length = war.lifts.length = war.flings.length = war.clouds.length = war.pools.length = war.globs.length = war.ails.length = war.shoves.length = 0; war.heard.clear(); war.arsenal.clear(); for (const k in war.minds) delete war.minds[k]; for (const k in scores) delete scores[k]; war.spots.length = 0; for (const o of world.outposts || []) { o.owner = null; o.progress = 0; o.lostT = 0; o.contest = -99; o.capBy = null; o.setOwner?.(null, null); } war.grid.build(war.units); };
  war.canPlace = (id, x, z) => {
    const d = SPEC[id], W = world, no = reason => ({ ok: false, reason, x, y: W.ground(x, z), z }); const dep = W.depth(x, z), k = d.domain, wide = k === 'heli' || k === 'jet' || k === 'drone' || k === 'ship' || k === 'sub' || k === 'boat' ? 940 : 800; if (Math.max(Math.abs(x), Math.abs(z)) > wide) return no('Outside the battlefield'); let y = W.ground(x, z);
    if (k === 'heli' || k === 'drone' || k === 'jet') y = Math.max(y, 0); else if (k === 'ship' || k === 'sub' || k === 'boat') { const n = k === 'boat' ? 'boat' : 'ship', big = d.id === 'destroyer' ? 24 : 0; if (!W.nav.ok(n, x, z) || big && W.nav.room(x, z) < big) { let q = null; if (big) { for (let R = 8; R <= 90 && !q; R += 8) for (let i = 0; i < 20; i++) { const a = i * .314 + R, X = x + Math.cos(a) * R, Z = z + Math.sin(a) * R; if (W.nav.ok('ship', X, Z) && W.nav.room(X, Z) >= big) { q = { x: X, z: Z }; break; } } } else q = W.nav.nearest(n, x, z, n === 'boat' ? 22 : 60); if (!q || dep < .1 && Math.hypot(q.x - x, q.z - z) > 26) return no(dep < .1 ? `${d.name || 'Boats'}: click on the water` : n === 'boat' ? 'Not enough water here' : 'Too shallow for a ship this size'); x = q.x; z = q.z; } y = 0; }
    else if (k === 'foot') { if (!W.nav.ok('foot', x, z)) { const n = W.nav.nearest('foot', x, z, 5); if (!n) return no(dep > 1 ? 'Too deep for soldiers' : 'Too steep here'); x = n.x; z = n.z; y = W.ground(x, z); } } else { const kind = k === 'track' ? 'track' : k === 'amphib' ? 'amphib' : 'wheel'; if (!W.nav.ok(kind, x, z)) { const n = W.nav.nearest(kind, x, z, 6); if (!n) return no(dep > .8 ? 'Too deep for this vehicle' : 'Trees or rocks are in the way'); x = n.x; z = n.z; y = W.ground(x, z); } }
    if (d.kind === 'man' || d.kind === 'veh') { const kd = kindOf(d), m = W.nav.ok(kd, x, z) ? cutOff(kd, x, z) : 0; if (m) { const n = W.nav.nearest(kd, x, z, k === 'foot' ? 60 : 24, m); if (!n) return no('There is no way out of here'); if (k !== 'foot' || Math.hypot(n.x - x, n.z - z) < 10) { x = n.x; z = n.z; y = W.ground(x, z); } } } // men find a way down a cliff, vehicles do not
    for (const u of war.units) { if (u.def.kind === 'air' && u.pos.y > y + 6 || d.jet) continue; if (Math.hypot(u.pos.x - x, u.pos.z - z) < (u.def.radius + d.radius) * .8) return no('Another unit is standing here'); } return { ok: true, reason: '', x, y, z };
  };
  war.pick = ray => { let b = null, bd = 1e9; const o = ray.ray.origin, d = ray.ray.direction; for (const u of war.units) { if (u.inside) continue; const h = war.arsenal.hitUnit(u, o.x, o.y, o.z, o.x + d.x * 1600, o.y + d.y * 1600, o.z + d.z * 1600, .25 + Math.hypot(u.pos.x - o.x, u.pos.z - o.z) * .006); if (h && h.t < bd) { bd = h.t; b = u; } } if (b) { const w = world.ray(o.x, o.y, o.z, d.x, d.y, d.z, bd * 1600); if (w && w.t < bd * 1600 - 2 && w.kind !== 'tree') return null; } return b; };
  war.stats = () => { const o = {}; for (const k in scores) o[k] = { ...scores[k], alive: 0, outposts: 0 }; for (const u of war.units) if (o[u.team] && !u.guest && u.def.id !== 'hq') o[u.team].alive++; for (const p of world.outposts || []) if (p.owner && o[p.owner]) o[p.owner].outposts++; return o; };

  // ------------------------------------------------------------------ attention for the cinematic camera
  war.heat = (pos, k, a, b) => { let s = null; for (const q of war.spots) if (Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < 38) { s = q; break; } if (!s) { s = { pos: { x: pos.x, y: pos.y, z: pos.z }, heat: 0, units: [], kind: 'fight' }; war.spots.push(s); } s.heat = Math.min(60, s.heat + k); const f = .12; s.pos.x += (pos.x - s.pos.x) * f; s.pos.y += (pos.y - s.pos.y) * f; s.pos.z += (pos.z - s.pos.z) * f; for (const u of [a, b]) if (u && u.def && u.alive && !s.units.includes(u)) { s.units.unshift(u); if (s.units.length > 8) s.units.pop(); } if (a?.def) s.kind = a.def.kind === 'air' || b?.def?.kind === 'air' ? 'air' : a.def.kind === 'sea' ? 'sea' : a.def.kind === 'veh' ? 'armor' : 'infantry'; };
  war.hot = () => { for (const s of war.spots) s.units = s.units.filter(u => u.alive && Math.hypot(u.pos.x - s.pos.x, u.pos.z - s.pos.z) < 240); const L = war.spots.filter(s => s.units.length).sort((a, b) => b.heat - a.heat); if (!L.length) { // calm: show units on the move
      const m = war.units.filter(u => !u.inside && (u.moving || true)).slice(0, 40); for (const u of m) if (L.length < 6 && !L.some(q => Math.hypot(q.pos.x - u.pos.x, q.pos.z - u.pos.z) < 40)) L.push({ pos: { ...u.pos }, heat: u.moving ? .5 : .2, units: [u], kind: 'march' }); } return L; };
  // gunfire is heard by everyone in range, at an imprecise place
  war.noise = (u, r) => { if (r) war.heard.set(u, { x: u.pos.x, y: u.pos.y, z: u.pos.z, r, t: war.time }); if (war.time < (u.noiseT || 0)) return; u.noiseT = war.time + 1.1; const done = {}; war.grid.each(u.pos.x, u.pos.z, r, f => { if (f.team === u.team || done[f.team] || f.def.kind === 'air') return; done[f.team] = 1; war.minds[f.team].rumor(u, 6 + Math.hypot(f.pos.x - u.pos.x, f.pos.z - u.pos.z) * .1); }); };
  war.hear = (u, by, q) => { if (!by || by.team === u.team || !war.minds[u.team]) return; u.heardBy = by; war.minds[u.team].rumor(by, 4 + Math.hypot(u.pos.x - by.pos.x, u.pos.z - by.pos.z) * .07 * (1 - q)); };
  war.warn = p => { const R = p.nade ? 8 : 24; war.grid.each(p.at.x, p.at.z, R, u => { if (u.def.kind !== 'man' || u.down || !u.alive || u.fall > 0 || u.inPost || war.rnd() > (p.nade ? .7 : .8)) return; u.danger = { x: p.at.x, z: p.at.z, t: war.time + (p.nade ? 2.1 : 3.2), nade: p.nade }; u.nextThink = Math.min(u.nextThink, war.time + .1 + war.rnd() * .35); if (p.nade && war.rnd() < .35) war.audio.play('shout_grenade', u.pos, { vol: .9 }); }); };
  // height of the tree tops on a coarse grid, so helicopters fly over the forest and not through it
  const CG = 160, CS = 12, tops = new Float32Array(CG * CG).fill(-99); let topsT = -99; const ci = v => clamp((v + 960) / CS | 0, 0, CG - 1);
  const buildTops = () => { tops.fill(-99); for (const t of world.trees || []) if (t.alive !== false) { const y = (t.y ?? world.height(t.x, t.z)) + (t.h || 8) * .97, r = Math.max(3, (t.h || 8) * .25), a0 = ci(t.x - r), a1 = ci(t.x + r), b0 = ci(t.z - r), b1 = ci(t.z + r); for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) if (y > tops[b * CG + a]) tops[b * CG + a] = y; } for (const b of world.buildings || []) if (b.alive) { const y = b.y + (b.floors || 1) * (b.fh || 3) + 4, c = ci(b.z) * CG + ci(b.x); tops[c] = Math.max(tops[c], y); if (b.city) for (let j = ci(b.z - b.r); j <= ci(b.z + b.r); j++) for (let i = ci(b.x - b.r); i <= ci(b.x + b.r); i++) tops[j * CG + i] = Math.max(tops[j * CG + i], y + (b.rh || 0)); } topsT = war.time; };
  war.canopy = (x, z) => { if (war.time - topsT > 30 || war.time < topsT) buildTops(); return tops[ci(z) * CG + ci(x)]; };
  world.onHazard = (pos, radius, power) => war.arsenal.splash(pos, radius, power * 30, power, null, null, { power });

  // ------------------------------------------------------------------ one fixed step
  let capT = 0;
  function step(dt) {
    war.time += dt; const U = war.units, now = war.time; if (now > (war.floorT || 0)) { war.floorT = now + 1; for (let i = war.dead.length - 1; i >= 0; i--) { const d = war.dead[i], k = d.def.kind; if (d.dying || d.def.flesh || k !== 'veh' && k !== 'man' || world.ground(d.pos.x, d.pos.z, d.pos.y + .8) > d.pos.y - 1.3) continue; if (k === 'veh') d.slide(); else d.slip(); } } for (const u of U) u.snapshot(); for (const u of war.fallers) if (!u.alive) u.snapshot(); war.grid.build(U);
    war.busy = Math.max(0, Math.min(1, (U.length - 60) / 80)); world.nav.work(1.1 - war.busy * .3); /* a crowd: everyone looks around and thinks a little less often */ for (const k in war.minds) war.minds[k].update(dt); // looking around and thinking have a time budget per step; who does not get a turn now is first in line in the next step
    const n0 = U.length, off = n0 ? (war.turn = ((war.turn || 0) + 7) % n0) : 0, clock = performance.now(); let used = 0;
    for (let i = 0; i < n0; i++) { const u = U[(i + off) % n0]; if (now > u.nextSense && !u.inside && u.alive) { if ((i & 3) === 0) used = performance.now() - clock; if (used > SENSE_MS - war.busy * .5 && now < u.nextSense + .4) continue; const p = (.34 + war.rnd() * .2) * (1 + war.busy * .7); u.nextSense = now + p; sense(war, u, p); } }
    let thought = 0; for (let i = 0; i < U.length; i++) { const u = i < n0 ? U[(i + off) % n0] : U[i]; if (u.alive && !u.inside) { world.solids.ghost = !!u.slideTo; const led = u.slideTo, X0 = u.pos.x, Z0 = u.pos.z; const due = now > u.nextThink; if (due && thought > THINK_MS && now < u.nextThink + .5) { const keep = u.nextThink; u.nextThink = now + 1; u.tick(dt); if (u.nextThink === now + 1) u.nextThink = keep; } else if (due) { const t = performance.now(); u.tick(dt); thought += performance.now() - t; } else u.tick(dt); if (led) { u.pos.x = X0; u.pos.z = Z0; } if (u.speed > 2 && u.def.kind !== 'man' && !u.submerged) war.noise(u, u.def.kind === 'air' ? (u.def.jet ? 700 : u.def.heli ? 380 : 60) : u.def.kind === 'sea' ? 260 : 130); if (!(u.pos.x > -1e5)) war.nan?.(u); } } world.solids.ghost = false;
    for (let i = war.fallers.length - 1; i >= 0; i--) { const u = war.fallers[i]; if (u.dying) u.plunge(dt); if (!u.dying) war.fallers.splice(i, 1); } war.arsenal.step(dt); stepBeasts(war, dt); stepAliens(war, dt); stepMedieval(war, dt);
    for (let i = U.length - 1; i >= 0; i--) if (!U[i].alive) { const u = U[i]; U.splice(i, 1); u.deadT = now; for (const L of [war.big, war.defenders]) { const j = L.indexOf(u); if (j >= 0) L.splice(j, 1); } war.dead.push(u); if (u.shield) dropShield(u); }
    if (now > capT) { capT = now + .25; capture(.25); tidy(); } for (let i = war.spots.length - 1; i >= 0; i--) { const s = war.spots[i]; s.heat -= dt * (1.1 + s.heat * .09); if (s.heat <= 0) war.spots.splice(i, 1); }
    if (now > scT || now < scT - 2) { scT = now + .3; oldScreens(war); } if (now > unT) { unT = now + 1; for (const u of U) if (u.alive) unstick(u, now); } lead(dt);
    war.rules?.(dt);
  }
  /** somebody who should be under way but is not: first a new route, then a push out of the hole he is in */
  let unT = 0, scT = 0; const sliders = [];
  function mainland(k) { const n = {}; let b = 0; for (const o of world.outposts || []) { let r = world.nav.region(k, o.x, o.z); if (!r) { const q = world.nav.nearest(k, o.x, o.z, 20); if (q) r = world.nav.region(k, q.x, q.z); } if (r) { n[r] = (n[r] || 0) + 1; if (!b || n[r] > n[b]) b = r; } } return { b, n }; }
  /** the movement kind of a unit that is not there yet */
  const kindOf = d => d.nav || (d.domain === 'foot' ? 'swim' : d.domain === 'track' ? d.swim ? 'amphib' : 'track' : d.domain === 'wheel' || d.domain === 'amphib' ? d.domain : 'foot');
  /** is this place cut off from every flag, like the top of a mesa? */
  function cutOff(k, x, z) { const r = world.nav.region(k, x, z), m = mainland(k); return m.b && !m.n[r] ? m.b : 0; }
  function push_(u, q, slow) { u.slideTo = { x: q.x, z: q.z, t: war.time + (slow || 14) }; sliders.push(u); }
  /** once a second for everybody on the ground: who should be under way but is not? First he looks for a new way, then he is led along it past the thing that holds him */
  function unstick(u, now) {
    const k = u.def.kind; if (k !== 'man' && k !== 'veh' || u.down || u.inside || u.pilot || u.guest || u.lostTrack || u.def.id === 'hq' || u.slideTo || !u.route || !(u.def.spd > 0) || u.over || u.air || u.fall > 0 || u.st && u.st !== 'under' && u.st !== 'up') return; const s = u.squad, g = s?.goal, p = u.pos, N = world.nav, kd = u.navKind(), D = u.def, H = u.H;
    const rt = u.route.pts, trying = rt && (k === 'man' ? !!u.want : u.want > .5) || !!u.direct && Math.hypot(u.direct.x - p.x, u.direct.z - p.z) > 4 || H && u.lag > 6, fight = now - u.firedAt < 7 || now - u.lastHit < 4 || u.target?.alive && !trying;
    const busy = u.inPost || u.unloading || u.swims && !D.med || u.action && u.action !== 'reload' && u.action !== 'signal' || u.fireMission || u.deployed > 0 || u.act && typeof u.act !== 'function' || fight && !trying, far = g && g.type !== 'support' && Math.hypot(g.x - p.x, g.z - p.z) > (g.type === 'attack' ? 70 : g.o ? g.o.r + 12 : 22) && (s.lead === u || Math.hypot(s.lead.pos.x - p.x, s.lead.pos.z - p.z) > 28 || s.lead.idle?.n > 0);
    let e = u.idle; if (!e) { u.idle = { x: p.x, z: p.z, t: now, n: 0, X: p.x, Z: p.z, T: now }; return; } if (busy) { e.x = e.X = p.x; e.z = e.Z = p.z; e.t = e.T = now; e.n = 0; return; }
    const c0 = N.ok(kd, p.x, p.z) ? p : N.nearest(kd, p.x, p.z, 12), cut = c0 && cutOff(kd, c0.x, c0.z), R = Math.min(6, 1.5 + D.spd * .75); if (now - e.T > 26) { e.slow = trying && far && Math.hypot(e.X - p.x, e.Z - p.z) < Math.min(14, D.spd * 5); e.X = p.x; e.Z = p.z; e.T = now; } // moves, but gets nowhere
    if (!cut && !e.slow && (!trying && !far || Math.hypot(e.x - p.x, e.z - p.z) > R)) { e.x = p.x; e.z = p.z; e.t = now; e.n = 0; return; } if (cut && Math.hypot(e.x - p.x, e.z - p.z) > 40) { e.x = p.x; e.z = p.z; }
    if (!e.slow && now - e.t < (cut ? 14 : trying ? D.spd < 2.5 ? 7 : 5 : 9)) return; e.t = now - 2; e.n = e.slow ? Math.max(2, e.n + 1) : e.n + 1; e.slow = false; war.freed = (war.freed || 0) + 1;
    if (N.onDeck(p.x, p.z) && world.depth(p.x, p.z) > .8 && world.ground(p.x, p.z, 1e9) > p.y + 2.5) { const q = N.offDeck(kd, p.x, p.z); push_(u, q, 60); return; } // under a bridge instead of on it
    if (cut) { const q = N.nearest(kd, p.x, p.z, k === 'man' ? 70 : 150, cut); if (q) { e.n = 0; u.route.clear(); push_(u, q, 60); return; } }
    // where to: along his own way if he has one, else towards what his group is after
    const L = u.route.goal && rt ? u.route.goal : H && u.slot && u.lag > 4 ? u.slot : u.direct || g; let to = null; const from = N.nearest(kd, p.x, p.z, 16);
    if (e.n >= 2 && L && from) { const P = N.path(kd, from.x, from.z, L.x, L.z); if (P === undefined) { e.n--; e.t = now - 3; return; } if (P?.length) { let left = Math.min(16, 3 + e.n * 2.5), a = p; for (const q of P) { const d = Math.hypot(q.x - a.x, q.z - a.z); if (d >= left) { to = { x: a.x + (q.x - a.x) * left / d, z: a.z + (q.z - a.z) * left / d }; break; } left -= d; a = q; to = q; } } }
    if (!to && (e.n >= 2 || !from)) for (let i = 0; i < 8 && !to; i++) { const a = war.rnd() * 6.28, r = 3 + e.n * 3 * war.rnd(), n = N.nearest(kd === 'swim' ? 'foot' : kd, p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, 10 + e.n * 12); if (n && Math.hypot(n.x - p.x, n.z - p.z) > 1.5) to = n; }
    if (to && Math.hypot(to.x - p.x, to.z - p.z) > .8) push_(u, to); else { u.route.clear(); u.route.fail = 0; } u.nextThink = 0; u.retreat = null; u.pos0 = null; u.pinT = 0; u.revT = 0; if (H) { u.stuckS = 0; u.goT = now + 1; } if (k === 'man' && !D.med && e.n !== 2) { u.leave?.(); u.mode = 'idle'; } if (s && !rt) s.orderT = Math.min(s.orderT, now);
  }
  /** leads somebody by the hand: over the ground, through what blocks him, down a cliff no faster than a man can climb */
  function lead(dt) {
    for (let i = sliders.length - 1; i >= 0; i--) { const u = sliders[i], q = u.slideTo, p = u.pos, d = q && u.alive && !u.down && !u.pilot && war.time < q.t ? Math.hypot(q.x - p.x, q.z - p.z) : 0; if (d < .4) { u.slideTo = null; sliders.splice(i, 1); if (u.idle) { u.idle.x = p.x; u.idle.z = p.z; u.idle.t = war.time; } u.nextThink = 0; const H = u.H; if (H && u.alive && cutOff(u.navKind(), H.x, H.z)) { H.x = p.x; H.z = p.z; H.path = null; H.goal = null; } continue; }
      const man = u.def.kind === 'man', ux = (q.x - p.x) / d, uz = (q.z - p.z) / d, g0 = world.ground(p.x, p.z, p.y + 1), g1 = world.ground(p.x + ux * .8, p.z + uz * .8, p.y + 2.5), st = Math.abs(g1 - g0) / .8, v = Math.min(d, Math.min(man ? 3 : 3.8, Math.max(1.4, u.def.spd)) / Math.sqrt(1 + st * st * (man ? 1.4 : .8)) * dt); p.x += ux * v; p.z += uz * v; p.y = Math.max(world.ground(p.x, p.z, p.y + 1.6), man ? -1.36 : -1.2); u.dropH = 0; u.route.stuckT = 0;
      const y = Math.atan2(ux, uz), e = Math.atan2(Math.sin(y - u.yaw), Math.cos(y - u.yaw)); if (!man) u.yaw += Math.max(-1.1 * dt, Math.min(1.1 * dt, e)); }
  }
  function capture(dt) { if (war.calm || war.game?.noFlags || war.game?.over) return; const seaN = war.units.some(u => u.def.kind === 'sea'); for (const o of world.outposts || []) { const n = {}; war.grid.each(o.x, o.z, o.r, u => { if (u.alive && !u.down && !u.inside && (u.def.kind === 'man' || u.def.kind === 'veh') && Math.abs(u.pos.y - (o.y ?? u.pos.y)) < 14) n[u.team] = (n[u.team] || 0) + (u.def.kind !== 'man' ? .7 : u.def.id === 'engineer' ? 3 : 1); }); if (seaN) for (const u of war.units) if (u.def.kind === 'sea' && u.alive && !u.submerged && Math.hypot(u.pos.x - o.x, u.pos.z - o.z) < COAST) n[u.team] = (n[u.team] || 0) + .8; const T = Object.keys(n); if (T.length !== 1) { if (T.length > 1) o.contest = war.time; else if (o.owner == null && o.progress > 0) { o.progress = Math.max(0, o.progress - dt / 20); o.setProgress?.(o.progress, o.capBy, teamColor(o.capBy)); } continue; } const t = T[0], rate = dt / 11 * Math.min(2.2, .55 + n[t] * .28) / (o.owner && o.owner !== t && war.mods[o.owner]?.dig || 1); if (o.owner === t) { if (o.progress < 1) { o.progress = Math.min(1, o.progress + rate); o.setProgress?.(o.progress, t, teamColor(t)); } heal(o, t, dt); continue; }
      if (o.owner != null) { o.progress = Math.max(0, o.progress - rate); o.setProgress?.(o.progress, o.owner, teamColor(o.owner)); if (o.progress <= 0) { o.lostT = war.time; o.owner = null; o.setOwner?.(null, null); o.progress = 0; } } else { if (o.capBy !== t) { o.capBy = t; o.progress = 0; } o.progress = Math.min(1, o.progress + rate); o.setProgress?.(o.progress, t, teamColor(t)); if (o.progress >= 1) { o.owner = t; war.capAt = war.time; o.setOwner?.(t, teamColor(t)); o.progress = 1; war.emit('capture', { outpost: o, team: t }); war.audio.play('radio', { x: o.x, y: (o.y || 0) + 2, z: o.z }, { vol: .8 }); } } } }
  const heal = (o, t, dt) => war.grid.each(o.x, o.z, o.r + 8, u => { if (u.team !== t || !u.alive || war.time - u.lastHit < 6) return; if (u.def.kind === 'man') { if (!u.down) { u.hp = Math.min(100, u.hp + 1.6 * dt); if (u.limp && u.hp > 95) u.limp = Math.max(0, u.limp - dt * .1); } } else u.hp = Math.min(u.maxHp, u.hp + u.maxHp * .004 * dt); });
  const teamColor = t => (TEAMS.find(q => q.id === t) || {}).color || '#888';
  // bodies and wrecks stay for a while, then disappear when nobody is looking
  function tidy() { const now = war.time, D = war.dead; let men = 0, veh = 0; for (const u of D) u.def.kind === 'man' ? men++ : veh++; for (let i = 0; i < D.length; i++) { const u = D[i], man = u.def.kind === 'man', age = now - u.deadT; if (u.dying) continue; const max = man ? (men > 50 ? 25 : 90) : (veh > 24 ? 60 : 300); if (u.gone || u.spent_ || !war.view || age > max && !war.view.visible(u) || age > max * 3) { if (!war.view && !man && age < 200) continue; D.splice(i, 1); drop(u); man ? men-- : veh--; i--; } } }

  // ------------------------------------------------------------------ frame
  let stepMs = 0; war.update = dt => { acc += Math.min(dt, .25); let n = 0; const t0 = performance.now(), most = stepMs > 7 ? 1 : 2; /* slow steps: rather a slightly slower battle than an even longer frame */ while (acc >= STEP && n < most) { step(STEP); acc -= STEP; n++; } if (n) stepMs += ((performance.now() - t0) / n - stepMs) * .1; world.stepped = n > 0; if (acc >= STEP) acc = STEP * .99; war.alpha = acc / STEP; war.view?.update(dt, war.alpha); };
  /** where a unit is drawn right now: between its last two steps */
  war.at = (u, o = {}) => { const p = u.prev, q = u.pos, k = u.alive || u.dying ? war.alpha : 1; o.x = p.x + (q.x - p.x) * k; o.y = p.y + (q.y - p.y) * k; o.z = p.z + (q.z - p.z) * k; return o; };
  war.step = step; war.spec = SPEC; war.modes = createModes(war);

  // the first fight must not pay for cold code: fill the walkability maps and let one silent squad march for a moment
  if (R) { const keep = [war.fx, war.audio], N = world.nav; war.fx = nothing; war.audio = quiet; for (const k of N.kinds || ['foot', 'track', 'wheel', 'amphib', 'boat', 'ship']) { try { N.region(k, 0, 0); } catch { } await new Promise(r => setTimeout(r, 0)); } onProgress(.03, 'Equipping the soldiers'); const L = Object.values(world.outposts || []).slice(0, 3); try { for (const o of L) for (const id of ['rifleman', 'gunner', 'medic', 'antitank', 'abrams', 'matv', 'apache']) war.spawn(id, 'blue', o.x + 20 + Math.random() * 20, o.z + Math.random() * 20, 0); for (let i = 0; i < 90; i++) { step(STEP); if (i % 15 === 14) await new Promise(r => setTimeout(r, 0)); } } catch (e) { console.warn('warm-up', e); } war.clear(); war.time = 0; war.ids = 0; war.lastCas = -20; topsT = -99; capT = 0; war.floorT = 0; [war.fx, war.audio] = keep; }
  if (R) { onProgress(.05, 'Equipping the soldiers'); const { createViews } = await import('./views.js'); war.view = await createViews(war, onProgress); war.preload = war.view.preload; war.ghost = war.view.ghost; war.thumb = war.view.thumb; onProgress(1, 'Ready'); }
  else { war.preload = async () => { }; war.ghost = async () => null; war.thumb = async () => ''; }
  return war;
}
