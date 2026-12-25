// WHERE things stand: trees, rocks, logs, buildings, sandbags... Pure data, seeded, so every visit shows the same islands.
import { rng, noise, fbm, smooth } from './rand.js';
import { MAP, EXTRA } from './maps.js';

export const TREE = ['cypress', 'oak', 'alder', 'birch', 'pine', 'snag', 'sapling'];
//               trunk r, height, crown r (share of h), crown base (share), leaf opacity per metre
export const TREEDEF = [
  { r: .62, h: 23, cr: .19, cb: .42, k: .10, hp: 11 }, { r: .46, h: 16, cr: .36, cb: .24, k: .13, hp: 9 }, { r: .27, h: 14.5, cr: .22, cb: .26, k: .13, hp: 5 }, { r: .17, h: 13.5, cr: .17, cb: .3, k: .10, hp: 3 },
  { r: .32, h: 20, cr: .15, cb: .2, k: .15, hp: 6 }, { r: .3, h: 10.5, cr: 0, cb: 1, k: 0, hp: 3 }, { r: .09, h: 5.2, cr: .28, cb: .12, k: .16, hp: 1 }];

/** wall openings: [centre along wall, width, sill, head]; sides: 0 front(+Z) 1 right(+X) 2 back(-Z) 3 left(-X) */
const W = (...c) => c.map(x => [x, 1.05, .95, 2.15]), S = (...c) => c.map(x => [x, 1.5, 1.05, 1.5]), D = c => [[c, 1.15, 0, 2.15]];
export const BUILD = {
  house: { w: 9, d: 7, fh: 2.9, floors: 1, th: .3, roof: 'gable', rh: 2.7, hp: 420, mat: 'plaster', open: [[[...W(-2.7, 2.7), ...D(0)]], [W(-1.4, 1.6)], [W(-2.5, .2, 2.7)], [W(0)]] },
  house2: { w: 9.5, d: 8, fh: 3, floors: 2, th: .36, roof: 'gable', rh: 3, hp: 620, mat: 'brick', open: [[[...W(-3, 3), ...D(0)], W(-3, 0, 3)], [W(-2, 2), W(-2, 2)], [W(-3, 0, 3), W(-3, 0, 3)], [W(1.5), W(-1.8, 1.8)]] },
  ruin: { w: 9.5, d: 8, fh: 3, floors: 2, th: .4, roof: 'none', ruin: 1, hp: 520, mat: 'brick', open: [[[...W(-3, 3), ...D(0)], W(-3, 0, 3)], [W(-2, 2), W(-2, 2)], [W(-3, 0, 3), W(-3, 0, 3)], [W(1.5), W(-1.8, 1.8)]] },
  cabin: { w: 7, d: 5.4, fh: 2.6, floors: 1, th: .22, roof: 'gable', rh: 2.1, hp: 260, mat: 'wood', open: [[[...W(-2), ...D(1)]], [W(0)], [W(-1.8, 1.8)], [W(0)]] },
  barn: { w: 10, d: 16, fh: 4.2, floors: 1, th: .2, roof: 'gable', rh: 3.4, hp: 420, mat: 'wood', open: [[[[0, 3.6, 0, 3.4]]], [W(-5, 0, 5)], [[[0, 3.6, 0, 3.4]]], [W(-5, 0, 5)]] },
  warehouse: { w: 16, d: 28, fh: 6.2, floors: 1, th: .24, roof: 'gable', rh: 2.6, hp: 900, mat: 'metal', open: [[[[0, 5, 0, 4.4], ...W(-6)]], [W(-10, -5, 0, 5, 10)], [[[0, 5, 0, 4.4]]], [W(-10, -5, 0, 5, 10)]] },
  office: { w: 14, d: 10, fh: 3.2, floors: 2, th: .36, roof: 'flat', hp: 1100, mat: 'concrete', open: [[[...W(-5, -2.5, 3, 5.4), ...D(.4)], W(-5, -2.5, 0, 2.5, 5)], [W(-3, 0, 3), W(-3, 0, 3)], [W(-5, -2, 2, 5), W(-5, -2, 2, 5)], [W(-3, 3), W(-3, 3)]] },
  bunker: { w: 8.4, d: 6.4, fh: 2.7, floors: 1, th: .85, roof: 'slab', hp: 1900, mat: 'concrete', open: [[S(-2.4, .2, 2.6)], [S(0)], [D(1.6)], [S(0)]] },
  radar: { w: 12, d: 8, fh: 3.3, floors: 1, th: .5, roof: 'flat', hp: 1300, mat: 'concrete', open: [[[...W(-3.6, 3.6), ...D(0)]], [W(0)], [W(-3.5, 0, 3.5)], [W(0)]] },
  chapel: { w: 8.4, d: 16, fh: 5.2, floors: 1, th: .55, roof: 'gable', rh: 4.2, ruin: .6, hp: 900, mat: 'stone', open: [[D(0)], [[[-5, 1.1, 1.5, 3.9], [-1.5, 1.1, 1.5, 3.9], [2, 1.1, 1.5, 3.9], [5.5, 1.1, 1.5, 3.9]]], [[[0, 1.6, 1.7, 4.2]]], [[[-5, 1.1, 1.5, 3.9], [-1.5, 1.1, 1.5, 3.9], [2, 1.1, 1.5, 3.9], [5.5, 1.1, 1.5, 3.9]]]] },
  tower: { w: 3.4, d: 3.4, fh: 6.4, floors: 1, th: .12, roof: 'tower', hp: 260, mat: 'wood', open: [[], [], [], []] },
};
const PI = Math.PI;
export const BUILDINGS = [ // kind, x, z, yaw
  // Port Veld
  ['warehouse', 181, 412, PI / 2], ['warehouse', 184, 500, PI / 2], ['office', 226, 462, -PI / 2], ['tower', 150, 536, 0], ['house2', 250, 432, 2.8], ['ruin', 246, 496, -1.2],
  // fishing village (south-east)
  ['house', 432, 448, .3], ['house2', 452, 472, 2.9], ['house', 478, 452, -.6], ['ruin', 470, 428, .2], ['cabin', 500, 474, -1.3], ['house', 446, 502, 3.3], ['cabin', 420, 486, 1.4], ['ruin', 404, 424, .5], ['house2', 490, 500, -2.4],
  // Long Meadow farm
  ['barn', -430, 288, 1.62], ['house2', -470, 286, .1], ['ruin', -478, 322, 1.5], ['cabin', -436, 332, 2.8], ['ruin', -372, 124, .4], ['house', -590, 312, 2.2], ['barn', -606, 288, .7], ['ruin', -520, 214, -.5],
  // Signal Ridge
  ['radar', -490, -456, .35], ['bunker', -462, -424, -.6], ['bunker', -510, -430, .6], ['cabin', -466, -452, -1.5],
  // Delta: drowned chapel
  ['chapel', 34, 44, .25], ['cabin', -6, 38, 1.2], ['ruin', 6, 4, 2.0], ['cabin', 52, 12, -.8],
  // Harrow camp
  ['bunker', 330, -466, .7], ['cabin', 362, -504, -.9], ['cabin', 346, -516, .3], ['tower', 372, -478, .2], ['bunker', 318, -502, -1.2],
  // Firebase Kilo
  ['bunker', 536, -104, -PI / 2], ['bunker', 584, -54, .2], ['bunker', 606, -112, 1.7], ['tower', 540, -66, .1], ['tower', 612, -76, .1], ['office', 590, -128, 0], ['house', 556, -138, .2],
];
export const OUTPOSTS = MAP.outposts;
if (MAP.build) Object.assign(BUILD, MAP.build);

