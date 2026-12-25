// vehicles.js: renderable tanks, trucks, aircraft and ships. One skinned mesh per vehicle (every moving part is a bone)
// plus, for tracked vehicles, one mesh of real track links running along the measured track path.
import * as T from 'three';
import * as MD from './models.js';
import { getBody, freeBody } from './bodies.js';
import { job, breathe } from './work.js';
import { clamp } from './rigmath.js';

const WOOD = ['#4f5636', '#2b3223', '#4d3f2b'], OLIVE = ['#4b5136', '#434a31', '#535939'], GREY = ['#777f83', '#646c71', '#858d90'], NAVY = ['#6f7a80', '#66727a', '#78838a'];
// Recognition marks. A ring is a painted band around the shape; a mark is a stencil (chevron, roundel, bars, number...)
// projected onto one side: 'L' left, 'R' right, 'T' top, 'F' front, 'B' back.
const box = (c, h, r, g = 1) => ({ g, c, h, r });
const ring = (z, h, y = 1, w = 9, t = 9) => box([0, y, z], [w, t, h]);
const FACE = { L: [0, Math.PI / 2, 0], R: [0, -Math.PI / 2, 0], T: [-Math.PI / 2, 0, 0], F: [0, 0, 0], B: [0, Math.PI, 0] };
const mark = (s, face, x, y, z, w, h = w, d = .3) => ({ g: 1, s: MD.MARK[s], c: [x, y, z], h: [w / 2, h / 2, d], r: FACE[face], o: 'XYZ' });
const sides = (s, x, y, z, w, h, d) => [mark(s, 'L', x, y, z, w, h, d), mark(s, 'R', -x, y, z, w, h, d)];
// look of each vehicle type: model file, recognition marks (model space, metres), camouflage palette for unpainted models, mud height
import { LOOKS as ALNLOOK } from './data-aliens.js';
import { LOOKS as MEDLOOKS } from './data-medieval.js';
import { LOOKS as WSTLOOK } from './data-wasteland.js';
export const VEH = {
  abrams: { gain: 1.47, bands: [...sides('chevron', 1.8, 1.04, .6, 1.35, .95, .4), ...sides('number', 1.55, 2.0, -1.45, 1.35, .6, .5), mark('tri', 'T', 0, 2.4, -2.6, 1.3, 1.2, .4), ring(-2.5, .14, 2.0, 1.9, .5), ring(4.1, .16, 1.88, .5, .5)], dirtH: 1.7, tracks: 1 },
  merkava: { gain: 1.65, bands: [...sides('bars', 2.4, 1.45, .95, 1.25, .75, .3), ...sides('chevron', 1.8, 2.62, -1.4, 1.2, .75, .9), mark('roundel', 'T', 0, 3.25, -2.7, 1.3, 1.3, .5), ring(3.5, .16, 2.6, .5, .5)], dirtH: 1.8, tracks: 1 },
  btr: { gain: 2.24, bands: [...sides('number', 1.35, 1.62, -1.35, 1.25, .56, .4), ...sides('slab', 1.3, 1.62, .35, .3, .5, .4), mark('chevron', 'T', 0, 2.25, -2.5, 1.1, .9, .4), ring(.62, .1, 2.35, 1, .3)], dirtH: 1.95 },
  t90: { gain: 1.18, palette: ['#5c6445', '#3a4130', '#6d6248'], camoScale: .12, bands: [...sides('roundel', 1.75, 1.0, .9, .8, .8, .3), ...sides('number', 1.2, 1.75, -.5, 1.1, .5, .6), mark('chevron', 'T', 0, 2.2, -1.1, 1.3, 1.1, .5), ring(3.6, .16, 1.75, .5, .4)], dirtH: 1.5, tracks: 1 },
  cv90: { gain: 1.18, palette: ['#626a4a', '#565e42', '#6a7150'], camoScale: .1, bands: [...sides('bars', 1.5, 1.15, .6, 1.2, .7, .4), ...sides('number', 1.3, 1.95, -.6, 1.1, .45, .6), mark('tri', 'T', 0, 2.4, -1.2, 1.2, 1.1, .5), ring(2.4, .12, 1.8, .4, .4)], dirtH: 1.5, tracks: 1 },
  matv: { gain: 1.18, palette: ['#6f6a52', '#5f5b46', '#7a7359'], camoScale: .09, bands: [...sides('chevron', 1.2, 1.55, .35, .85, .7, .4), mark('chevron', 'T', 0, 1.7, 2.1, 1.1, 1, .5), ...sides('number', 1.2, 1.75, -1.6, .8, .4, .5)], dirtH: 2.4 },
  gepard: { gain: 1.18, palette: ['#5a6347', '#39422f', '#5e5440'], camoScale: .11, bands: [...sides('bars', 1.7, 1.25, .6, 1.2, .55, .3), ...sides('roundel', 1.0, 2.35, -.7, .7, .7, .5), mark('roundel', 'T', 0, 2.95, -.5, 1, 1, .3)], dirtH: 1.5, tracks: 1 },
  howitzer: { gain: 1.12, bands: [...sides('chevron', 1.45, 1.35, 1.2, .95, .55, .3), ...sides('number', 1.3, 2.3, -1.6, 1.2, .55, .6), mark('tri', 'T', 0, 2.75, -1.6, 1.2, 1.1, .4)], palette: null, dirtH: 1.3, tracks: 1 },
  himars: { panel: 0.9, gain: 1.18, palette: ['#5f6349', '#4c5140', '#6b6a50'], camoScale: .08, bands: [...sides('bars', 1.2, 1.6, 2.3, .9, .5, .4), ...sides('number', 1.1, 1.9, -1.6, 1.3, .5, .5), mark('chevron', 'T', 0, 2.4, 2.4, 1.1, .9, .5)], dirtH: 2.0 },
  sam: { gain: 1.18, palette: ['#5d6547', '#3b4431', '#6b5f47'], camoScale: .14, bands: [...sides('chevron', 1.1, 1.05, .5, .8, .6, .35), mark('tri', 'T', 0, 1.5, 1.7, 1, .8, .7), ...sides('number', 1.1, 1.1, -1.4, .9, .42, .35)], dirtH: 1.7 },
  apache: { panel: 0.75, gain: 1.30, bands: [ring(-5.6, .3, 2, 1, 2), ...sides('number', .7, 2.3, -3.3, 1.1, .5, .5), ...sides('chevron', .9, 1.55, 1.2, .8, .6, .5)], dirtH: .6, dirt: .5 },
  hind: { gain: 1.59, bands: [ring(-6.4, .32, 2.6, 1, 2), ...sides('roundel', 1.1, 2.3, -.6, .95, .95, .6), ...sides('number', .8, 2.6, -3.6, 1.15, .55, .6)], dirtH: .7, dirt: .5 },
  blackhawk: { panel: 0.8, gain: 1.36, bands: [ring(-5.0, .32, 2.4, 1.1, 2), ...sides('number', .9, 2.3, -2.6, 1.2, .55, .6), ...sides('chevron', 1.1, 1.5, .4, .95, .7, .4), mark('tri', 'T', 0, 2.9, -1.5, 1.2, 1.1, .5)], dirtH: .7, dirt: .5 },
  chinook: { panel: 1.0, gain: 2.24, bands: [ring(-3.6, .35, 2.4, 2.4, 2.2), ...sides('number', 1.7, 2.6, 1.8, 1.7, .8, .6), ...sides('chevron', 1.7, 2.5, 4.4, 1.0, .8, .6)], dirtH: .8, dirt: .5 },
  f22: { panel: 1.15, gain: 1.18, bands: [...sides('slab', 3.0, 3.0, -5.6, 1.7, .32, 1.6), mark('roundel', 'T', 4.3, .6, -2.6, 1.6, 1.6, 1), mark('roundel', 'T', -4.3, .6, -2.6, 1.6, 1.6, 1), ...sides('chevron', .9, .2, 4.4, 1.0, .7, .5)], dirtH: -9, dirt: .25, detailAmp: .12 },
  su35: { panel: 1.0, gain: 1.18, bands: [...sides('slab', 2.3, 3.4, -7.2, 2.2, .4, .7), mark('roundel', 'T', 4.8, .3, -2.8, 1.7, 1.7, 1), mark('roundel', 'T', -4.8, .3, -2.8, 1.7, 1.7, 1), ...sides('number', .7, .3, 5.4, 1.4, .65, .6)], dirtH: -9, dirt: .25, detailAmp: .12 },
  a10: { panel: 0.85, gain: 1.18, palette: ['#7d858a', '#6c7479', '#8b9397'], camoScale: .06, bands: [...sides('slab', 2.75, 1.9, -6.4, 1.6, .4, .6), mark('roundel', 'T', 5.6, .3, .1, 1.5, 1.5, 1), mark('roundel', 'T', -5.6, .3, .1, 1.5, 1.5, 1), ...sides('number', .8, .1, 3.6, 1.5, .65, .6), ring(7.0, .12, 0, 1, 1)], dirtH: -9, dirt: .3, detailAmp: .18 },
  reaper: { panel: 0.7, gain: 1.18, bands: [box([8.2, .4, 0], [.35, 1, 2]), box([-8.2, .4, 0], [.35, 1, 2]), mark('roundel', 'T', 4.6, .3, 0, .7, .7, 1), mark('roundel', 'T', -4.6, .3, 0, .7, .7, 1), ring(-2.6, .16, .4, .8, 1)], dirtH: -9, dirt: .2, detailAmp: .1 },
  destroyer: { panel: 2.3, gain: 1.18, palette: ['#8b959b', '#868f95', '#90999e'], camoScale: .02, bands: [ring(-15.6, 1.1, 11.4, 2.6, .55), { ...mark('number', 'L', 5.4, 4.2, 38, 5.6, 2.7, 3.5) }, { ...mark('number', 'R', -5.4, 4.2, 38, 5.6, 2.7, 3.5) }, { g: .6, c: [0, 8, -52], h: [3, 6, 5], r: [0, 0, 0] }, ...sides('slab', 5.8, 5.6, -22, 5.5, 1.1, 3), mark('roundel', 'T', 0, 4.7, -39, 8, 8, .6)], dirtH: 1.2, dirt: .7, detailScale: .22, detailAmp: .12 },
  submarine: { panel: 1.7, gain: 1.18, bands: [ring(1.4, 2.6, 4.75, 1.4, .4), ...sides('number', .7, 3.4, 1.3, 2.6, 1.2, .8), { g: 1, c: [0, 1, 21], h: [2.2, 1.6, .35], r: [0, 0, 0] }], dirtH: -9, dirt: .3, detailScale: .3, detailAmp: .14 },
  gunboat: { panel: 1.3, gain: 1.18, palette: ['#868f92', '#7a8386', '#8f979a'], camoScale: .05, bands: [...sides('number', 3, 1.05, 8.4, 2.4, 1.15, 1.6), ...sides('slab', 2.95, 1.35, -7.5, 3.2, .5, .6), { g: 1, c: [0, 5.3, -4.4], h: [2.2, .22, 1.3], r: [0, 0, 0] }, mark('tri', 'T', 0, 5.95, .1, 2, 2, .3), { g: .6, c: [0, 10.5, -2], h: [2, 3, 3], r: [0, 0, 0] }], dirtH: .5, dirt: .8, detailScale: .4, detailAmp: .15 },
  rhib: { gain: 1.42, bands: [...sides('slab', 1.25, .3, -.8, 1.7, .42, .45), ring(2.7, .12, .3, 1.7, 1)], seats: [{ x: 0, y: .05, z: -1.55, pose: 'drive', k: 'crew' }, { x: .02, y: .14, z: .42 }, { x: .02, y: .14, z: 1.42 }, { x: .82, y: .14, z: -.35, yaw: -1.35 }, { x: -.82, y: .14, z: -.35, yaw: 1.35 }], dirtH: -9, dirt: .3, detailScale: 1.5, detailAmp: .12 },
  // near future: matt ceramic plates and gunmetal, painted in the picture itself; the team shows on discs and plates and as stencils
  strider: { gain: 1.8, bands: [...sides('chevron', 1.42, 5.35, 2.2, 1.0, .75, .5), ...sides('number', 1.42, 5.35, -1.6, 1.5, .7, .5), mark('tri', 'T', 0, 6.4, -2.3, 1.5, 1.4, .5), mark('slab', 'F', 0, 5.95, 3.1, 1.5, .16, .6)], dirtH: 2.4, detailScale: .6 },
  hound: { gain: 2, bands: [mark('slab', 'T', 0, 1.2, .55, .3, .5, .3)], dirtH: .75, detailScale: 1.6 },
  sentinel: { gain: 1.4, bands: [mark('bars', 'T', 0, 3.6, -.9, .9, .7, .9), ring(1.32, .05, 3.1, 1.2, .9)], dirtH: 1.1, detailScale: 1 },
  glider: { gain: 1.2, panel: .8, bands: [...sides('chevron', 2.5, 1.85, -.8, 1.0, .75, .5), ...sides('number', 1.35, 2.9, -.9, 1.2, .5, .5), mark('roundel', 'T', 0, 3.3, -1.5, .9, .9, .5), ring(2.35, .09, 1.6, 3, .9)], dirtH: 1.3, detailScale: .8 },
  juggernaut: { gain: 1.25, bands: [...sides('chevron', 1.75, 4.75, -.1, .9, .7, .5), mark('slab', 'F', 0, 5.0, 2.2, .7, .14, .6)], dirtH: 1.9, detailScale: .8 },
  manta: { gain: 1.2, bands: [mark('roundel', 'T', 0, 1.1, -1.6, 1.5, 1.5, .5), mark('slab', 'T', 3.0, .9, -2.2, .5, 1.8, .5), mark('slab', 'T', -3.0, .9, -2.2, .5, 1.8, .5), ...sides('number', 1.1, .2, 1.6, 1.7, .6, .8)], dirtH: -9, dirt: .3, detailScale: .8, detailAmp: .14 },
  citadel: { gain: 1.5, bands: [...sides('chevron', 4.3, 15.9, 5.4, 2.6, 2, .8), ...sides('number', 4.3, 15.9, -9, 3.4, 1.6, .8), mark('tri', 'T', 0, 28.8, -9, 3, 2.8, 1), mark('slab', 'F', 0, 16.6, 7.4, 3.6, .5, .8)], dirtH: 7, detailScale: .35, panel: 1.6 },
  halo: { gain: 1.25, panel: 1.0, bands: [{ g: 1, c: [0, .2, 9.6], h: [1.3, 1.3, .16], r: [0, 0, 0] }, ...sides('number', 7.9, .2, 0, 2.2, .9, 1.2)], dirtH: -9, dirt: .5, detailScale: .5, detailAmp: .2 },
  fpv: { gain: 1.18, bands: [{ g: 1, c: [0, 0, .32], h: [.2, .2, .025], r: [0, 0, 0] }, { g: 0, c: [0, .05, -.1], h: [.6, .5, .035], r: [0, 0, 0] }], dirtH: -9, dirt: 0, detailScale: 6, detailAmp: .1 },
};
Object.assign(VEH, ALNLOOK, MEDLOOKS, WSTLOOK); /** models that are only fetched when somebody wants to see them */
export const LAZY = new Set([...Object.keys(ALNLOOK), ...Object.keys(MEDLOOKS), ...Object.keys(WSTLOOK)]);
export const setVeh = o => Object.assign(VEH, o);
const rnd = s => () => { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; };
export const LOADOUTS = 3;

