// The battlefield: glues heightfield, solids, navigation, cover, destruction and the visual modules together.
import * as THREE from 'three';
import { turn } from './work.js';
import { loadMap, rng, noise } from './map.js';
import { Solids } from './solids.js';
import { createNav, createCover } from './nav.js';
import { createLayout, BUILD, TREEDEF, OUTPOSTS } from './layout.js';
import { createTerrain } from './terrain.js';
import { createWater } from './water.js';
import { createFlora } from './flora.js';
import { U } from './atmo.js';
import { MAP, EXTRA } from './maps.js';
import { createProps, PROPDEF, ROCKDEF } from './props.js';
import { dress, raiseCity } from './city-build.js';

export async function createWorld({ R, onProgress = () => {} }) {
  const base = new URL('../assets/world/', import.meta.url).href;
  onProgress(.02, 'Reading the charts'); const map = await loadMap(), solids = new Solids(map), lay = createLayout(map);
  const world = { map, solids, layout: lay, R, THREE, time: 0, fx: null, audio: null, cam: null, base }; const queue = []; // delayed events (chain explosions, falling trees)
  const later = (t, fn) => queue.push({ t: world.time + t, fn });
  world.later = later;

  // ------------------------------------------------------------------ solids for everything in the layout
  const trees = lay.trees.map((t, i) => { const d = TREEDEF[t.type], y = map.height(t.x, t.z), e = Object.assign(t, { id: i, y, r: d.r * t.s, h: d.h * t.s, hp: d.hp * (.7 + .3 * t.s), alive: true, burn: 0 }); const cr = d.cr * e.h; e.solid = solids.add({ t: 'cyl', x: t.x, z: t.z, r: e.r * .76, y0: y - 1, y1: y + e.h * .82, kind: 'tree', obj: e, cov: e.r > .24 ? 2 : 0, soft: e.r < .23, crown: cr > 0 ? { r: cr, y0: y + e.h * d.cb, y1: y + e.h, k: d.k } : null }); return e; });
  const bushes = lay.bushes.map((b, i) => { const y = map.height(b.x, b.z), e = Object.assign(b, { id: i, y, alive: true }); e.solid = solids.add({ t: 'cyl', x: b.x, z: b.z, r: .12, y0: y - .3, y1: y + .5, kind: 'tree', obj: { bush: e }, cov: 0, soft: true, crown: { r: .95 * b.s, y0: y, y1: y + 1.55 * b.s, k: b.hedge ? .75 : .5 } }); return e; });
  const rocks = lay.rocks.map((k, i) => { const d = ROCKDEF[k.t], y = map.height(k.x, k.z), h = d.h * k.s; const e = Object.assign(k, { id: i, y, r: d.r * k.s, h }); if (!k.deco) e.solid = solids.add({ t: 'cyl', x: k.x, z: k.z, r: e.r * .92, y0: y - 1, y1: y + h, kind: 'rock', obj: e, cov: h > .45 && e.r > .4 ? h : 0 }); return e; });
  const addLog = (x, z, yaw, len, r, obj) => { const y = map.height(x, z); return solids.add({ t: 'box', x, z, hx: len / 2, hz: r, yaw, y0: y - .5, y1: y + r * 1.75, kind: 'tree', obj, cov: r > .22 ? .8 : 0, soft: r < .26 }); };
  const logs = lay.logs.map((l, i) => { const e = Object.assign(l, { id: i, y: map.height(l.x, l.z), len: 6.2 * l.s, r: .36 * l.s }); e.solid = addLog(l.x, l.z, l.yaw, e.len, e.r, e); return e; });
  for (const s of lay.stumps) { s.y = map.height(s.x, s.z); s.solid = solids.add({ t: 'cyl', x: s.x, z: s.z, r: .38 * s.s, y0: s.y - .5, y1: s.y + .72 * s.s, kind: 'tree', obj: s, cov: .7 * s.s }); }
  MAP.props?.({ PROPDEF, DRAW: {}, L: {}, map, noise, THREE, TINTS: [], kit: null, place: null, pillow: null }); // what this map's own things are made of; how they look is asked again in props.js
  const props = lay.props.map((p, i) => {
    const d = PROPDEF[p.k], y = map.height(p.x, p.z) + (p.lift || 0), e = Object.assign(p, { id: i, y, hp: d.hp, alive: true, def: d, solids: [] }), c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    e.solid0 = []; for (const b of d.solids || []) { const [lx, lz, hx, hz, y0, y1, cov] = b, o = { x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, y0: y + y0, y1: y + y1, kind: d.kind || 'building', obj: e, cov: p.lift ? 0 : cov ?? y1, soft: !!d.soft }; e.solid0.push(e.solids[e.solids.push(solids.add(hz ? { t: 'box', hx, hz, yaw: p.yaw, ...o } : { t: 'cyl', r: hx, ...o })) - 1]); } return e;
  });

  // buildings: walls become boxes with real gaps at windows and doors, floors become platforms
  const wallBoxes = (b, side, floor, list) => {
    const len = side % 2 ? b.d : b.w, off = side % 2 ? b.w / 2 : b.d / 2, th = b.th, y0 = b.y + floor * b.fh, open = (b.open[side]?.[floor] || []).slice().sort((p, q) => p[0] - q[0]), a = b.yaw + side * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
    const box = (u0, u1, h0, h1) => { if (u1 - u0 < .05 || h1 - h0 < .05) return; const u = (u0 + u1) / 2, v = off - th / 2; list.push({ x: b.x + u * ca + v * sa, z: b.z - u * sa + v * ca, hx: (u1 - u0) / 2, hz: th / 2, yaw: a, y0: y0 + h0 - (floor === 0 && h0 === 0 ? 1.2 : 0), y1: y0 + h1, side, floor }); };
    let u = -len / 2; for (const [c, w, s, h] of open) { box(u, c - w / 2, 0, b.fh); box(c - w / 2, c + w / 2, 0, s); box(c - w / 2, c + w / 2, h, b.fh); u = c + w / 2; } box(u, len / 2, 0, b.fh);
  };
  const raise = b => {
    const e = Object.assign(b, { maxHp: b.hp, alive: true, solids: [], platforms: [], posts: [], stage: 0 }), c = Math.cos(b.yaw), s = Math.sin(b.yaw), at = (lx, lz) => ({ x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c }), door = (b.open[0]?.[0] || []).find(o => o[2] === 0) ? 0 : (b.open[2]?.[0] || []).find(o => o[2] === 0) ? 2 : 0;
    const list = []; if (b.kind !== 'tower') for (let f = 0; f < b.floors; f++) for (let sd = 0; sd < 4; sd++) wallBoxes(b, sd, f, list);
    else for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = at(u * 1.5, v * 1.5); list.push({ x: q.x, z: q.z, hx: .12, hz: .12, yaw: b.yaw, y0: b.y - 1, y1: b.y + b.fh + 1.1 }); }
    if (b.ruin) { const rr = rng(b.id * 77 + 5); for (const w of list) if (w.floor === b.floors - 1 || b.floors === 1) { const k = rr(); if (b.floors > 1 && k < .3) w.gone = true; else if (k < .75) w.y1 -= (w.y1 - w.y0) * rr() * .5; } }
    e.walls = list; for (const w of list) if (!w.gone) e.solids.push(w.solid = solids.add({ t: 'box', ...w, kind: 'building', obj: e, cov: w.floor ? 0 : b.kind === 'tower' ? 0 : Math.max(0, Math.min(3, w.y1 - Math.max(w.y0, b.y))) }));
    if (b.kind === 'chapel') { const q = at(0, -b.d / 2 - 1.7); e.solids.push(solids.add({ t: 'box', x: q.x, z: q.z, hx: 2, hz: 2, yaw: b.yaw, y0: b.y - 1, y1: b.y + 10, kind: 'building', obj: e, cov: 3 })); }
    const inX = b.w / 2 - b.th, inZ = b.d / 2 - b.th; e.platforms.push(solids.addPlatform({ x: b.x, z: b.z, yaw: b.yaw, hx: b.w / 2, hz: b.d / 2, y: b.y + (b.kind === 'tower' ? b.fh : .02), surface: b.mat === 'wood' ? 'wood' : 'concrete', obj: e }));
    for (let f = 1; f < b.floors; f++) e.platforms.push(solids.addPlatform({ x: b.x, z: b.z, yaw: b.yaw, hx: inX, hz: inZ, y: b.y + f * b.fh, surface: b.mat === 'concrete' ? 'concrete' : 'wood', obj: e, panel: f }));
    const flat = b.roof === 'flat' || b.roof === 'slab', roofY = b.y + b.floors * b.fh + .3; if (flat) { e.platforms.push(solids.addPlatform({ x: b.x, z: b.z, yaw: b.yaw, hx: b.w / 2, hz: b.d / 2, y: roofY, surface: 'concrete', obj: e, panel: -1 })); }
    if (b.roof !== 'none' && b.kind !== 'tower') e.solids.push(solids.add({ t: 'box', x: b.x, z: b.z, yaw: b.yaw, hx: b.w / 2, hz: b.d / 2, y0: roofY - .3, y1: roofY + (b.roof === 'gable' ? b.rh * .5 : .02), kind: 'building', obj: e, cov: 0, roof: true }));
    for (let sd = 0; sd < 4; sd++) for (let f = 0; f < b.floors; f++) for (const [u, w, sill, head] of b.open[sd]?.[f] || []) if (sill > .5 && sill < 1.4) { const a = b.yaw + sd * Math.PI / 2, v = (sd % 2 ? b.w : b.d) / 2 - b.th - .5; e.posts.push({ x: b.x + u * Math.cos(a) + v * Math.sin(a), z: b.z - u * Math.sin(a) + v * Math.cos(a), y: b.y + f * b.fh + .02, yaw: a, sill, kind: 'window' }); }
    if (b.kind === 'tower') for (let k = 0; k < 2; k++) { const a = b.yaw + k * Math.PI, q = at(Math.sin(k * Math.PI) * 1, Math.cos(k * Math.PI) * 1); e.posts.push({ ...q, y: b.y + b.fh, yaw: a, sill: 1, kind: 'roof' }); }
    if (b.roof === 'flat') for (const [u, v, a] of [[-.36, .42, 0], [.36, .42, 0], [.42, 0, Math.PI / 2], [0, -.42, Math.PI], [-.42, 0, -Math.PI / 2]]) e.posts.push({ ...at(u * b.w, v * b.d), y: roofY, yaw: b.yaw + a, sill: .7, kind: 'roof' });
    const o = (b.open[door]?.[0] || []).find(q => q[2] === 0), a = b.yaw + door * Math.PI / 2, v = (door % 2 ? b.w : b.d) / 2 + 1.1, u = o ? o[0] : 0; e.enter = { x: b.x + u * Math.cos(a) + v * Math.sin(a), z: b.z - u * Math.sin(a) + v * Math.cos(a) }; return e;
  };
  world.buildings = lay.buildings.map(b => b.st ? raiseCity(dress(b), solids, map) : raise(b));

  for (const q of MAP.quays || []) solids.addPlatform({ x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2, yaw: 0, hx: (q.x1 - q.x0) / 2, hz: (q.z1 - q.z0) / 2, y: q.y, surface: 'concrete', obj: null }); await MAP.solids?.(world);
  // ------------------------------------------------------------------ bridges
  world.bridges = map.info.bridges.map(b => { const e = { ...b, maxHp: b.hp, alive: true, solids: [], stage: 0 }; const dx = b.bx - b.ax, dz = b.bz - b.az, L = Math.hypot(dx, dz); e.len = L; e.yaw = Math.atan2(dx, dz); e.x = (b.ax + b.bx) / 2; e.z = (b.az + b.bz) / 2;
    e.setSolid = on => { if (on && !e.platform) { e.platform = solids.addPlatform({ x: e.x, z: e.z, yaw: e.yaw, hx: b.w / 2, hz: L / 2 + 2.2, y: b.y + .02, surface: b.kind === 'wood' ? 'wood' : 'concrete', obj: e }); e.solids.push(solids.add({ t: 'box', x: e.x, z: e.z, yaw: e.yaw, hx: b.w / 2, hz: L / 2, y0: b.y - .7, y1: b.y - .02, kind: 'bridge', obj: e, cov: 0 })); const n = Math.max(1, Math.round(L / (b.id === 'strait' || MAP.size && b.kind === 'truss' ? 27 : 19)) - 1); e.piers = n; for (let i = 1; i <= n; i++) { const t = i / (n + 1); e.solids.push(solids.add({ t: 'cyl', x: b.ax + dx * t, z: b.az + dz * t, r: 1.3, y0: -20, y1: b.y - .7, kind: 'bridge', obj: e, cov: 0 })); } } else if (!on && e.platform) { solids.removePlatform(e.platform); e.platform = null; e.solids.splice(0).forEach(s => solids.remove(s)); } };
    e.setSolid(true);
    e.repair = amt => { e.hp = Math.min(e.maxHp, e.hp + amt); if (!e.alive && e.hp >= e.maxHp * .6) { e.alive = true; e.setSolid(true); nav.bridgeChanged(e); vis.props.bridgeState(e); } else vis.props.bridgeState(e); };
    return e; });

  // ------------------------------------------------------------------ queries
  world.height = (x, z) => map.height(x, z); world.normal = (x, z, out = {}) => map.normal(x, z, out); world.depth = (x, z) => -map.height(x, z); world.inside = (x, z) => Math.abs(x) <= 800 + EXTRA && Math.abs(z) <= 800 + EXTRA;
  world.ground = (x, z, yHint = 1e9) => { const h = map.height(x, z), p = solids.platform(x, z, yHint + 1.2); return p > h - .4 ? p : h; };
  world.surface = (x, z, yHint = 1e9) => {
    const h = map.height(x, z), p = solids.platform(x, z, yHint + 1.2); if (p > h - .4 && solids.hit) return solids.hit.surface; if (h < -.06) return 'water'; for (const q of MAP.quays || []) if (x > q.x0 - 2 && x < q.x1 + 5 && z > q.z0 - 2 && z < q.z1 + 2) return 'concrete'; if (MAP.surface) { const s = MAP.surface(map, x, z, h); if (s) return s; }
    if (map.mask(2, x, z) > .5) return h < .5 ? 'mud' : 'mud'; if (map.slope(x, z) > .75) return 'rock'; const g = map.mask(0, x, z), f = map.mask(1, x, z); if (h < 1 && g < .4) return map.mask(3, x, z) > .5 ? 'sand' : 'mud'; return g + f > .35 ? 'grass' : 'mud'; };
  world.los = (ax, ay, az, bx, by, bz) => solids.los(ax, ay, az, bx, by, bz); const last = { x: 0, y: -999, z: 0, dx: 0, dy: 0, dz: 0, t: -9 };
  world.ray = (ox, oy, oz, dx, dy, dz, max) => { const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; let h = null, acc = 0; for (let k = 0; k < 9; k++) { h = solids.ray(ox, oy, oz, dx, dy, dz, max - acc); if (!h) return null; h.t += acc; const f = h.kind === 'building' && h.obj && h.obj.frac; if (f && f.shown && !f.solidAt(h.x, h.y, h.z)) { const go = h.t - acc + .3; acc = h.t + .3; if (acc >= max) return null; ox += dx * go; oy += dy * go; oz += dz * go; h = null; continue; } break; } // through the holes of broken walls
    if (h) { h.dx = dx; h.dy = dy; h.dz = dz; last.x = h.x; last.y = h.y; last.z = h.z; last.dx = dx; last.dy = dy; last.dz = dz; last.t = world.time; } return h; };
  /** extra: push a circle (feet at y) out of trunks/walls/rocks. out={x,z}. big = vehicle: ignores things it can crush */
  world.push = (out, r, y, h, big) => solids.push(out, r, y, h, big);
  const nav = world.nav = createNav(map, solids, world), cover = world.cover = createCover(map, solids, nav); nav.build();

  // ------------------------------------------------------------------ visuals
  onProgress(.08, 'Laying out the land'); const vis = world.vis = {};
  vis.terrain = await createTerrain({ R, map, world, onProgress }); R.early?.(); vis.water = await createWater({ R, map, world, onProgress }); R.early?.(); vis.flora = await createFlora({ R, map, world, trees, bushes, logs, stumps: lay.stumps, onProgress }); R.early?.(); vis.props = await createProps({ R, map, world, props, rocks, logs, stumps: lay.stumps, onProgress });
  if (MAP.visuals && R.renderer) await MAP.visuals({ R, map, world, onProgress });
  world.water = (x, z) => vis.water.height(x, z);

  // ------------------------------------------------------------------ outposts
  world.outposts = OUTPOSTS.map(([id, name, x, z, r]) => { const y = world.ground(x, z), o = { id, name, x, z, r, y, owner: null, progress: 0, color: null, setOwner(team, css) { o.owner = team; o.color = css; o.progress = team == null ? 0 : 1; vis.props.flag(o, css, team == null ? 0 : 1); }, setProgress(p, team, css) { o.progress = p; vis.props.flag(o, css, p, team); } }; { const s = solids.add({ t: 'cyl', x, z, r: .12, y0: y - .5, y1: y + 9, kind: 'prop', obj: o, cov: 0 }); (world.poles ||= []).push([s, s.y1]); } vis.props.addFlag(o); return o; });

  // ------------------------------------------------------------------ destruction
  const dead = new Set();
  function fell(t, dx, dz, burn) { // a tree goes down: trunk stops blocking, then lies there as a log
    if (!t.alive) return; t.alive = false; solids.remove(t.solid); const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; if (L < 1e-3) dx = 1; vis.flora.fall(t, dx, dz, burn); world.fx?.clearHoles?.(t.x, t.z, t.r + .4); nav.refresh(t.x, t.z, 6); world.audio?.play('tree_fall', { x: t.x, y: t.y + 2, z: t.z }, { vol: Math.min(1, t.h / 16) });
    if (t.r > .14) later(1.5, () => { const len = t.h * .6, r = t.r * .8, x = t.x + dx * len * .5, z = t.z + dz * len * .5; t.log = addLog(x, z, Math.atan2(-dz, dx), len, r, t); nav.refresh(x, z, len / 2 + 2); world.fx?.dust?.({ x: t.x + dx * t.h * .6, y: map.height(t.x + dx * t.h * .6, t.z + dz * t.h * .6), z: t.z + dz * t.h * .6 }, { x: dx, y: .2, z: dz }, 1.4, world.surface(x, z)); });
  }
  function killProp(p, dx, dz, power) {
    if (!p.alive) return; p.alive = false; for (const s of p.solids) solids.remove(s); p.solids.length = 0; vis.props.breakProp(p, dx, dz, power); nav.refresh(p.x, p.z, 5);
    const pos = { x: p.x, y: p.y + .6, z: p.z }; if (p.def.boom) later(.05 + Math.random() * .3, () => { world.fx?.explosion?.(p.def.boom > 6 ? 'vehicle' : 'heat', pos, p.def.boom > 6 ? 2.2 : 1.1); world.audio?.play(p.def.boom > 6 ? 'expl_big' : 'expl_med', pos); world.blast(pos.x, pos.y, pos.z, p.def.boom > 6 ? 15 : 5, p.def.boom); if (world.onHazard) world.onHazard(pos, p.def.boom > 6 ? 15 : 5, p.def.boom); });
  }
  function hurtBuilding(b, dmg, x, y, z) { // the general condition; the visible holes come from fracture.js
    if (!b.alive) return; b.hp -= dmg; if (b.keep) b.hp = Math.max(b.hp, b.maxHp * .36); /* the headquarters has its own health */ const f = b.hp / b.maxHp; b.stage = f <= 0 ? 3 : f < .35 ? 2 : f < .7 ? 1 : 0; if (f > 0) return;
    b.alive = false; b.hp = 0; b.posts.length = 0; world.audio?.play('building_collapse', { x: b.x, y: b.y + 2, z: b.z }, { vol: 1 }); world.cam?.shake?.({ x: b.x, y: b.y, z: b.z }, 1.1);
    if (b.kind === 'tower') { b.solids.splice(0).forEach(s => solids.remove(s)); b.platforms.splice(0).forEach(p => solids.removePlatform(p)); vis.props.topple(b, b.x - x, b.z - z); nav.refresh(b.x, b.z, b.r + 3); } else { vis.props.frac.collapse(b, { x, y, z }); world.collapsed?.(b); }
  }
  world.structureLost = b => (b.keep = false, hurtBuilding(b, 1e9, b.frac?.last?.x ?? b.x, b.y + 1, b.frac?.last?.z ?? b.z));
  /** what a blast does to walls depends on the weapon, read from its size: small and strong = shaped charge or arrow shot, medium = high explosive shell, large = artillery and bombs */
  function smash(b, x, y, z, radius, power, d) {
    if (b.kind === 'tower' || power < 1.2) return; const F = vis.props.frac, dir = Math.abs(last.x - x) + Math.abs(last.y - y) + Math.abs(last.z - z) < 1.2 && world.time - last.t < .2 ? { dx: last.dx, dy: last.dy, dz: last.dz } : { dx: null }; const kind = power >= 7 ? 'big' : radius < 2.7 && power >= 2.5 ? 'ap' : radius < 4.2 ? 'heat' : 'he', rh = (kind === 'big' ? .9 + .27 * power : kind === 'ap' ? .36 : kind === 'heat' ? .5 + .1 * power : .5 + .2 * power) * (.88 + Math.random() * .24); if (d > rh * 1.25) return; if (kind === 'big') dir.dx = null;
    F.hit(b, { x, y, z, ...dir, rh, kind, exit: kind === 'ap' ? .72 : kind === 'he' ? rh * .95 : 0 }); }
  // where there is fighting, the houses around are cut into pieces in advance, a little every frame
  let nearT = 0; const fight = (x, z) => { if (world.time - nearT < .4) return; nearT = world.time; if (MAP.strict) { let q = null, d = 40; for (const b of world.buildings) if (!b.frac && b.alive) { const e = Math.hypot(b.x - x, b.z - z) - b.r; if (e < d) { d = e; q = b; } } if (q) vis.props.frac.prepare(q); return; } for (const b of world.buildings) if (!b.frac && b.alive && Math.abs(b.x - x) < 75 && Math.abs(b.z - z) < 75) { vis.props.frac.prepare(b); break; } };
  const obb = (e, hx, hz, x, z) => { const c = Math.cos(e.yaw), s = Math.sin(e.yaw), dx = x - e.x, dz = z - e.z, u = Math.abs(dx * c - dz * s) - hx, v = Math.abs(dx * s + dz * c) - hz; return Math.hypot(Math.max(u, 0), Math.max(v, 0)); };
  let craterId = 1;
  world.blast = (x, y, z, radius, power) => { fight(x, z);
    const h = map.height(x, z), low = y - h, onDeck = solids.platform(x, z, y + 1) > h + .5; let navR = 0;
    // crater: only when it goes off near the ground, not on concrete or on a bridge
    if (power >= 2 && low < 1.2 + radius * .12 && h > -2.5 && !onDeck && world.surface(x, z) !== 'concrete' && !world.buildings.some(b => Math.abs(b.x - x) < 24 + (b.city ? b.r : 0) && Math.abs(b.z - z) < 24 + (b.city ? b.r : 0) && obb(b, b.w / 2, b.d / 2, x, z) < (power >= 18 ? 5 : power >= 8 ? 2.6 : 1.2))) {
      const r = power >= 18 ? 6.5 + power * .06 : power >= 8 ? 3.1 : 1.45, crowd = map.craters.filter(c => Math.hypot(c.x - x, c.z - z) < r * .8).length; if (map.craters.length < 400 && crowd < 3) { map.crater(x, z, r, r * (h < .3 ? .22 : .3) / (1 + crowd)); map.craters.push({ x, z, r, id: craterId++ }); navR = r * 1.6; } else map.burn(x, z, r * 1.6, .7);
    } else if (low < 1.5 && h > -.2 && !onDeck) map.burn(x, z, .8 + power * .35, .55);
    MAP.blast?.(world, x, y, z, radius, power); const hits = []; solids.near(x, z, radius * 1.3 + 2, s => { if (s.obj) hits.push(s.obj); }); dead.clear();
    for (const o of hits) { if (dead.has(o)) continue; dead.add(o);
      if (o.bush) { if (Math.hypot(o.bush.x - x, o.bush.z - z) < radius * .5 && power > 1.5 && low < 4) killBush(o.bush); continue; }
      if (o.type !== undefined && o.h && o.alive && TREEDEF[o.type]) { const d = Math.max(0, Math.hypot(o.x - x, o.z - z) - o.r), f = 1 - d / radius; if (f > 0 && y < o.y + o.h) { o.hp -= power * f * f * (d < 1.5 ? 2.4 : 1.1); if (o.hp <= 0) fell(o, o.x - x, o.z - z, power > 3 && Math.random() < .3); else if (power > 3) vis.flora.shake(o, f); } continue; }
      if (o.def && o.alive) { const d = Math.max(0, Math.hypot(o.x - x, o.z - z) - 1), f = 1 - d / radius; if (f > 0 && Math.abs(o.y - y) < radius + 3) { o.hp -= power * 14 * f; if (o.hp <= 0) killProp(o, (o.x - x), (o.z - z), power * f); else if (power > 3) vis.props.nudge?.(o, o.x - x, o.z - z, f); } continue; }
    }
    for (const b of world.buildings) if (b.alive && Math.abs(b.x - x) < 40 + radius && Math.abs(b.z - z) < 40 + radius) { const d = Math.hypot(obb(b, b.w / 2, b.d / 2, x, z), Math.max(0, y - (b.y + b.floors * b.fh + 1))); if (d < radius + (b.city ? 4 : 25) && power >= 1) vis.props.frac.prepare(b); if (d < radius) { smash(b, x, y, z, radius, power, d); hurtBuilding(b, power * 30 * (1 - d / radius) * (d < 1 ? 1.25 : 1), x, y, z); } } else if (!b.alive && b.frac && Math.hypot(b.x - x, b.z - z) < b.r + radius) smash(b, x, y, z, radius, power, 0);
    for (const b of world.bridges) { const d = Math.hypot(obb(b, b.w / 2, b.len / 2, x, z), Math.max(0, Math.abs(y - b.y) - 1)); if (d < radius * .7) { b.hp = Math.max(0, b.hp - power * 30 * (1 - d / (radius * .7))); b.last = { x, z }; if (b.hp <= 0 && b.alive) { b.alive = false; b.setSolid(false); nav.bridgeChanged(b); vis.props.bridgeFall(b, x, z); world.audio?.play('building_collapse', { x, y, z }, { vol: 1.2 }); } else if (b.alive) vis.props.bridgeState(b, x, z); } }
    if (navR) nav.refresh(x, z, navR);
    if (power > .6) { world.gust(x, y, z, radius * 1.9 + 3, Math.min(2.2, .7 + power * .12)); if (world.fx?.leaf) { let n = 0; solids.near(x, z, radius * 1.2, s => { const c = s.crown; if (!c || n > 24) return; for (let i = 0; i < 4; i++) { n++; const a = Math.random() * 6.28; world.fx.leaf(s.x + Math.cos(a) * c.r * .7, c.y0 + Math.random() * (c.y1 - c.y0), s.z + Math.sin(a) * c.r * .7, (s.x - x) * .5, (s.z - z) * .5); } }); } }
    if (power > 1.5) for (const b of world.buildings) if (b.alive && !b.noGlass && Math.hypot(b.x - x, b.z - z) < b.r + radius * 1.4) { b.noGlass = true; vis.props.glass(b); }
    if (y < 1.5 && h < -.3) vis.water.splash(x, z, radius * .5, power);
  };
  function killBush(b) { if (!b.alive) return; b.alive = false; solids.remove(b.solid); vis.flora.killBush(b); }
  // a tank that keeps pushing against a wall that is not concrete goes through it
  const ram = (x, z, r, dx, dz) => { const l = Math.hypot(dx, dz); if (l < 1e-4) return false; let did = false; dx /= l; dz /= l; for (const b of world.buildings) { if (Math.abs(b.x - x) > (b.city ? b.r + 4 : 24) || Math.abs(b.z - z) > (b.city ? b.r + 4 : 24) || b.mat === 'concrete' || b.kind === 'tower') continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), px = x - b.x, pz = z - b.z, u = px * c - pz * s, v = px * s + pz * c, cu = Math.max(-b.w / 2, Math.min(b.w / 2, u)), cv = Math.max(-b.d / 2, Math.min(b.d / 2, v)), ex = cu - u, ez = cv - v, d = Math.hypot(ex, ez); if (d > r + .7) continue; const hx = ex * c + ez * s, hz = -ex * s + ez * c; if (d > .05 && (hx * dx + hz * dz) / d < .75) continue; vis.props.frac.prepare(b); if (world.time - (b.ramL ?? -9) > .5) b.ramN = 0; b.ramL = world.time; if ((b.ramN = (b.ramN || 0) + 1) < 5) continue; b.ramN = 2; const q = world.height(x, z); vis.props.frac.hit(b, { x: x + dx * (d + .3), y: q + 1.2, z: z + dz * (d + .3), dx, dy: 0, dz, rh: 1.75, kind: 'ram' }); hurtBuilding(b, 40, x, q + 1, z); did = true; } return did; };
  world.crush = (x, z, r, dx, dz) => { let did = ram(x, z, r, dx, dz); const L = []; solids.near(x, z, r, s => { if (s.soft && s.obj) L.push(s); }); for (const s of L) { const d = Math.hypot(s.x - x, s.z - z); if (d > r + (s.t === 'box' ? s.hx * .7 : s.r)) continue; const o = s.obj; if (o.bush) { if (d < r * .9) { killBush(o.bush); did = true; } } else if (o.def) { killProp(o, dx, dz, 1); did = true; } else if (o.type !== undefined && o.alive && o.solid === s) did = true, fell(o, dx + (s.x - x) * .1, dz + (s.z - z) * .1, false); else if (o.log === s || o.len) { /* thin log: driven over */ } } return did; };
  world.breakOne = (k, o) => k === 1 ? killProp(o, Math.random() - .5, Math.random() - .5, 1) : killBush(o);
  // ------------------------------------------------------------------ wind from rotors, jets and blasts
  const wash = new Map(), gusts = []; let leafT = 0;
  world.wash = (id, x, y, z, radius, strength) => { let w = wash.get(id); if (!w) wash.set(id, w = { s: 0 }); w.x = x; w.y = y; w.z = z; w.r = radius; w.to = strength; w.t = world.time; };
  world.gust = (x, y, z, radius, strength) => { if (gusts.length < 12) gusts.push({ x, y, z, r: radius, s: strength, t: 0 }); };
  world.trample = (x, z, r, k = .5) => { if (map.height(x, z) > -.3) vis.water.trample(x, z, r, k); };
  const active = []; function winds(dt, camera) {
    active.length = 0; const c = camera.position; for (const [id, w] of wash) { if (world.time - w.t > .25) w.to = 0; w.s += (w.to - w.s) * Math.min(1, dt * 2.5); if (w.s < .01 && w.to === 0) { wash.delete(id); continue; } w.k = w.s; active.push(w); }
    for (let i = gusts.length - 1; i >= 0; i--) { const g = gusts[i]; g.t += dt; if (g.t > .9) { gusts.splice(i, 1); continue; } g.k = g.s * Math.sin(Math.min(1, g.t / .16) * Math.PI / 2) * Math.pow(1 - g.t / .9, 1.5); active.push(g); }
    if (active.length > 8) active.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z)); for (let i = 0; i < 8; i++) { const a = active[i], P = U.washP.value[i], S = U.washS.value[i]; if (a) { P.set(a.x, a.y, a.z, a.r); S.x = a.k; } else S.x = 0; }
    leafT -= dt; if (leafT < 0 && active.length && world.fx?.leaf) { leafT = .07; for (let i = 0; i < Math.min(6, active.length); i++) { const w = active[i]; if (w.k < .25 || Math.hypot(w.x - c.x, w.z - c.z) > 170) continue; const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * w.r * .8, x = w.x + Math.cos(a) * d, z = w.z + Math.sin(a) * d; let hit = null; solids.near(x, z, .5, s => { if (s.crown && (!hit || s.crown.y1 > hit.y1)) hit = s.crown; }); if (hit && hit.y1 > w.y - w.r * 1.6) for (let k = 0; k < 3; k++) world.fx.leaf(x + Math.random() * 2 - 1, hit.y0 + Math.random() * (hit.y1 - hit.y0), z + Math.random() * 2 - 1, Math.cos(a) * (3 + 6 * w.k), Math.sin(a) * (3 + 6 * w.k)); } } }
  // ------------------------------------------------------------------ what a bullet hit
  const PSURF = { hesco: 'sand', sandbag: 'sand', stonewall: 'stone', barrier: 'concrete', container: 'metal', barrel: 'metal', crate: 'wood', fence: 'wood', bollard: 'metal', hay: 'grass', grave: 'stone', rowboat: 'wood', wreck: 'metal', tank_fuel: 'metal', mast: 'metal', dish: 'metal', crane: 'metal' };
  world.hitSurface = h => { if (!h) return 'mud'; if (h.kind === 'water') return 'water'; const o = h.obj; if (h.kind === 'terrain' || !o) return world.surface(h.x, h.z, h.y + .3); if (h.kind === 'tree') return 'wood'; if (h.kind === 'rock') return MAP.rockAs || 'rock'; if (h.kind === 'bridge') return o.kind === 'wood' ? 'wood' : o.kind === 'concrete' ? 'concrete' : 'metal'; if (o.def) return PSURF[o.k] || o.def.surf || 'concrete'; if (o.mat) return o.mat; return 'metal'; };
  world.bulletHit = (h, cal = 7.6) => {
    if (!h) return null; fight(h.x, h.z); let s = world.hitSurface(h); if (s === 'plaster' && h.obj?.frac?.shown && !h.obj.frac.skinAt(h.x, h.y, h.z)) s = 'brick'; const pos = { x: h.x, y: h.y, z: h.z, hit: h.kind === 'terrain' ? null : h }, n = { x: h.nx, y: h.ny, z: h.nz }, o = h.obj, k = Math.pow(cal / 7.6, 1.3); world.fx?.impact(s, pos, n, cal);
    if (o && o.def && o.alive) { if (o.k === 'barrel' || o.k === 'tank_fuel') { o.hp -= .7 * k; if (!o.burning && o.hp < o.def.hp * .75) { o.burning = true; const f = world.fx?.fire(o.k === 'barrel' ? .45 : 1.3); if (f) f.pos = { x: h.x, y: h.y, z: h.z }; later(1.6 + Math.random() * 3.5, () => { f?.stop(); killProp(o, 0, 1, 6); }); } } else if (o.def.soft || o.k === 'sandbag') { o.hp -= .32 * k * (o.k === 'sandbag' ? .5 : 1); if (Math.random() < .3 * k) vis.props.losePiece(o, h); if (o.hp <= 0) killProp(o, -h.nx, -h.nz, 1); } else if (cal > 18) { o.hp -= .5 * k; if (o.hp <= 0) killProp(o, -h.nx, -h.nz, 1); } }
    else if (o && o.type !== undefined && o.h && o.alive && cal > 10) { o.hp -= .03 * k; if (o.hp <= 0) fell(o, -h.nx, -h.nz, false); } else if (o && o.walls && o.kind !== 'tower') { const F = vis.props.frac; if (cal > 18) { o.gunT = Math.min(5, (o.gunT ?? 5) + (world.time - (o.gunL ?? 0)) * 9); o.gunL = world.time; const hard = o.mat === 'concrete' ? .3 : o.mat === 'stone' ? .6 : 1; if (o.gunT >= 1 && Math.random() < hard) { o.gunT--; F.hit(o, { x: h.x, y: h.y, z: h.z, dx: h.dx ?? -h.nx, dy: h.dy ?? 0, dz: h.dz ?? -h.nz, rh: (.04 + cal * .0042) * (.75 + Math.random() * .6), kind: 'gun' }); } hurtBuilding(o, cal * .12, h.x, h.y, h.z); } else { o.shots = (o.shots || 0) + k; if (o.shots > 5) F.prepare(o); F.chip(o, h.x, h.y, h.z, .10 * k); } } else if (o && o.walls && cal > 18) hurtBuilding(o, cal * .35, h.x, h.y, h.z); return s; };
  world.trees = trees; world.props = props; world.rocks = rocks; world.fell = fell;
  /** "New game": the island as it was on the first day. Spread over several frames */
  const hp0 = new Map(); for (const o of [...trees, ...props]) hp0.set(o, o.hp); let napT = 0; const nap = () => performance.now() - napT < 9 ? null : turn().then(() => { napT = performance.now(); });
  world.reset = async () => {
    queue.length = 0; gusts.length = 0; wash.clear(); map.restore(); world.fx?.reset?.(); await nap();
    for (const t of trees) { if (t.log) { solids.remove(t.log); t.log = null; } t.hp = hp0.get(t); t.burn = 0; t.fallen = false; if (!t.alive) { t.alive = true; solids.add(t.solid); } } for (const b of bushes) if (!b.alive) { b.alive = true; solids.add(b.solid); } vis.flora.reset(); await nap();
    for (const p of props) { p.hp = hp0.get(p); p.burning = false; vis.props.resetProp(p); if (!p.alive) { p.alive = true; for (const q of p.solid0) p.solids.push(solids.add(q)); } } await nap();
    for (const b of world.buildings) { if (b.alive && b.hp >= b.maxHp && !b.noGlass && !vis.props.frac.touched(b)) { b.shots = 0; continue; } const broken = b.noGlass; for (const q of b.solids.splice(0)) solids.remove(q); for (const q of b.platforms.splice(0)) solids.removePlatform(q); vis.props.frac.drop(b); b.hp = b.maxHp; b.noGlass = false; b.shots = b.ramN = 0; b.gunT = undefined; b.city ? raiseCity(b, solids, map) : raise(b); vis.props.resetBuilding(b, broken); await nap(); }
    for (const b of world.bridges) { b.hp = b.maxHp; if (!b.alive) { b.alive = true; b.setSolid(true); } } vis.props.resetBridges(); for (const o of world.outposts) { o.owner = null; o.progress = 0; o.color = null; vis.props.flag(o, null, 0); } await nap();
    vis.extra?.reset?.(); if (!R || R.gpu?.soft) nav.build(); else { const most = Math.max(12, (R.drawMs || 0) * .7); await nav.rebuild(() => performance.now() - napT < most ? null : turn().then(() => { napT = performance.now(); })); } R.staticShadowDirty = true; R.cut = true; };
  /** connect the effect modules (main.js may also pass them through createFx) */
  world.link = o => Object.assign(world, o);
  world.update = (dt, camera) => { world.time += dt; winds(dt, camera); nav.tick(); if (queue.length) for (let i = queue.length - 1; i >= 0; i--) if (queue[i] && queue[i].t <= world.time) { const q = queue[i]; queue.splice(i, 1); q.fn(); } vis.terrain.update(dt, camera); vis.flora.update(dt, camera); vis.props.update(dt, camera); vis.water.update(dt, camera); vis.extra?.update(dt, camera); };
  onProgress(1, 'Ready'); return world;
}
