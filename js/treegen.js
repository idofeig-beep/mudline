// Grows trees: tapered branch tubes + photo leaf-spray cards. Seeded, runs at load (a few ms per tree). Each tree gives 3 levels of detail.
import { rng } from './map.js';
const PI = Math.PI;
// atlas cells of plants_c.webp (6 x 4 cells of 512 px in 3072x2048)
export const CELL = { oak: [0, 1], alder: [2, 3], birch: [4, 5], cyp: [6, 7], fir: [8, 9], bare: [10], moss: [11], grass: [12, 13, 14], reed: [15, 16], sedge: [17], fern: [18, 19], weed: [20], lily: [21] };
// bark layers: 0 grey furrowed (willow/cypress) 1 mossy oak 2 pine 3 pale smooth (birch)
/* levels: n children, from..to share of the parent, angle from the parent, len share, bend up(+)/down(-), wig = crookedness */
const S = {
  cypress: { h: 23, r: .62, bark: 0, butt: 2.3, wig: .035, top: .12, lv: [{ n: 24, a: .40, b: .98, ang: 1.25, len: .235, shape: t => 1 - .72 * t * t, up: .05, r: .30 }, { n: 5, a: .25, b: .95, ang: .8, len: .5, shape: t => 1 - .4 * t, up: .1, r: .5 }], leaf: { c: CELL.cyp, n: 5, size: 1.45, droop: .3 }, bare: .03, gap: .18, moss: 40, roots: 6 },
  cypress2: { h: 20, r: .7, bark: 0, butt: 2.6, wig: .06, top: .3, lv: [{ n: 17, a: .48, b: .97, ang: 1.15, len: .32, shape: t => .9 - .35 * t, up: .12, r: .36 }, { n: 5, a: .3, b: .95, ang: .75, len: .5, shape: t => 1 - .4 * t, up: .15, r: .5 }], leaf: { c: CELL.cyp, n: 5, size: 1.5, droop: .35 }, bare: .06, gap: .16, moss: 60, roots: 7 },
  oak: { h: 15, r: .47, bark: 1, butt: 1.5, wig: .10, top: .45, lv: [{ n: 9, a: .24, b: .9, ang: .95, len: .56, shape: t => 1 - .45 * t, up: .28, r: .5 }, { n: 6, a: .3, b: .98, ang: .8, len: .5, shape: t => 1 - .35 * t, up: .22, r: .5 }, { n: 3, a: .3, b: .9, ang: .8, len: .5, shape: () => 1, up: .1, r: .5 }], leaf: { c: CELL.oak, n: 4, size: 1.28, droop: .1 }, bare: .05, gap: .16, roots: 5 },
  oak2: { h: 17, r: .5, bark: 1, butt: 1.5, wig: .08, top: .4, lv: [{ n: 10, a: .34, b: .92, ang: .85, len: .46, shape: t => 1 - .4 * t, up: .35, r: .48 }, { n: 6, a: .35, b: .98, ang: .8, len: .52, shape: t => 1 - .35 * t, up: .2, r: .5 }, { n: 3, a: .3, b: .9, ang: .8, len: .5, shape: () => 1, up: .1, r: .5 }], leaf: { c: CELL.oak, n: 4, size: 1.25, droop: .15 }, bare: .07, gap: .2, roots: 5 },
  alder: { h: 14.5, r: .27, bark: 1, butt: 1.3, wig: .05, top: .2, lv: [{ n: 22, a: .24, b: .98, ang: .95, len: .30, shape: t => .75 + .5 * Math.sin(t * PI * .9) - .5 * t, up: .2, r: .34 }, { n: 5, a: .3, b: .97, ang: .75, len: .46, shape: t => 1 - .3 * t, up: .15, r: .5 }], leaf: { c: CELL.alder, n: 4, size: 1.12, droop: .1 }, bare: .03, gap: .15, roots: 4 },
  alder2: { h: 13, r: .25, bark: 0, butt: 1.3, wig: .07, top: .25, stems: 2, lv: [{ n: 17, a: .26, b: .98, ang: .9, len: .33, shape: t => 1 - .5 * t, up: .22, r: .36 }, { n: 5, a: .3, b: .97, ang: .75, len: .48, shape: t => 1 - .3 * t, up: .12, r: .5 }], leaf: { c: CELL.alder, n: 4, size: 1.12, droop: .15 }, bare: .05, gap: .18, roots: 4 },
  birch: { h: 13.5, r: .16, bark: 3, butt: 1.2, wig: .05, top: .15, lv: [{ n: 24, a: .30, b: .98, ang: .75, len: .24, shape: t => 1 - .55 * t, up: .05, r: .3 }, { n: 4, a: .3, b: .97, ang: .7, len: .55, shape: () => 1, up: -.35, r: .45 }], leaf: { c: CELL.birch, n: 4, size: 1.05, droop: .75 }, gap: .15, roots: 3 },
  birch2: { h: 12.5, r: .15, bark: 3, butt: 1.2, wig: .08, top: .15, lv: [{ n: 21, a: .34, b: .98, ang: .8, len: .27, shape: t => 1 - .55 * t, up: .05, r: .3 }, { n: 4, a: .3, b: .97, ang: .7, len: .55, shape: () => 1, up: -.4, r: .45 }], leaf: { c: CELL.birch, n: 4, size: 1.05, droop: .8 }, gap: .2, roots: 3 },
  pine: { h: 20, r: .33, bark: 2, butt: 1.25, wig: .02, top: .05, lv: [{ n: 36, a: .17, b: .985, ang: 1.45, len: .20, shape: t => 1 - .84 * t, up: -.08, r: .2 }, { n: 5, a: .2, b: .92, ang: .75, len: .42, shape: t => 1 - .5 * t, up: 0, r: .5 }], leaf: { c: CELL.fir, n: 3, size: 1.25, droop: .3 }, gap: .1, roots: 4, flat: 1 },
  pine2: { h: 21, r: .34, bark: 2, butt: 1.25, wig: .035, top: .1, lv: [{ n: 28, a: .42, b: .985, ang: 1.25, len: .185, shape: t => .85 - .45 * t, up: .06, r: .22 }, { n: 5, a: .3, b: .95, ang: .75, len: .5, shape: t => 1 - .4 * t, up: .1, r: .5 }], leaf: { c: CELL.fir, n: 4, size: 1.2, droop: .15 }, gap: .2, bare: .05, roots: 4, flat: 1 },
  snag: { h: 10.5, r: .32, bark: 0, butt: 1.7, wig: .08, top: .45, broken: 1, lv: [{ n: 9, a: .4, b: .95, ang: .9, len: .27, shape: t => 1 - .5 * t, up: .1, r: .4 }, { n: 3, a: .4, b: .9, ang: .8, len: .5, shape: () => 1, up: 0, r: .5 }], leaf: { c: CELL.bare, n: 1, size: 1.6, droop: .1, skip: .5 }, moss: 8, roots: 6 },
  snag2: { h: 9, r: .33, bark: 1, butt: 1.8, wig: .13, top: .5, broken: 1, lv: [{ n: 6, a: .5, b: .95, ang: 1, len: .36, shape: t => 1 - .4 * t, up: .15, r: .5 }, { n: 4, a: .3, b: .9, ang: .8, len: .5, shape: () => 1, up: 0, r: .5 }], leaf: { c: CELL.bare, n: 1, size: 1.6, droop: .1, skip: .4 }, moss: 14, roots: 6 },
  sapling: { h: 5.2, r: .075, bark: 1, butt: 1.1, wig: .08, top: .15, stems: 2, lv: [{ n: 15, a: .12, b: .98, ang: .8, len: .36, shape: t => 1 - .55 * t, up: .3, r: .4 }], leaf: { c: CELL.alder, n: 4, size: 1.05, droop: .1 }, roots: 0 },
  shrubA: { h: 1.7, r: .035, bark: 1, butt: 1, wig: .1, top: .2, stems: 7, splay: .75, lv: [{ n: 5, a: .25, b: .95, ang: .7, len: .5, shape: t => 1 - .4 * t, up: .25, r: .5 }], leaf: { c: CELL.oak, n: 2, size: .72, droop: .0 }, roots: 0 },
  shrubB: { h: 1.55, r: .03, bark: 0, butt: 1, wig: .12, top: .2, stems: 8, splay: .9, lv: [{ n: 5, a: .2, b: .95, ang: .7, len: .5, shape: t => 1 - .4 * t, up: .2, r: .5 }], leaf: { c: CELL.birch, n: 2, size: .75, droop: .0 }, roots: 0 },
  shrubC: { h: 1.9, r: .035, bark: 1, butt: 1, wig: .1, top: .2, stems: 7, splay: .6, lv: [{ n: 6, a: .15, b: .95, ang: .75, len: .42, shape: t => 1 - .4 * t, up: .25, r: .5 }], leaf: { c: CELL.alder, n: 2, size: .74, droop: .0 }, roots: 0 },
};
Object.assign(S, {
  oak3: { ...S.oak, h: 14, wig: .16, top: .5, lopside: .55, lv: [{ ...S.oak.lv[0], n: 7, a: .18, ang: 1.15, len: .66 }, S.oak.lv[1], S.oak.lv[2]] },                       // wide, leaning to one side
  cypress3: { ...S.cypress, h: 25, top: .3, butt: 2.0, broken: 1, gap: .3, bare: .12, lv: [{ ...S.cypress.lv[0], n: 19, a: .34, b: .94, len: .25, shape: t => .55 + .5 * Math.sin(t * PI) }, S.cypress.lv[1]] },  // old, storm-broken top
  alder3: { ...S.alder, h: 12, stems: 3, splay: .30, r: .2, lv: [{ ...S.alder.lv[0], n: 13, a: .22, len: .34 }, S.alder.lv[1]] },                                        // bushy clump of stems
  birch3: { ...S.birch, h: 14.5, stems: 2, splay: .17, r: .14, lv: [{ ...S.birch.lv[0], n: 17, a: .36, len: .22 }, S.birch.lv[1]] },
  pine3: { ...S.pine2, h: 19, wig: .07, gap: .3, lopside: .4, bare: .12, lv: [{ ...S.pine2.lv[0], n: 20, a: .5, len: .25, ang: 1.35, shape: t => .7 + .35 * Math.sin(t * PI) }, S.pine2.lv[1]] },           // flat-topped, one-sided
  snag3: { ...S.snag, h: 13, r: .26, wig: .05, top: .3, broken: 0, lv: [{ ...S.snag.lv[0], n: 15, a: .28, b: .98, len: .22 }, S.snag.lv[1]], leaf: { ...S.snag.leaf, skip: .2 } },
  sapling2: { ...S.sapling, h: 4.6, stems: 3, splay: .3, leaf: { ...S.sapling.leaf, c: CELL.birch, size: .95 } },
});
/** every entry = one grown shape: [spec, seed] */
export const SHAPES = [['cypress', 1], ['cypress2', 1], ['cypress3', 3], ['cypress', 8], ['oak', 1], ['oak2', 1], ['oak3', 5], ['oak', 11], ['alder', 1], ['alder2', 1], ['alder3', 4], ['birch', 1], ['birch2', 1], ['birch3', 6], ['pine', 1], ['pine2', 1], ['pine3', 2], ['pine', 9], ['snag', 1], ['snag2', 1], ['snag3', 2], ['sapling', 1], ['sapling2', 3], ['shrubA', 1], ['shrubB', 1], ['shrubC', 1]];
export const VARIANTS = SHAPES.map(v => v[0]); export const SHRUB0 = 23;
/** far impostor layers: which shapes get baked, and which layer every shape uses */
export const BAKED = [0, 1, 2, 4, 5, 6, 8, 10, 11, 13, 14, 15, 16, 18, 20, 23]; export const IMPOF = VARIANTS.map((v, i) => { const k = BAKED.indexOf(i); if (k >= 0) return k; const sp = { 3: 0, 7: 4, 9: 8, 12: 11, 17: 14, 19: 18, 21: 10, 22: 13, 24: 23, 25: 23 }[i]; return BAKED.indexOf(sp); });
/** tree type (layout) -> variants */
export const TYPEVAR = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10], [11, 12, 13], [14, 15, 16, 17], [18, 19, 20], [21, 22]];
export const specOf = i => S[VARIANTS[i]];

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const perp = d => nrm(cross(d, Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0]));