const types = new Map(); let stowPlan = null;
export const vehicleReady = name => types.get(name)?.t || null;
/** loads a vehicle type once: model file + stowage + track links become one vertex buffer, a load-out is an index buffer */
export function loadVehicle(name) {
  let e = types.get(name); if (!e) { types.set(name, e = { t: null, p: null }); e.p = job(() => build(name)).then(t => e.t = t); e.p.catch(() => types.delete(name)); } return e.p;
}
async function build(name) {
  await MD.initMaterials(); const V = VEH[name], [bin0, S] = await Promise.all([MD.loadBin(V.bin || name), MD.loadBin('stow')]), bin = bin0; stowPlan = stowPlan || await (await fetch(new URL('../assets/units/stow.json', import.meta.url))).json(); await breathe(true);
  const m = bin.meta, b = m.box, r = Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]) / 2 * 1.08, cy = (b[0][1] + b[1][1]) / 2, parts = [...m.parts], ix = Object.fromEntries(parts.map((p, i) => [p.n, i])), G = bin.geo, V0 = G.position.count;
  const items = (stowPlan[name]?.items || []).map(q => ({ ...q })), grp = S.meta.groups; let add = 0; const map = new Map();
  for (const it of items) { map.clear(); it.v0 = V0 + add; it.r = grp[it.k].map(li => { const [s0, c] = S.lods[li], o = new Uint32Array(c); for (let i = 0; i < c; i++) { const a = S.index[s0 + i]; let j = map.get(a); if (j === undefined) map.set(a, j = it.v0 + map.size); o[i] = j; } return o; }); it.v = Uint32Array.from(map.keys()); add += it.v.length; await breathe(); }
  const tr = m.tracks ? trackData(m.tracks) : null, T0 = V0 + add, N = T0 + (tr ? tr.n : 0); await breathe();
  const grow = (k, sz, Ty) => { const a = new Ty(N * sz); a.set(G[k].array); return a; }, pos = grow('position', 3, Float32Array); await breathe(); const nor = grow('normal', 4, Int8Array), uv = grow('uv', 2, Uint16Array), col = grow('aCol', 4, Uint8Array), mat = grow('aMat', 4, Uint8Array), si = grow('skinIndex', 4, Uint8Array), sw = grow('skinWeight', 4, Uint8Array); await breathe();
  const SP = S.geo.position.array, SN = S.geo.normal.array, SC = S.geo.aCol.array, SM = S.geo.aMat.array, nb = parts.length;
  for (let i = 0; i < items.length; i++) { const it = items[i], e = it.m, bone = nb + i; parts.push({ n: 's' + i, p: it.pi, at: [e[12], e[13], e[14]], kind: 'stow', piece: it.k, on: it.on });
    for (let k = 0; k < it.v.length; k++) { const a = it.v[k], j = it.v0 + k, x = SP[a * 3], y = SP[a * 3 + 1], z = SP[a * 3 + 2], p = SN[a * 4], q = SN[a * 4 + 1], w = SN[a * 4 + 2]; pos[j * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[j * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[j * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; nor[j * 4] = e[0] * p + e[4] * q + e[8] * w; nor[j * 4 + 1] = e[1] * p + e[5] * q + e[9] * w; nor[j * 4 + 2] = e[2] * p + e[6] * q + e[10] * w; for (let c = 0; c < 4; c++) { col[j * 4 + c] = SC[a * 4 + c]; mat[j * 4 + c] = SM[a * 4 + c]; } si[j * 4] = bone; sw[j * 4] = 255; } it.v = null; await breathe(); }
  const geo = {}, B = (a, s, nm) => { const q = new T.BufferAttribute(a, s, nm); q.onUpload(drop); return q; };
  const susp = []; if (tr) { const L = parts.length; parts.push({ n: 'trkL', p: 0, at: [0, 0, 0] }, { n: 'trkR', p: 0, at: [0, 0, 0] }); pos.set(tr.P, T0 * 3); nor.set(tr.N, T0 * 4); const trk = new Int8Array(N * 4); trk.set(tr.D, T0 * 4);
    // the lower run of the track hangs on the road wheels: every road wheel gets a bone that only goes up and down
    const wh = m.parts.map((p, i) => ({ i, p })).filter(q => q.p.kind === 'wheel'), lowest = Math.min(...wh.map(q => q.p.at[1] - q.p.r)), run = [1, -1].map(sd => wh.filter(q => q.p.side === sd && q.p.at[1] - q.p.r < lowest + .09).sort((a, b) => a.p.at[2] - b.p.at[2]).map(q => { susp.push({ part: parts.length, wheel: q.i, side: sd }); parts.push({ n: 'su' + q.i, p: 0, at: [0, 0, 0] }); return { z: q.p.at[2], y: q.p.at[1], b: parts.length - 1 }; }));
    for (let i = 0; i < tr.n; i++) { const j = (T0 + i) * 4, left = tr.D[i * 4 + 3] > 0, q = run[left ? 0 : 1], y = tr.P[i * 3 + 1], z = tr.P[i * 3 + 2]; col.set(tr.C.subarray(i * 4, i * 4 + 4), j); mat[j] = 184; mat[j + 1] = 140; mat[j + 3] = 38; si[j] = left ? L : L + 1; sw[j] = 255; if (q.length > 1) { let k = 0; while (k < q.length - 2 && z > q[k + 1].z) k++; const A = q[k], E = q[k + 1], t = clamp((z - A.z) / (E.z - A.z), 0, 1), out = Math.max(A.z - z, z - E.z, 0), f = clamp((A.y + .12 - y) / .22, 0, 1) * clamp(1 - out / 1.1, 0, 1), a = Math.round(255 * f * (1 - t)), e = Math.round(255 * f * t); si[j + 1] = A.b; si[j + 2] = E.b; sw[j + 1] = a; sw[j + 2] = e; sw[j] = 255 - a - e; } }
    geo.aTrk = B(trk, 4, true); await breathe(); }
  Object.assign(geo, { position: B(pos, 3), normal: B(nor, 4, true), uv: B(uv, 2, true), aCol: B(col, 4, true), aMat: B(mat, 4, true), skinIndex: B(si, 4), skinWeight: B(sw, 4, true) });
  const Ix = N > 65535 ? Uint32Array : Uint16Array, slots = stowPlan[name]?.slots || 0, loads = [];
  for (let li = 0; li < (items.length ? LOADOUTS : 1); li++) { const q = rnd(li * 7919 + name.charCodeAt(1) * 101 + 3), on = [], kinds = new Set(), full = [1.3, .8, 1.1][li];
    for (let sl = 0; sl < slots; sl++) { const c = []; items.forEach((it, i) => { if (it.si === sl && it.k !== 'pennant') c.push([it, i]); }); if (!c.length || q() > c[0][0].p * full) continue; const free = c.filter(([it]) => !kinds.has(it.k)), P = free.length ? free : c, pick = P[Math.floor(q() * P.length)]; on.push(pick[1]); if (pick[0].k !== 'whip') kinds.add(pick[0].k); else if (q() < .6) on.push(pick[1] + 1); }
    const lods = []; let tot = 0; bin.lods.forEach((x, l) => { const n = x[1] + on.reduce((a, i) => a + items[i].r[Math.min(l, 2)].length, 0) + (tr ? tr.I[l].length : 0); lods.push([tot, n]); tot += n; }); const idx = new Ix(tot);
    bin.lods.forEach((x, l) => { let o = lods[l][0]; idx.set(bin.index.subarray(x[0], x[0] + x[1]), o); o += x[1]; for (const i of on) { const a = items[i].r[Math.min(l, 2)]; idx.set(a, o); o += a.length; } if (tr) { const a = tr.I[l]; for (let i = 0; i < a.length; i++) idx[o + i] = a[i] + T0; } });
    const g = MD.geometry({ geo }, B(idx, 1), lods, m.copies ? 16 : r, cy); g.userData.on = on.map(i => nb + i); loads.push(g); await breathe(); }
  const L = MD.look({ tex: bin.tex, bands: V.bands || [], palette: V.palette || null, camoScale: V.camoScale || .13, dirtH: V.dirtH ?? 1.2, dirt: V.dirt ?? 1, detailScale: V.detailScale || .8, tint: V.tint, detailAmp: V.detailAmp ?? .3, bandWear: V.wear ?? 1, gain: V.gain ?? 1, panel: V.panel || 0, gloss: V.gloss || 0, cloth: V.cloth || 0, splat: clamp(1.1 / Math.pow(r / 4.5, .8), .3, 3) });
  const discs = (m.discs || []).map(d => { const i = ix[d.part], ax = d.axis || parts[i].axis; return { i, geo: new T.CircleGeometry(d.r, 32), at: new T.Matrix4().makeTranslation(...d.at).multiply(new T.Matrix4().makeRotationX(d.tilt || 0)).multiply(ax === 'z' ? new T.Matrix4() : new T.Matrix4().makeRotationX(-Math.PI / 2)) }; });
  const t = { name, parts, meta: m, box: b, radius: r, look: V, dressing: L, ix: Object.fromEntries(parts.map((p, i) => [p.n, i])), loads, discs, track: tr ? { pitch: tr.pitch, susp } : null };
  if (upload) await upload([...Object.values(bin.tex)], [...loads, ...discs.map(d => d.geo)]); return t;
}
function drop() { this.array = null; } // the graphics card has its own copy
let upload = null; export const setUploader = f => { upload = f; };

// ---- track links. Every link sits at a point of the closed path and knows the way to the next link (aTrk), so the shader
// can run the whole track by a fraction of a link.
function trackData(tr) {
  const path = tr.path, seg = []; let len = 0; for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push([a, b, l, len]); len += l; }
  const links = Math.round(len / .17), pitch = len / links, at = s => { s = ((s % len) + len) % len; for (const [a, b, l, o] of seg) if (s <= o + l + 1e-6) { const t = (s - o) / l; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } return seg[0][0]; };
  const fr = new Float32Array((links + 1) * 6); for (let i = 0; i <= links; i++) { const s = i * pitch, p = at(s - pitch * .42), q = at(s + pitch * .42), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, tz = (q[0] - p[0]) / l, ty = (q[1] - p[1]) / l; fr.set([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, tz, ty, ty, -tz], i * 6); } // z y | along z,y | outward z,y
  const W = tr.w, B0 = [[-W / 2, W / 2, -.02, .022, -.46, .46, .055], [-W * .47, -W * .06, .02, .05, -.36, .30, .02], [W * .06, W * .47, .02, .05, -.36, .30, .02], [-.045, .045, -.10, -.02, -.22, .22, .05], [-W / 2 - .012, -W / 2 + .05, -.03, .03, -.5, .5, .04], [W / 2 - .05, W / 2 + .012, -.03, .03, -.5, .5, .04]], B1 = [[-W / 2, W / 2, -.02, .045, -.46, .46, .035]], fars = Math.round(links / 4), B2 = [[-W / 2, W / 2, -.02, .04, -.52, .52, .035]];
  const n = 2 * 24 * (links * 7 + fars), P = new Float32Array(n * 3), N = new Int8Array(n * 4), D = new Int8Array(n * 4), C = new Uint8Array(n * 4), I = [[], [], []]; let v = 0;
  const faces = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]], q = [0, 0, 0], d = [0, 0, 0];
  const put = (b, x0, f, o, f1, o1, stretch, side, out) => { const c = b[6]; for (const [ax, sg] of faces) { const u = (ax + 1) % 3, w = (ax + 2) % 3, base = v; for (let k = 0; k < 4; k++) { q[ax] = b[ax * 2 + (sg > 0 ? 1 : 0)]; q[u] = b[u * 2 + (k === 1 || k === 2 ? 1 : 0)]; q[w] = b[w * 2 + (k > 1 ? 1 : 0)]; d[0] = d[1] = d[2] = 0; d[ax] = sg; const t = q[2] * stretch, x = x0 + q[0], y = f[o + 1] + f[o + 5] * q[1] + f[o + 3] * t, z = f[o] + f[o + 4] * q[1] + f[o + 2] * t; P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; N[v * 4] = d[0] * 127; N[v * 4 + 1] = (f[o + 5] * d[1] + f[o + 3] * d[2]) * 127; N[v * 4 + 2] = (f[o + 4] * d[1] + f[o + 2] * d[2]) * 127; if (f1) { D[v * 4 + 1] = (f1[o1 + 1] + f1[o1 + 5] * q[1] + f1[o1 + 3] * t - y) / .2 * 127; D[v * 4 + 2] = (f1[o1] + f1[o1 + 4] * q[1] + f1[o1 + 2] * t - z) / .2 * 127; } D[v * 4 + 3] = side * 127; C[v * 4] = Math.sqrt(c) * 255; C[v * 4 + 1] = Math.sqrt(c * .93) * 255; C[v * 4 + 2] = Math.sqrt(c * .85) * 255; C[v * 4 + 3] = 255; v++; } if (sg > 0) out.push(base, base + 1, base + 2, base, base + 2, base + 3); else out.push(base, base + 2, base + 1, base, base + 3, base + 2); } };
  for (const side of [1, -1]) { for (let i = 0; i < links; i++) { for (const b of B0) put(b, tr.x * side, fr, i * 6, fr, i * 6 + 6, pitch, side, I[0]); for (const b of B1) put(b, tr.x * side, fr, i * 6, fr, i * 6 + 6, pitch, side, I[1]); }
    for (let i = 0; i < fars; i++) { const k = links / fars * pitch, g = at(i * k), e = at((i + 1) * k), l = Math.hypot(e[0] - g[0], e[1] - g[1]) || 1, tz = (e[0] - g[0]) / l, ty = (e[1] - g[1]) / l; put(B2[0], tr.x * side, [(g[0] + e[0]) / 2, (g[1] + e[1]) / 2, tz, ty, ty, -tz], 0, null, 0, l, side, I[2]); } }
  return { n: v, P, N, D, C, I, pitch };
}
let discMat = null;
// spinning blades: a faint streaked disc on top of the (slowed) blades, so they never strobe
export function disc() {
  if (discMat) return discMat; const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), im = g.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x - S / 2 + .5) / (S / 2), v = (y - S / 2 + .5) / (S / 2), r = Math.hypot(u, v), a = Math.atan2(v, u), k = r > .985 || r < .06 ? 0 : (.30 + .20 * Math.pow(.5 + .5 * Math.cos(a * 4 + r * .6), 3)) * (r > .93 ? 1.35 : 1) * (1 - .35 * r); const i = (y * S + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = k * 255; } g.putImageData(im, 0, 0);
  const t = new T.CanvasTexture(c); return discMat = new T.MeshStandardMaterial({ map: t, color: '#1b1c1d', roughness: .55, transparent: true, depthWrite: false, side: T.DoubleSide, opacity: .55 });
}