export function createLayout(map) {
  const r = rng(4242), R = (a, b) => a + (b - a) * r(), pick = a => a[r() * a.length | 0];
  const occ = new Map(), key = (x, z) => (Math.floor(x / 6) * 4096 + Math.floor(z / 6));             // simple occupancy so nothing overlaps
  const put = (x, z, q) => { const k = key(x, z); (occ.get(k) || occ.set(k, []).get(k)).push([x, z, q]); };
  const clear = (x, z, q) => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = occ.get(key(x + i * 6, z + j * 6)); if (a) for (const o of a) if (Math.hypot(o[0] - x, o[1] - z) < o[2] + q) return false; } return true; };
  const br = map.info.bridges, taken = (x, z) => { for (const q of MAP.quays || []) if (x > q.x0 - 8 && x < q.x1 + 7 && z > q.z0 - 8 && z < q.z1 + 6) return true; for (const b of br) { const dx = b.bx - b.ax, dz = b.bz - b.az, L2 = dx * dx + dz * dz, t = Math.max(-.06, Math.min(1.06, ((x - b.ax) * dx + (z - b.az) * dz) / L2)); if (Math.hypot(x - b.ax - dx * t, z - b.az - dz * t) < 8.5) return true; } return false; };
  const roadNear = (x, z, m) => { if (taken(x, z)) return true; for (let k = 0; k < 6; k++) { const a = k * 1.047; if (map.mask(2, x + Math.cos(a) * m, z + Math.sin(a) * m) > .22) return true; } return map.mask(2, x, z) > .22; };
  const buildings = (typeof MAP.buildings === 'function' ? MAP.buildings(map) : MAP.buildings || BUILDINGS.concat(MAP.houses || [])).map(([kind, x, z, yaw, own], i) => { const d = own ? { ...BUILD[kind], ...own } : BUILD[kind]; let y = 0, lo = 1e9; const n = []; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const lx = u * d.w / 2, lz = v * d.d / 2, h = map.height(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)); n.push(h); lo = Math.min(lo, h); } n.sort((a, b) => a - b); y = Math.max(n[3], kind === 'chapel' ? .5 : .7) + .06; const R0 = Math.hypot(d.w, d.d) / 2; for (let u = -d.w / 2; u <= d.w / 2 + .1; u += 3) for (let v = -d.d / 2; v <= d.d / 2 + .1; v += 3) put(x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw), 3.6); return { id: i, kind, x, z, yaw, y, lo, r: R0, ...d }; });
  for (const p of OUTPOSTS) put(p[2], p[3], 4);

  // ---- man-made props: {k,x,z,yaw,s}
  const props = []; const P = (k, x, z, yaw = 0, o = {}) => { props.push({ k, x, z, yaw, ...o }); put(x, z, o.q ?? 1.6); };
  const line = (k, x0, z0, x1, z1, step, skip = .06, jit = .05) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / step), yaw = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { if (r() < skip) continue; const t = (i + .5) / n; P(k, x0 + (x1 - x0) * t + R(-jit, jit), z0 + (z1 - z0) * t + R(-jit, jit), yaw + R(-jit, jit), { q: 1.2 }); } };
  const ring = (k, x, z, rad, a0, a1, step, skip) => { const n = Math.round(rad * (a1 - a0) / step); for (let i = 0; i < n; i++) { if (r() < skip) continue; const a = a0 + (a1 - a0) * (i + .5) / n; P(k, x + Math.sin(a) * rad, z + Math.cos(a) * rad, a + R(-.05, .05), { q: 1.2 }); } };
  // ---- vegetation
  const trees = [], bushes = [], rocks = [], logs = [], stumps = [], extra = {}; const free = (x, z, q, m) => clear(x, z, q) && !roadNear(x, z, m);
  const T = (type, x, z, s) => { const age = r(), sz = type === 6 ? R(.6, 1.25) : age < .22 ? R(.52, .8) : age > .86 ? R(1.15, 1.36) : R(.8, 1.15); trees.push({ type, x, z, s: s * sz, yaw: R(0, PI * 2), lean: r() < .13 ? R(-.2, .2) : R(-.045, .045) }); put(x, z, type === 1 ? 2.2 : 1.3); };
  // another map places its own things with the same helpers
  if (MAP.layout) { MAP.layout({ map, r, R, pick, P, line, ring, put, clear, free, roadNear, taken, T, trees, bushes, rocks, logs, stumps, props, buildings, extra, noise, fbm, smooth }); return { trees, bushes, rocks, logs, stumps, props, buildings, hedges: [], extra }; }
  // Firebase Kilo: hesco square with gates, sandbag nests, containers, drums
  for (const [a, b, c, d] of [[530, -140, 566, -148], [578, -150, 618, -142], [622, -136, 626, -98], [624, -84, 620, -52], [612, -40, 578, -32], [562, -34, 532, -46], [526, -56, 522, -76], [522, -96, 526, -130]]) line('hesco', a, b, c, d, 1.25, .03);
  for (const [x, z, a] of [[548, -88, -1.6], [566, -46, 0], [598, -64, .8], [604, -92, 1.5], [562, -118, 3.1]]) ring('sandbag', x, z, 2.3, a - 1.5, a + 1.5, 1.35, 0);
  P('container', 600, -138 + 26, .1, { q: 3.6, c: 0 }); P('container', 548, -116, 1.5, { q: 3.6, c: 1 }); P('container', 563, -64, .9, { q: 3.6, c: 2 }); P('container', 610, -60, 1.4, { q: 3.6, c: 1 });
  for (const [x, z, n] of [[592, -70, 7], [540, -124, 6], [580, -108, 5]]) for (let i = 0; i < n; i++) P('barrel', x + (i % 3) * .72 + R(-.08, .08), z + (i / 3 | 0) * .72 + R(-.08, .08), R(0, 6), { q: .5, c: r() < .6 ? 0 : 1 });
  for (const [x, z] of [[570, -72], [586, -88], [552, -104], [600, -104]]) for (let i = 0; i < 4; i++) P('crate', x + R(-1.6, 1.6), z + R(-1.6, 1.6), R(0, 6), { q: .8 });
  // Port: container yard, barriers, bollards, crane, crates
  let c = 0; for (const [x, z, yaw, st] of [[142, 402, 0, 2], [142, 405, 0, 1], [156, 446, PI / 2, 2], [159, 446, PI / 2, 1], [168, 452, 0, 1], [146, 470, 0, 2], [146, 473.2, 0, 2], [160, 478, .3, 1], [140, 512, PI / 2, 1], [152, 516, 1.4, 1], [222, 420, .7, 1], [206, 474, 1.6, 1]]) for (let i = 0; i < st; i++) P('container', x + (i ? R(-.2, .2) : 0), z + (i ? .1 : 0), yaw + (i ? R(-.05, .05) : 0), { q: 3.8, c: c++ % 4, lift: i * 2.6 });
  line('barrier', 262, 446, 262, 474, 3.6, .1, .15); line('barrier', 212, 396, 236, 392, 3.6, .15, .2); for (let z = 394; z < 522; z += 13) P('bollard', 123.3, z, 0, { q: .5 }); P('crane', 133, 432, PI / 2, { q: 6 });
  for (const [x, z] of [[136, 458], [170, 470], [134, 494], [208, 430]]) for (let i = 0; i < 6; i++) P(r() < .6 ? 'crate' : 'barrel', x + R(-2, 2), z + R(-2, 2), R(0, 6), { q: .7, c: r() < .5 ? 0 : 1 });
  for (const [x, z, a] of [[214, 452, -.8], [190, 452, 1.7], [128, 480, -1.57], [128, 410, -1.57]]) ring('sandbag', x, z, 2.2, a - 1.4, a + 1.4, 1.35, .05); P('tank_fuel', 236, 410, 0, { q: 6 }); P('tank_fuel', 247.5, 404, 2, { q: 6 });
  // Signal Ridge
  P('mast', -500, -462, .4, { q: 3 }); P('dish', -480, -466, .8, { q: 2.6 }); for (const [x, z, a] of [[-474, -418, .5], [-502, -418, -.4], [-456, -444, 1.5], [-514, -452, -1.8]]) ring('sandbag', x, z, 2.2, a - 1.5, a + 1.5, 1.35, .04); for (let i = 0; i < 7; i++) P('barrel', -472 + (i % 4) * .7, -462 + (i / 4 | 0) * .7, R(0, 6), { q: .5, c: 0 }); P('container', -470, -438, .5, { q: 3.6, c: 2 });
  // Long Meadow: stone walls round the farm, hay, hedgerow gates
  line('stonewall', -486, 268, -444, 266, 2, .12, .1); line('stonewall', -494, 276, -496, 334, 2, .15, .1); line('stonewall', -486, 344, -426, 346, 2, .18, .1); line('stonewall', -412, 336, -410, 300, 2, .15, .1); line('stonewall', -394, 108, -352, 128, 2, .3, .1); line('stonewall', -604, 324, -570, 330, 2, .25, .1);
  for (const [x, z, a] of [[-456, 318, 3.1], [-440, 306, 1.4], [-464, 298, -1.2]]) ring('sandbag', x, z, 2.2, a - 1.4, a + 1.4, 1.35, .05); for (let i = 0; i < 14; i++) { const x = R(-560, -330), z = R(150, 460); if (!roadNear(x, z, 4) && map.height(x, z) > 1.4 && clear(x, z, 2)) P('hay', x, z, R(0, 6), { q: 1.4 }); }
  // Chapel + Harrow
  for (const [x, z, a] of [[12, 20, -2.2], [32, 20, 2.2], [24, 38, .2]]) ring('sandbag', x, z, 2.1, a - 1.4, a + 1.4, 1.35, .06); for (let i = 0; i < 9; i++) P('grave', 46 + (i % 3) * 2.6 + R(-.3, .3), 50 + (i / 3 | 0) * 2.8 + R(-.3, .3), .25 + R(-.15, .15), { q: .6 });
  for (const [x, z, a] of [[336, -480, -.4], [356, -488, 1.5], [344, -500, 3]]) ring('sandbag', x, z, 2.2, a - 1.5, a + 1.5, 1.35, .05); for (let i = 0; i < 6; i++) P(i < 3 ? 'crate' : 'barrel', 354 + R(-2, 2), -474 + R(-2, 2), R(0, 6), { q: .7, c: 0 });
  // village: plank fences, old boats pulled ashore, drying racks
  line('fence', 424, 458, 440, 462, 2.4, .1); line('fence', 462, 440, 486, 440, 2.4, .15); line('fence', 484, 462, 494, 484, 2.4, .15); line('fence', 436, 512, 456, 514, 2.4, .1); line('fence', -580, 296, -560, 320, 2.4, .15); for (const [x, z, a] of [[462, 488, .5], [430, 516, 2.2], [510, 492, 1.1]]) P('rowboat', x, z, a, { q: 1.8 }); for (let i = 0; i < 8; i++) P('crate', 456 + R(-12, 12), 486 + R(-10, 6), R(0, 6), { q: .8 });
  for (const [x, z, a] of [[462, 458, 0], [440, 484, -2]]) ring('sandbag', x, z, 2.2, a - 1.4, a + 1.4, 1.35, .05);
  // bridge guard posts + burnt-out wrecks as cover on the approaches
  for (const [x, z, a] of [[-314, 104, 1.9], [-128, 32, -1.2], [186, -200, .2], [214, -298, 3.2], [326, -24, 1.5], [426, -48, -1.5], [226, 154, .4], [276, 252, 3.5], [-492, -54, 3], [-470, -144, 0], [596, 84, 3], [580, 186, 0]]) ring('sandbag', x, z, 2.1, a - 1.2, a + 1.2, 1.35, .1);
  for (const [x, z] of [[-326, 116], [-112, 24], [196, -196], [432, -36], [272, 262], [-462, -150], [602, 78]]) { P('barrier', x + 4, z + 1, R(0, 3), { q: 2 }); P('barrier', x + 6.4, z - 2.6, R(0, 3), { q: 2 }); }
  for (const [x, z] of [[-430, 180], [-350, 210], [-396, 380], [130, 60], [150, -100], [330, 380], [530, 300], [-560, 180]]) P('wreck', x + 7, z + 6, R(0, 6), { q: 4 });

  MAP.more?.({ map, r, R, P, line, ring, put, clear, roadNear, stumps, logs });
  // hedgerows: earth banks with shrubs and the odd tree, gaps to pass
  const hedges = [[-650, 150, -520, 170], [-520, 170, -478, 160], [-430, 176, -330, 200], [-330, 200, -290, 300], [-620, 250, -560, 236], [-400, 260, -330, 270], [-560, 350, -500, 380], [-500, 380, -430, 376], [-400, 390, -300, 370], [-470, 440, -350, 450], [-620, 400, -580, 470], [-540, 60, -480, 90], [-420, 60, -350, 70], [300, 440, 360, 460], [350, 330, 400, 350], [380, 520, 460, 540], [540, 380, 590, 420], [300, 360, 330, 420], ...(MAP.hedges || [])];
  for (const [x0, z0, x1, z1] of hedges) { const L = Math.hypot(x1 - x0, z1 - z0); let gap = 0; for (let d = 0; d < L; d += 1.7) { if (gap > 0) { gap -= 1.7; continue; } if (r() < .035) { gap = 9; continue; } const t = d / L, x = x0 + (x1 - x0) * t + 5 * noise(d * .04, x0) + R(-.5, .5), z = z0 + (z1 - z0) * t + 5 * noise(d * .04 + 40, z0) + R(-.5, .5); if (map.height(x, z) < .5 || !free(x, z, .7, 3)) continue; bushes.push({ x, z, s: R(1.1, 1.7), yaw: R(0, 6.28), t: r() * 3 | 0, hedge: 1 }); put(x, z, .5); if (r() < .07) T(pick([2, 1, 3]), x + .8, z, .8); } }
  for (let j = -790 - EXTRA; j < 790 + EXTRA; j += 4.6) for (let i = -790 - EXTRA; i < 790 + EXTRA; i += 4.6) {
    const x = i + R(0, 4.6), z = j + R(0, 4.6), h = map.height(x, z); if (h < -1.15) continue;
    const fo = map.mask(1, x, z), gr = map.mask(0, x, z), sw = map.mask(5, x, z), sl = map.slope(x, z), n = fbm(x * .016, z * .016, 3), n2 = noise(x * .05, z * .05), q = r(), high = h > 9, west = x < -200;
    if (sl > 1.0) { if (q < .1) rocks.push({ x, z, s: R(.8, 2.4), yaw: R(0, 6.28), t: r() * 4 | 0 }); continue; }
    let p = 0, types = null;
    const g1 = noise(x * .011 + 7, z * .011), g2 = noise(x * .023 - 3, z * .023 + 11); // stands: neighbouring trees are often the same kind, the kind changes every 50-100 m
    if (sw > .5) { p = h < .05 ? smooth(-1.1, -.25, h) * .2 * smooth(-.2, .35, n + .15) : .13 + .4 * smooth(-.05, .3, n); types = h < .35 ? [0, 0, 0, 0, 5, 5, 2] : g1 > .15 ? [0, 0, 0, 2, 5, 6] : g1 < -.25 ? [3, 3, 3, 2, 5, 6, 0] : [0, 2, 2, 2, 1, 5, 6, 6]; }
    else if (h > .5) { const ridge = west && z < -130; p = fo * .62 * smooth(-.3, .1, n + .12) + gr * .02 + (ridge ? .10 * smooth(0, .3, n) : 0); if (west && z > -100) p = .05 * smooth(.12, .3, n) * 6 + .006;
      types = ridge ? (g1 > .2 ? [3, 3, 3, 4, 5, 6] : [4, 4, 4, 4, 5, 3, 6]) : z < -180 ? (g1 > .22 ? [4, 4, 4, 4, 1, 5] : g1 < -.28 ? [3, 3, 3, 2, 6] : g2 > .2 ? [2, 2, 2, 1, 6, 6] : [1, 1, 1, 1, 2, 4, 3, 5, 6]) : west ? (g1 > .2 ? [3, 3, 3, 1, 6] : g1 < -.2 ? [2, 2, 1, 6, 5] : [1, 1, 1, 2, 4]) : x > 430 && z < 110 ? (g1 > 0 ? [4, 4, 3, 1, 5, 6] : [2, 2, 3, 3, 1, 6]) : (g1 > .18 ? [4, 3, 3, 1, 6] : g1 < -.2 ? [2, 2, 2, 5, 6] : [1, 1, 2, 3, 6, 5]); }
    if (h < .7 && h > .1 && sw < .5) p *= .5;
    if (q < p) { const t = pick(types); if (free(x, z, t === 6 ? .8 : 1.5, 3.6)) T(t, x, z, high ? .9 : 1); continue; }
    const q2 = r();
    if (h > .35 && q2 < .035 * (.4 + fo * 2.4 + gr * .5) * (n2 > -.1 ? 1.4 : .5) && free(x, z, .8, 2.4)) { bushes.push({ x, z, s: R(.7, 1.35), yaw: R(0, 6.28), t: r() * 3 | 0 }); put(x, z, .6); continue; }
    const q3 = r(); if (h > -.6 && q3 < .012 * (fo + sw * .8) && free(x, z, 2.2, 5)) { logs.push({ x, z, s: R(.8, 1.35), yaw: R(0, 6.28), t: r() * 2 | 0 }); put(x, z, 1.8); continue; }
    if (h > -.3 && q3 > 1 - .008 * (fo + sw) && free(x, z, .7, 3)) { stumps.push({ x, z, s: R(.7, 1.3), yaw: R(0, 6.28) }); put(x, z, .7); continue; }
    const q4 = r(), rockP = (west && z < -120 ? .028 + sl * .12 : .0035 + (h < .8 ? .006 : 0) + sl * .02) * (n2 > 0 ? 1.7 : .6); if (q4 < rockP && h > -1 && free(x, z, 1.4, 3.4)) { const s = Math.pow(r(), 2.2) * 2.5 + .45; rocks.push({ x, z, s, yaw: R(0, 6.28), t: r() * 4 | 0 }); put(x, z, s); }
  }
  return { trees, bushes, rocks, logs, stumps, props, buildings, hedges, extra };
}