export function growTree(vi) {
  const [name, seed] = SHAPES[vi], sp = S[name], r = rng(seed * 7919 + Object.keys(S).indexOf(name) * 131), wx = Math.cos(seed * 2.1), wz = Math.sin(seed * 2.1), R = (a, b) => a + (b - a) * r(), branches = [], leaves = [], moss = [];
  const grow = (p, d, len, rad, lvl, tip, phase, flex0) => {
    const seg = lvl === 0 ? 14 : lvl === 1 ? 6 : 4, P = [], step = len / seg; let w = perp(d), q = nrm(cross(d, w)); const L = sp.lv[lvl], up = lvl === 0 ? .04 : sp.lv[lvl - 1].up;
    for (let i = 0; i <= seg; i++) { const t = i / seg; let rr = rad * (1 - t * (1 - tip)); if (lvl === 0 && sp.butt > 1) rr *= 1 + (sp.butt - 1) * Math.exp(-t * sp.h / (sp.butt > 2 ? 1.5 : .7)); P.push({ p, d, r: rr, t }); if (i === seg) break; const k = sp.wig * (lvl ? 1.7 : 1); d = nrm(add(add(add(d, w, R(-k, k)), q, R(-k, k)), [0, 1, 0], up * (lvl ? .28 : 1) * (lvl ? 1 : .3))); p = add(p, d, step); }
    const fl = flex0 + (lvl ? .18 * lvl : 0); branches.push({ P, lvl, len, phase, fl });
    const at = t => { const f = t * seg, i = Math.min(seg - 1, f | 0), k = f - i, a = P[i], b = P[i + 1]; return { p: [a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k, a.p[2] + (b.p[2] - a.p[2]) * k], d: nrm(add(a.d, b.d)), r: a.r + (b.r - a.r) * k }; };
    if (L) { let az = R(0, 6.28); for (let i = 0; i < L.n; i++) { if (sp.gap && r() < sp.gap && lvl < 2) { az += 2.4; continue; } const u = (i + R(.1, .9)) / L.n, t = L.a + (L.b - L.a) * u, c = at(t); az += sp.flat && lvl === 1 ? PI + R(-.3, .3) : 2.39996 + R(-.4, .4); const a = perp(c.d), b = nrm(cross(c.d, a)), out = sp.flat && lvl === 1 ? nrm(cross(c.d, [0, 1, 0])).map(v => v * Math.sign(Math.cos(az)) || 0) : add(a.map(v => v * Math.cos(az)), b, Math.sin(az)), an = L.ang * R(.82, 1.15) * (lvl === 0 ? 1 - .25 * u : 1); const dir = nrm(add(c.d.map(v => v * Math.cos(an)), nrm(out), Math.sin(an))), l = len * L.len * L.shape(u) * (lvl ? R(.75, 1.2) : R(.55, 1.32) * (sp.lopside ? 1 + sp.lopside * (dir[0] * wx + dir[2] * wz) : 1)); grow(c.p, dir, l, Math.max(.006, Math.min(c.r * .85, rad * L.r * (1 - .5 * u))), lvl + 1, .25, lvl === 0 ? R(0, 1) : phase, fl); } }
    if (!L || lvl === sp.lv.length - 0) { const lf = sp.leaf; if (!lf.skip || r() > lf.skip) for (let i = 0; i < lf.n; i++) { const t = i === lf.n - 1 ? .86 : R(.15, .85), c = at(t); leaves.push({ p: c.p, d: c.d, s: lf.size * R(.75, 1.2), phase, t }); } }
    else if (lvl === sp.lv.length - 1 && lvl > 0 && !sp.leaf.skip) { const c = at(.9); leaves.push({ p: c.p, d: c.d, s: sp.leaf.size * R(.9, 1.2), phase, t: 1 }); }
    if (lvl === 1 && sp.moss && r() < sp.moss / sp.lv[0].n * .5) for (let i = 0; i < 2; i++) { const c = at(R(.3, .9)); moss.push({ p: c.p, s: R(1.1, 2.4), phase }); }
  };
  const st = sp.stems || 1; for (let i = 0; i < st; i++) { const a = i / st * 6.283 + R(-.4, .4), k = st > 1 ? (sp.splay || .16) * R(.6, 1.2) : R(0, .03); grow(st > 1 ? [Math.cos(a) * sp.r * .8, -.5, Math.sin(a) * sp.r * .8] : [0, -.7, 0], nrm([Math.cos(a) * k, 1, Math.sin(a) * k]), (sp.h + .6) * (i ? R(.7, .95) : 1), sp.r * (i ? R(.6, .9) : 1), 0, sp.top, R(0, 1), 0); }
  if (sp.broken) { const b = branches[0], e = b.P.at(-1); e.broken = 1; }
  // crown ellipsoid for soft normals and occlusion
  let c = [0, 0, 0], lo = 1e9, hi = -1e9, rad = .3; for (const l of leaves) { c[0] += l.p[0]; c[2] += l.p[2]; lo = Math.min(lo, l.p[1]); hi = Math.max(hi, l.p[1]); } const n = Math.max(1, leaves.length); c = [c[0] / n, lo + (hi - lo) * .42, c[2] / n]; for (const l of leaves) rad = Math.max(rad, Math.hypot(l.p[0] - c[0], l.p[2] - c[2])); const crown = { c, rx: rad + .6, ry: Math.max(.6, (hi - lo) * .58 + .5), lo, hi };
  const lods = [0, 1, 2].map(q => mesh(sp, branches, leaves, moss, crown, q, rng(seed * 31 + q)));
  return { lods, crown, sp, height: hi + sp.leaf.size * .5 };
}
/* vertex layout: pos3f, nrm (i8x4: xyz, ao), uv2f (bark: around, metres / leaf: atlas uv), aux (u8x4: flex, phase, leaf 0|1, bark layer) */
function mesh(sp, branches, leaves, moss, crown, lod, r) {
  const pos = [], nor = [], uv = [], aux = [], idx = []; const R = (a, b) => a + (b - a) * r(); let vc = 0; const radial = [[10, 5, 3, 3], [6, 3, 3, 0], [4, 3, 0, 0]][lod], skip = [1, 2, 3][lod];
  const crownAO = p => { const d = Math.hypot((p[0] - crown.c[0]) / crown.rx, (p[1] - crown.c[1]) / crown.ry, (p[2] - crown.c[2]) / crown.rx); return Math.max(0, Math.min(1, d)); };
  const V = (p, n, u, v, ao, fx, ph, lf, bk) => { pos.push(...p); nor.push(n[0] * 127, n[1] * 127, n[2] * 127, ao * 127); uv.push(u, v); aux.push(Math.min(255, fx * 255), ph * 255, lf * 255, bk); return vc++; };
  for (const b of branches) {
    let k = radial[b.lvl]; if (!k) continue; if (b.lvl && lod === 0 && b.P[0].r < .018) k = 3; if (lod === 1 && b.lvl === 2 && b.P[0].r < .02) continue; const P = b.P.filter((_, i) => i % (b.lvl ? skip : Math.min(skip, 2)) === 0 || i === b.P.length - 1); let ax = perp(P[0].d), len = 0, prev = null; const start = vc, circ = Math.max(1, Math.round(b.P[0].r * 6.283 / .9));
    P.forEach((q, i) => { ax = nrm(add(ax, q.d, -dot(ax, q.d))); const bi = cross(q.d, ax); if (prev) len += Math.hypot(...add(q.p, prev.p, -1)); prev = q; const inside = b.lvl ? .62 + .38 * crownAO(q.p) : q.p[1] > crown.lo ? .75 : 1;
      for (let j = 0; j <= k; j++) { const a = j / k * 6.2832, ca = Math.cos(a), sa = Math.sin(a); let rr = q.r; if (b.lvl === 0 && sp.roots && q.p[1] < sp.butt * 1.3) { const m = Math.exp(-Math.max(0, q.p[1]) / (sp.butt * .42)); rr *= 1 + m * .42 * Math.pow(Math.abs(Math.sin(a * sp.roots * .5 + 1)), 1.6) - m * .14; } if (b.lvl === 0) rr *= 1 + .06 * Math.sin(a * 3 + q.t * 9) + .04 * Math.sin(a * 5 - q.t * 21); let up = 0; if (q.broken) { up = R(-.55, .5) * 1.1; rr *= .85; } const nn = nrm([ax[0] * ca + bi[0] * sa, ax[1] * ca + bi[1] * sa, ax[2] * ca + bi[2] * sa]); V([q.p[0] + nn[0] * rr + q.d[0] * up, q.p[1] + nn[1] * rr + q.d[1] * up, q.p[2] + nn[2] * rr + q.d[2] * up], nn, j / k * circ, len * .62, inside, b.lvl ? b.fl * (.4 + .6 * q.t) : .22 * q.t * q.t, b.phase, 0, sp.bark); }
      if (i) for (let j = 0; j < k; j++) { const a = start + (i - 1) * (k + 1) + j, c = a + k + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); } });
    if (b.P.at(-1).broken) { const top = vc - k - 1, q = P.at(-1), c = V(add(q.p, q.d, -.25), q.d, .5, .5, .5, .2, b.phase, 0, sp.bark); for (let j = 0; j < k; j++) idx.push(top + j, top + j + 1, c); }
  }
  const card = (p, up, side, s, w, cell, ph, ao, hang) => { // slightly folded card: 2 quads; further away 1 quad
    const cu = cell % 6, cv = cell / 6 | 0, nf = nrm(cross(side, up)), base = vc, u0 = (cu + .012) / 6, u1 = (cu + .988) / 6, v1 = 1 - (cv + .01) / 4, v0 = 1 - (cv + .99) / 4;
    const XS = lod ? [0, 2] : [0, 1, 2]; for (let y = 0; y < 2; y++) for (const x of XS) { const X = x - 1, q = add(add(add(p, up, y * s), side, X * w * .5), nf, (X ? -.12 : .06) * w + (y ? -.06 * s : 0)); const o = nrm([(q[0] - crown.c[0]) / (crown.rx * crown.rx), (q[1] - crown.c[1]) / (crown.ry * crown.ry) + .12 / crown.ry, (q[2] - crown.c[2]) / (crown.rx * crown.rx)]), sg = dot(nf, o) < 0 ? -1 : 1, n = nrm(add(o.map(v => v * .62), nf, .55 * sg)); V(q, n, u0 + (u1 - u0) * x / 2, hang ? v1 - (v1 - v0) * y : v0 + (v1 - v0) * y, ao * (.8 + .2 * y), .34 + .5 * y + (hang ? .35 * y : 0), ph, 1, sp.bark); }
    if (lod) idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2); else for (let x = 0; x < 2; x++) { const a = base + x; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } };
  const shr = sp.splay && sp.h < 3, keep = [1, .74, shr ? .42 : .2][lod], grow = [.94, .86, shr ? 1.4 : 2.0][lod], more = [.12, .55, 0][lod], lf = sp.leaf;
  leaves.forEach((l, i) => { if (lod && r() > keep) return; for (let q = r() < more ? 2 : 1; q; q--) { const s = l.s * grow * (lod === 2 && s2(sp) ? .8 : 1), d = nrm(add(l.d, [R(-.35, .35), R(-.3, .3) - lf.droop, R(-.35, .35)])), a = perp(d), b = cross(d, a), t = R(0, 6.28), side = add(a.map(v => v * Math.cos(t)), b, Math.sin(t)); const c = sp.bare && r() < sp.bare ? 10 : lf.c[r() * lf.c.length | 0]; card(add(l.p, d, -.12 * s), d, side, s, s * R(.88, 1.05), c, l.phase, .36 + .64 * Math.pow(crownAO(add(l.p, d, s * .5)), 1.3)); } });
  function s2(q) { return q.leaf.c === CELL.fir; }
  if (lod < 2) for (const m of moss) { if (lod && r() < .4) continue; const a = R(0, 6.28), side = [Math.cos(a), 0, Math.sin(a)]; card(add(m.p, [0, .05, 0]), [0, -1, 0], side, m.s * (lod ? 1.2 : 1), m.s * .75, 11, m.phase, .75, true); }
  return { pos: new Float32Array(pos), nor: new Int8Array(nor.map(v => Math.max(-127, Math.min(127, v)))), uv: new Float32Array(uv), aux: new Uint8Array(aux), idx: new Uint16Array(idx), tris: idx.length / 3, verts: vc };
}