const m1 = new T.Matrix4(), m2 = new T.Matrix4(), q1 = new T.Quaternion(), e1 = new T.Euler(), v1 = new T.Vector3(), one = new T.Vector3(1, 1, 1);
const sclV = one.clone();
export class Vehicle {
  constructor(type, teamColor, seed = Math.random(), ghost = false) {
    this.type = type; const o = this.body = getBody(ghost ? 'ghostV' : 'veh'); this.mat = MD.dress(o.mat, type.dressing); this.mesh = o.mesh; this.U = this.mat.userData.u; this.U.uTeam.value.copy(teamColor); this.glowK = VEH[type.name]?.glow || 0; if (this.glowK) this.lit(1); const geo = type.loads[Math.floor(seed * 97.3) % type.loads.length]; this.stow = geo.userData.on || []; this.mesh.geometry = geo; this.mesh.boundingSphere = geo.boundingSphere; this.mesh.boundingBox = geo.boundingBox; this.mesh.lod = 0; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.visible = true;
    this.group = new T.Group(); this.group.matrixAutoUpdate = false; this.group.add(this.mesh); this.lost_ = 0;
    // pose: per part yaw/pitch/roll and offset; filled by the simulation
    this.P = type.parts.map(p => ({ yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0, hide: false, free: null, m: new T.Matrix4() })); this.vary(seed);
    this.discs = type.discs.map(d => { const m = new T.Mesh(d.geo, disc()); m.matrixAutoUpdate = false; m.castShadow = false; m.renderOrder = 3; m.userData = { i: d.i, at: d.at }; this.group.add(m); return m; });
    this.sync();
  }
  free() { this.group.remove(this.mesh); freeBody(this.body); }
  set lost(k) { if (k === this.lost_) return; this.lost_ = k; const L = this.part('trkL'), R = this.part('trkR'); if (L) { L.hide = !!(k & 1); R.hide = !!(k & 2); for (const q of this.type.track.susp) this.P[q.part].hide = q.side > 0 ? L.hide : R.hide; } }
  get lost() { return this.lost_; }
  // no two vehicles leave the depot alike: paint tone, age, rust, dirt, how fresh the markings are
  vary(seed) {
    const r = rnd(Math.floor(seed * 1e6) + 17), u = this.U, L = this.type.look, ground = (L.dirtH ?? 1.2) > 0; for (let i = 0; i < 3; i++) r(); const b = .87 + r() * .24, w = (r() - .5) * .11; u.uVar.value.setRGB(b * (1 + w), b * (1 + w * .15), b * (1 - w)); const age = this.age = Math.pow(r(), 1.35); const sea = (L.panel || 0) > 1.2; u.uAge.value = ground ? .3 + .7 * age : sea ? .45 + .4 * age : .22 + age * .5; u.uSeed.value = r() * 10; u.uNum.value = 11 + Math.floor(r() * 88);
    u.uBandWear.value *= .45 + .85 * age + r() * .25; u.uDirt.value = u.uDirt.value * (.85 + r() * .5) + (ground ? 0 : .25); u.uMud.value.set(ground ? .40 + r() * .28 : 0, ground ? r() * .25 : 0, ground ? .42 + r() * .4 : sea ? .2 + r() * .2 : .38 + r() * .3, Math.max(.4, (L.dirtH ?? 1)) * (1.15 + r() * .4)); if (sea) u.uWet.value.set(.9, .35, 0); for (const i of this.stow) if (this.type.parts[i].on === undefined && r() < .24) { this.P[i].hide = true; if (this.stow.includes(i + 1) && this.type.parts[i + 1]?.on !== undefined) this.P[i + 1].hide = true; } const m = this.type.meta.muzzle; if (m) u.uMuz.value.set(m[0], m[1], m[2], (ground ? .25 : .45) + r() * .3);
  }
  part(n) { const i = this.type.ix[n]; return i === undefined ? null : this.P[i]; }
  set lod(l) { this.mesh.lod = l; }
  scroll(l, r) { if (!this.type.track) return; const p = this.type.track.pitch; this.U.uScroll.value.set(((-l / p) % 1 + 1) % 1, ((-r / p) % 1 + 1) % 1); }
  burn(k) { this.U.uBurn.value = k; }
  /** the light inside living machines: a pale cold light with a breath of the colour of the side; k: 0 dead, 1 calm, more = charging */
  lit(k) { const t = this.U.uTeam.value, m = Math.max(t.r, t.g, t.b, .01); this.U.uGlow.value.set(.36 + t.r / m * .55, .60 + t.g / m * .30, .52 + t.b / m * .42, this.glowK * k); }
  // bone matrices: chain of pivots
  sync() {
    const M = this.mesh.skeleton.boneMatrices, D = this.type.parts;
    for (let i = 0; i < D.length; i++) {
      const d = D[i], p = this.P[i]; if (d.kind === 'stow' && !p.free && !p.hide) { this.P[d.p].m.toArray(M, i * 16); continue; } if (p.free) { p.free.toArray(M, i * 16); continue; } const at = d.at || [0, 0, 0];
      m1.makeRotationFromEuler(e1.set(p.pitch, p.yaw, p.roll, 'YXZ')); m1.setPosition(at[0] + p.x, at[1] + p.y, at[2] + p.z); if (p.hide) m1.scale(v1.set(0, 0, 0)); m2.makeTranslation(-at[0], -at[1], -at[2]); p.m.multiplyMatrices(m1, m2); if (d.p >= 0) p.m.premultiply(this.P[d.p].m); p.m.toArray(M, i * 16);
    }
    this.mesh.skeleton.boneTexture.needsUpdate = true; for (const d of this.discs) { d.matrix.multiplyMatrices(this.P[d.userData.i].m, d.userData.at); d.matrixWorldNeedsUpdate = true; }
  }
  // world position of a point given in model space and attached to a part
  point(part, x, y, z, out) { const i = this.type.ix[part] ?? 0; return out.set(x, y, z).applyMatrix4(this.P[i].m).applyMatrix4(this.group.matrix); }
  place(pos, quat, k) { this.group.matrix.compose(pos, quat, !k || k === 1 ? one : k.isVector3 ? k : sclV.setScalar(k)); this.group.matrixWorldNeedsUpdate = true; this.group.updateMatrixWorld(true); }
}
