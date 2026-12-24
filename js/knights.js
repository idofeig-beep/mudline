// knights.js: how the medieval army looks and moves. Its bodies and arms come from med_men.bin, which is only fetched when
// somebody asks for the first of them. Poses are written for a shaft or blade that lies along +y of the weapon with its edge
// (and the knuckles of the hand) towards +z, and for shields that lie in the fist of the left hand.
import * as T from 'three';
import * as MD from './models.js';
import { WEAPONS, POSES, ACTIONS, P, mk } from './soldier.js';
import { breathe } from './work.js';
import { clamp, lerp, smooth, noise1, qypr, qmul, qnlerp, qrot, qinv } from './rigmath.js';

const med = (gear, weapon, o = {}) => ({ gear, own: 'med', camo: 0, tint: [1, 1, 1], webbing: [1, 1, 1], weapon, ...o });
export const MEDLOOK = {
  shieldman: med(['strong', 'hands', 'scutum'], 'spear', { h: 1.03, w: 1.04 }),
  pikeman: med(['lamel', 'hands'], 'pike', { h: 1.02 }),
  swordsman: med(['coif', 'gaunts', 'heater'], 'sword', { h: 1.02 }),
  knight: med(['plate', 'gaunts', 'cape'], 'longsword', { h: 1.06, w: 1.05 }),
  halberd: med(['ornate', 'gaunts', 'apron'], 'halberd', { h: 1.05, w: 1.03 }),
  berserk: med(['leather', 'hands', 'apron'], 'axe', { h: 1.07, w: 1.06 }),
  archer: med(['saxon', 'hands'], 'bow'),
  arbalest: med(['light', 'hands', 'apron', 'pavise'], 'crossbow', { h: 1.01 }),
  banner: med(['coif', 'gaunts', 'cape'], 'pole', { h: 1.03 }),
  healer: med(['hood', 'hands'], 'staff', { h: .98 }),
  king: med(['royal', 'gaunts', 'crown'], 'hammer', { h: 1.1, w: 1.06 }),
  // people who only appear on or beside something bigger
  mahout: med(['light', 'hands'], 'none', { h: .97 }), hand: med(['saxon', 'hands'], 'none'), smith: med(['light', 'hands', 'apron'], 'none', { h: 1.02 }),
};
export const MEDKITS = { swordsman: ['', '-heater +round', '', '-heater +round', ''] };
// far = metres from the hand to the tip; lh = where the left hand lies on the shaft
Object.assign(WEAPONS, {
  none: { parts: [], cls: 'none', butt: null, lh: null, muzzle: [0, 0, 0], mag: [0, 0, 0] },
  spear: { parts: ['spear'], cls: 'shield', butt: null, lh: null, muzzle: [0, 1.36, 0], mag: [0, 0, 0] },
  sword: { parts: ['sword'], cls: 'shield', butt: null, lh: null, muzzle: [0, .8, 0], mag: [0, 0, 0] },
  pike: { parts: ['pike'], cls: 'pole', shaft: 1, butt: null, lh: [0, .64, 0], muzzle: [0, 4.25, 0], mag: [0, 0, 0] },
  halberd: { parts: ['halberd'], cls: 'pole', shaft: 1, butt: null, lh: [0, .60, 0], muzzle: [0, 1.4, 0], mag: [0, 0, 0] },
  longsword: { parts: ['longsword'], cls: 'two', shaft: 1, butt: null, lh: [0, -.125, 0], muzzle: [0, 1, 0], mag: [0, 0, 0] },
  axe: { parts: ['axe'], cls: 'two', shaft: 1, butt: null, lh: [0, .30, 0], muzzle: [0, .75, 0], mag: [0, 0, 0] },
  hammer: { parts: ['hammer'], cls: 'two', shaft: 1, butt: null, lh: [0, .34, 0], muzzle: [0, .85, 0], mag: [0, 0, 0] },
  bow: { parts: ['bow'], cls: 'bow', shaft: 1, bow: 1, butt: null, lh: [0, 0, 0], muzzle: [0, .0, .5], mag: [0, 0, 0] },
  crossbow: { parts: ['crossbow'], butt: [.035, -.30], lh: [0, .02, -.02], muzzle: [0, .10, .38], mag: [0, .06, .25] },
  pole: { parts: ['pole'], cls: 'banner', shaft: 1, butt: null, lh: [0, .34, 0], muzzle: [0, 2.8, 0], mag: [0, 0, 0] },
  staff: { parts: ['staff'], cls: 'staff', butt: null, lh: null, muzzle: [0, 1.2, 0], mag: [0, 0, 0] },
});

// ------------------------------------------------------------------ writing poses
const GRIP = new Float32Array([-.55652, .11843, -.35245, .74299]), D = Math.PI / 180, a4 = new Float32Array(4), b4 = new Float32Array(4), c4 = new Float32Array(4), v3 = new Float32Array(3), m1 = new T.Matrix4(), q1 = new T.Quaternion(), X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3();
/** turn of a weapon whose shaft points along s and whose edge looks along e (seen from the chest) */
function along(o, i, s, e) { Y.set(...s).normalize(); Z.set(...e); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z); q1.setFromRotationMatrix(m1.makeBasis(X, Y, Z)); o[i] = q1.x; o[i + 1] = q1.y; o[i + 2] = q1.z; o[i + 3] = q1.w; }
/** the shield: middle of the fist and turn [pitch(+top forward), yaw(+left), roll], seen from the chest */
function shieldAt(p, x, y, z, a = [0, 0, 0], k = 1) { p[P.hLw] = 0; p[P.hL] = lerp(p[P.hL], x, k); p[P.hL + 1] = lerp(p[P.hL + 1], y, k); p[P.hL + 2] = lerp(p[P.hL + 2], z, k); qypr(a4, 0, a[1] * D, a[0] * D, a[2] * D); qmul(b4, 0, a4, 0, GRIP, 0); if (k >= 1) p.set(b4, P.hLq); else qnlerp(p, P.hLq, p, P.hLq, b4, 0, k); p[P.opL] = 0; }
/** o.at/o.s/o.e are written as somebody looking along the soldier would say them; here they are turned into the frame of the twisted chest */
function pose(o, base, w) {
  const p = mk(o, base), un = (v) => { qinv(c4, 0, p, P.chQ); qrot(v3, 0, c4, 0, ...v); return [v3[0], v3[1], v3[2]]; }; if (w) { p.set(un(w.at), P.w); along(p, P.wQ, un(w.s), un(w.e || [0, 0, 1])); }
  if (o.sh) { const h = un(o.sh), a = o.shr || [0, 0, 0]; qypr(a4, 0, a[1] * D, a[0] * D, a[2] * D); qinv(c4, 0, p, P.chQ); qmul(b4, 0, c4, 0, a4, 0); qmul(a4, 0, b4, 0, GRIP, 0); p[P.hLw] = 0; p.set(h, P.hL); p.set(a4, P.hLq); p[P.opL] = 0; } return p;
}
export function medPoses() {
  const S = POSES, A = .108, st = { pel: [0, .925, 0], pelR: [2, -10, 0], fL: [.14, A, .13], fLr: [0, 8, 0], fR: [-.16, A, -.13], fRr: [0, -30, 0] }, wide = { pel: [0, .84, -.02], pelR: [8, -16, 0], fL: [.17, A, .30], fLr: [0, 6, 0], fR: [-.20, A, -.28], fRr: [0, -42, 0], kL: [.3, 0, 1], kR: [-.6, 0, 1] }, el = { eL: [.9, -.7, .05], eR: [-.9, -.7, -.3] };
  // ---- shield and spear or sword
  S.sh_march = pose({ ...st, ...el, ch: [4, -6, 0], hd: [1, 0, 0], sh: [.27, -.26, .17], shr: [4, 34, 0] }, S.ready, { at: [-.27, -.20, .19], s: [-.05, 1, .10], e: [.25, 0, 1] });
  S.sh_ready = pose({ ...st, pel: [0, .90, 0], ...el, ch: [8, -16, 0], hd: [2, 0, 0], sh: [.13, -.13, .36], shr: [2, 12, 0] }, S.ready, { at: [-.30, -.12, .10], s: [.10, .42, 1], e: [.35, -1, .3] });
  S.sh_wall = pose({ ...wide, ...el, pel: [0, .80, -.02], ch: [15, -20, 0], hd: [6, 0, 0], sh: [.04, -.20, .38], shr: [2, 0, 0] }, S.ready, { at: [-.31, .13, .04], s: [.10, -.02, 1], e: [.5, -1, 0] });
  S.sh_kneel = pose({ ...el, pel: [0, .50, -.10], pelR: [12, -14, 0], fL: [.16, A, .24], fR: [-.15, A + .09, -.36], fRr: [54, -16, 0], kL: [.35, .2, 1], kR: [-.45, -.8, .7], ch: [22, -10, 0], hd: [12, 0, 0], sh: [.03, -.10, .37], shr: [-3, 0, 0] }, S.crouch, { at: [-.30, .02, .10], s: [.06, .62, 1], e: [.4, -1, .4] });
  S.sh_roof = pose({ ...st, ...el, pel: [0, .86, 0], ch: [9, -4, 0], hd: [8, 0, 0], eL: [1, -.1, .2], sh: [.05, .52, .20], shr: [-84, 0, 0] }, S.ready, { at: [-.24, -.26, .22], s: [.0, 1, .32], e: [.3, 0, 1] });
  // ---- long shafts
  S.po_march = pose({ ...st, ...el, ch: [4, -4, 0], hd: [1, 0, 0], eL: [.8, -.8, .2] }, S.ready, { at: [-.22, -.53, .17], s: [.08, 1, -.02], e: [.6, 0, 1] });
  S.po_ready = pose({ ...st, ...el, pel: [0, .89, 0], ch: [8, -34, 0], hd: [2, 0, 0] }, S.ready, { at: [-.24, -.26, .02], s: [.34, .62, 1], e: [.6, -1, .3] });
  S.po_level = pose({ ...wide, ch: [12, -52, 0], hd: [4, 0, 0], eL: [.5, -1, .3], eR: [-.8, -.25, -.7] }, S.ready, { at: [-.25, -.06, -.16], s: [.17, .03, 1], e: [.7, -1, 0] });
  S.po_low = pose({ ...wide, pel: [0, .60, -.05], pelR: [12, -20, 0], fR: [-.18, A + .08, -.42], fRr: [52, -30, 0], kR: [-.5, -.8, .7], ch: [17, -48, 0], hd: [2, 0, 0], eL: [.6, -1, .3], eR: [-.8, -.3, -.7] }, S.crouch, { at: [-.26, -.16, -.10], s: [.16, .22, 1], e: [.7, -1, 0] });
  S.po_high = pose({ ...wide, pel: [0, .88, 0], ch: [6, -46, 0], hd: [-2, 0, 0], eL: [.7, -.6, .3], eR: [-.9, .1, -.5] }, S.ready, { at: [-.20, .16, -.14], s: [.15, .34, 1], e: [.7, -1, 0] });
  // ---- two hands on a blade, an axe or a hammer
  S.tw_march = pose({ ...st, ...el, ch: [4, -4, 0], hd: [1, 0, 0] }, S.ready, { at: [-.16, -.16, .27], s: [-.35, .80, -.62], e: [.1, .8, 1] });
  S.tw_ready = pose({ ...wide, pel: [0, .87, 0], ...el, ch: [9, -30, 0], hd: [3, 0, 0] }, S.ready, { at: [-.17, -.15, .24], s: [.10, .92, .42], e: [0, -.4, 1] });
  // ---- bow
  S.bo_march = pose({ ...st, ch: [4, 0, 0], hd: [1, 0, 0], eL: [.9, -.8, 0], eR: [-.9, -.6, -.4], hRw: 0, hR: [-.27, -.42, .10], hRr: [-8, 0, -6], opR: .5 }, S.ready, { at: [.29, -.36, .18], s: [.05, .86, .52], e: [.2, -.5, 1] });
  S.bo_ready = pose({ ...st, pel: [0, .915, 0], pelR: [2, -30, 0], ch: [5, -40, 0], hd: [2, 0, 0], eL: [.7, -1, 0], eR: [-1, -.4, -.3], hRw: 0, hR: [-.20, -.30, .24], hRr: [-30, 20, 0], opR: .4 }, S.ready, { at: [.13, -.16, .42], s: [.15, 1, .25], e: [0, 0, 1] });
  S.bo_aim = pose({ pel: [0, .925, 0], pelR: [0, -58, 0], ch: [0, -72, 0], hd: [0, 0, 0], fL: [.10, A, .24], fLr: [0, -24, 0], fR: [-.10, A, -.24], fRr: [0, -76, 0], kL: [.0, 0, 1], kR: [-1, 0, .3], eL: [-.2, -1, 0], eR: [-.4, .25, -1], hRw: 0, aim: 1 }, S.ready, { at: [.04, .10, .60], s: [-.10, 1, 0], e: [0, 0, 1] });
  // ---- in the saddle: feet in the stirrups, knees at the flanks
  const ride = { pel: [0, .93, 0], pelR: [4, 0, 0], fL: [.345, .27, .12], fLr: [-6, 14, 0], fR: [-.345, .27, .12], fRr: [-6, -14, 0], kL: [.55, .1, 1], kR: [-.55, .1, 1] };
  S.ride_ready = pose({ ...ride, ch: [6, -14, 0], hd: [0, 0, 0], eL: [.8, -.9, 0], eR: [-1, -.5, -.2], hRw: 0, hR: [-.16, -.30, .28], hRr: [-30, 20, 0], opR: .4 }, S.ready, { at: [.20, -.10, .34], s: [.30, 1, .10], e: [0, 0, 1] });
  S.ride_aim = pose({ ...ride, ch: [4, -74, 0], hd: [0, 0, 0], eL: [-.2, -1, 0], eR: [-.4, .25, -1], hRw: 0, aim: 1 }, S.ready, { at: [.04, .12, .58], s: [-.10, 1, 0], e: [0, 0, 1] });
  S.ride_sit = mk({ ...ride, pel: [0, .93, 0], fL: [.46, .30, .30], fR: [-.46, .30, .30], kL: [.9, .3, .8], kR: [-.9, .3, .8], ch: [10, 0, 0], hLw: 0, hRw: 0, hL: [.17, -.20, .36], hLr: [-30, 0, 20], hR: [-.17, -.16, .38], hRr: [-30, 0, -20], opL: .4, opR: .2, eL: [1, -.6, 0], eR: [-1, -.6, 0], aim: 0 }, S.ready);
  // ---- empty hands: standing by, pushing a wheel, working at a windlass
  const free = { hLw: 0, hRw: 0, aim: 0, w: [.02, -.05, -.24], eL: [1, -.7, -.2], eR: [-1, -.7, -.2] };
  S.fr_idle = mk({ ...st, ...free, ch: [4, 0, 0], hd: [1, 0, 0], hL: [.25, -.47, .08], hLr: [-8, 0, 8], hR: [-.25, -.47, .08], hRr: [-8, 0, -8], opL: .45, opR: .45 }, S.ready);
  S.fr_push = mk({ ...wide, ...free, pelR: [20, 0, 0], ch: [36, 0, 0], hd: [-22, 0, 0], hL: [.20, .02, .46], hLr: [-70, 0, 0], hR: [-.20, .02, .46], hRr: [-70, 0, 0], opL: 1, opR: 1 }, S.ready);
  S.fr_work = mk({ ...wide, ...free, pel: [0, .80, -.05], pelR: [14, 0, 0], ch: [30, 0, 0], hd: [6, 0, 0], hL: [.17, -.18, .42], hLr: [-40, 0, 10], hR: [-.17, -.18, .42], hRr: [-40, 0, -10], opL: .1, opR: .1 }, S.ready);
  // ---- banner and staff
  S.ba_march = pose({ ...st, ...el, ch: [3, -4, 0], hd: [1, 0, 0] }, S.ready, { at: [-.05, -.25, .30], s: [0, 1, .04], e: [.5, 0, 1] });
  S.ba_ready = pose({ ...st, ...el, pel: [0, .90, 0], ch: [5, -12, 0], hd: [2, 0, 0] }, S.ready, { at: [-.08, -.30, .30], s: [.03, 1, .16], e: [.5, 0, 1] });
  S.st_march = pose({ ...st, ch: [4, 0, 0], hd: [1, 0, 0], eL: [1, -.7, 0], eR: [-1, -.6, 0], hLw: 0, hL: [.25, -.42, .06], hLr: [-6, 0, 6], opL: .7 }, S.ready, { at: [-.29, -.10, .28], s: [0, 1, .06], e: [.2, 0, 1] });
}
/** which pose belongs to what he is doing. i.form: march, ready, wall, kneel, roof, level, high, low */
export function medKey(W, i, sp) {
  const f = i.form || 'march', up = i.up > .5; switch (W.cls) {
    case 'shield': return i.stance === 'crouch' || f === 'kneel' ? 'sh_kneel' : f === 'roof' ? 'sh_roof' : f === 'wall' ? 'sh_wall' : f === 'ready' ? 'sh_ready' : 'sh_march';
    case 'pole': return f === 'level' || f === 'wall' ? 'po_level' : f === 'low' || f === 'kneel' ? 'po_low' : f === 'high' ? 'po_high' : f === 'ready' ? 'po_ready' : 'po_march';
    case 'two': return f === 'march' ? 'tw_march' : 'tw_ready';
    case 'bow': return up ? 'bo_aim' : f === 'march' && sp > .3 ? 'bo_march' : 'bo_ready';
    case 'banner': return f === 'march' ? 'ba_march' : 'ba_ready';
    case 'staff': return 'st_march';
    case 'none': return f === 'push' ? 'fr_push' : f === 'work' ? 'fr_work' : 'fr_idle';
  } return null;
}

// ------------------------------------------------------------------ blows. Written as keys over the time of the blow; the shaft follows in between
const kq = new Float32Array(8), S01 = x => x * x * (3 - 2 * x), seg = (u, a, b) => clamp((u - a) / (b - a), 0, 1);
/** K: [u, [x,y,z] of the right hand, shaft, edge, chest [pitch,yaw,roll] on top, drop of the hips, step of the body forward] ; first and last key are the pose itself */
function blow(p, u, K, base) {
  let i = 0; while (i < K.length - 1 && u >= K[i + 1][0]) i++; const a = K[i], b = K[Math.min(i + 1, K.length - 1)], sharp = b[7] || 0, t = a === b ? 0 : seg(u, a[0], b[0]), k = sharp ? t * t : S01(t); const at = q => q[1] || [base[P.w], base[P.w + 1], base[P.w + 2]];
  const A = at(a), B = at(b); for (let j = 0; j < 3; j++) p[P.w + j] = lerp(A[j], B[j], k); if (a[2]) along(kq, 0, a[2], a[3]); else for (let j = 0; j < 4; j++) kq[j] = base[P.wQ + j]; if (b[2]) along(kq, 4, b[2], b[3]); else for (let j = 0; j < 4; j++) kq[4 + j] = base[P.wQ + j]; qnlerp(p, P.wQ, kq, 0, kq, 4, k);
  const c = j => lerp(a[4]?.[j] || 0, b[4]?.[j] || 0, k) * D; qypr(a4, 0, c(1), c(0), c(2)); qmul(p, P.chQ, a4, 0, p, P.chQ); qypr(a4, 0, c(1) * .45, c(0) * .3, 0); qmul(p, P.pelQ, a4, 0, p, P.pelQ); const h = lerp(a[5] || 0, b[5] || 0, k), s = lerp(a[6] || 0, b[6] || 0, k); p[P.pel + 1] -= h; p[P.pel + 2] += s * .6; p[P.fL + 2] += s; p[P.fL + 1] += Math.sin(Math.PI * clamp(s / .3, 0, 1)) * .02;
}
const B0 = new Float32Array(P.N), strike = (K, fn) => ({ fast: 1, med: 1, f(p, u, i, A) { B0.set(p); blow(p, u, K, B0); fn?.(p, u, i, A); } });
Object.assign(ACTIONS, {
  // spear over the rim of the shield
  m_thrust: strike([[0], [.30, [-.30, .16, -.20], [.10, -.02, 1], [.5, -1, 0], [2, -16, 0]], [.46, [-.10, .14, .50], [.08, -.10, 1], [.5, -1, 0], [10, 24, 0], .04, .14, 1], [.58, [-.12, .13, .46], [.08, -.10, 1], [.5, -1, 0], [10, 20, 0], .04, .12], [1]]),
  m_slash: strike([[0], [.32, [-.34, .30, -.04], [-.25, .8, -.75], [-.2, .5, 1], [-4, -30, 0]], [.50, [.12, -.10, .50], [.75, -.25, .75], [.4, -1, -.3], [16, 34, 0], .05, .16, 1], [.62, [.18, -.22, .40], [.95, -.45, .30], [0, -.6, -1], [16, 38, 0], .05, .14], [1]]),
  m_stab: strike([[0], [.30, [-.30, -.12, -.16], [.12, .10, 1], [.3, -1, .1], [0, -22, 0]], [.48, [-.02, .0, .58], [.05, .02, 1], [.3, -1, 0], [10, 28, 0], .06, .18, 1], [.60, [-.04, .0, .50], [.05, .02, 1], [.3, -1, 0], [10, 24, 0], .05, .15], [1]]),
  m_bash: strike([[0], [.28, null, null, null, [0, 20, 0], .02], [.44, null, null, null, [14, -24, 0], .06, .22, 1], [.60, null, null, null, [12, -18, 0], .05, .18], [1]], (p, u) => { const k = S01(seg(u, .28, .44)) * (1 - S01(seg(u, .62, 1))); p[P.hL + 2] += .16 * k; p[P.hL + 1] += .06 * k; }),
  // pike and halberd
  m_pike: strike([[0], [.32, [-.24, -.05, -.34], null, null, [0, -8, 0]], [.50, [-.10, -.02, .22], null, null, [8, 18, 0], .05, .18, 1], [.62, [-.12, -.02, .18], null, null, [8, 15, 0], .05, .15], [1]]),
  m_hew: strike([[0], [.36, [-.20, .34, .02], [-.12, .95, -.55], [0, .4, 1], [-12, -14, 0], -.03], [.54, [-.06, -.10, .44], [.06, .02, 1], [0, -1, 0], [26, 12, 0], .12, .20, 1], [.68, [-.05, -.16, .42], [.06, -.16, 1], [0, -1, -.1], [26, 12, 0], .12, .20], [1]]),
  // two-handed blades: from above, and round from the side
  m_chop: strike([[0], [.36, [-.10, .42, .08], [-.10, .55, -.85], [0, .9, .5], [-14, -10, 0], -.04], [.52, [-.03, -.02, .50], [.0, .10, 1], [0, -1, 0], [26, 8, 0], .12, .24, 1], [.66, [-.03, -.20, .42], [.0, -.35, 1], [0, -1, -.3], [30, 8, 0], .14, .24], [1]]),
  m_sweep: strike([[0], [.34, [-.34, .12, .02], [-.85, .35, -.45], [-.4, 0, 1], [0, -48, 0], .02], [.52, [.02, .0, .50], [.25, .05, 1], [1, -.1, -.2], [10, 14, 0], .08, .20, 1], [.66, [.24, .02, .34], [1, .12, .15], [.2, 0, -1], [8, 46, 0], .08, .18], [1]]),
  m_cheer: { med: 1, f(p, u, i, A) { const k = S01(seg(u, 0, .22)) * (1 - S01(seg(u, .78, 1))), b = Math.sin(A.breath * 9) * .05 * k; p[P.w] = lerp(p[P.w], -.26, k); p[P.w + 1] = lerp(p[P.w + 1], .46 + b, k); p[P.w + 2] = lerp(p[P.w + 2], .12, k); along(kq, 0, [-.08, 1, .12], [.1, 0, 1]); qnlerp(p, P.wQ, p, P.wQ, kq, 0, k); if (WEAPONS[i.weapon].shaft) { p[P.hLw] = 1 - k; p[P.hL] = .30; p[P.hL + 1] = -.30; p[P.hL + 2] = .14; } qypr(a4, 0, 0, -.16 * k); qmul(p, P.hdQ, p, P.hdQ, a4, 0); } },
  // take an arrow, lay it on, draw to the cheek, let fly at u = .86
  m_loose: { med: 1, f(p, u, i, A) { const get = S01(seg(u, 0, .16)) * (1 - S01(seg(u, .24, .42))), nock = seg(u, .24, .44), dr = S01(seg(u, .46, .74)), off = u > .86 ? 1 : 0, back = S01(seg(u, .86, .90)); A.nock = u > .22 && !off ? 1 : 0; A.draw = off ? 0 : dr; A.strHand = nock * (1 - back); p[P.hR] = lerp(p[P.hR], -.24, get); p[P.hR + 1] = lerp(p[P.hR + 1], -.40, get); p[P.hR + 2] = lerp(p[P.hR + 2], .06, get); p[P.opR] = off ? .7 : get * .4; if (off) { p[P.hR] = -.24; p[P.hR + 1] = .20; p[P.hR + 2] = -.10 - back * .10; } } },
  m_heal: { med: 1, f(p, u, i, A) { const k = S01(seg(u, 0, .2)) * (1 - S01(seg(u, .85, 1))); p[P.hLw] = 0; p[P.hL] = lerp(p[P.hL], .16, k); p[P.hL + 1] = lerp(p[P.hL + 1], .02 + Math.sin(A.breath * 2.2) * .03, k); p[P.hL + 2] = lerp(p[P.hL + 2], .52, k); qypr(a4, 0, -.3, -1.35, 1.2); qnlerp(p, P.hLq, p, P.hLq, a4, 0, k); p[P.opL] = .9; qypr(a4, 0, 0, .14 * k); qmul(p, P.chQ, a4, 0, p, P.chQ); } },
  /** turning a windlass: both hands go round, the back works with them */
  m_crank: { med: 1, f(p, u, i, A) { const a = A.breath * 4.6, s = Math.sin(a), c = Math.cos(a); for (const o of [P.hL, P.hR]) { p[o + 1] += s * .17; p[o + 2] += c * .13; } p[P.pel + 1] += s * .035; qypr(a4, 0, 0, -s * .16); qmul(p, P.chQ, a4, 0, p, P.chQ); } },
  /** a stone from the ground into the sling or the barrel */
  m_lift: { med: 1, f(p, u) { const d = S01(seg(u, 0, .28)) * (1 - S01(seg(u, .34, .62))), h = S01(seg(u, .40, .72)) * (1 - S01(seg(u, .84, 1))); qypr(a4, 0, 0, .55 * d - .10 * h); qmul(p, P.chQ, a4, 0, p, P.chQ); p[P.pel + 1] -= .26 * d; for (const o of [P.hL, P.hR]) { p[o + 1] += .24 * h - .16 * d; p[o + 2] += .06 * h; } } },
  /** the arm goes up, the sign to let go */
  m_sign: { med: 1, f(p, u) { const k = S01(seg(u, 0, .35)) * (1 - S01(seg(u, .55, .72))); p[P.hRw] = 0; p[P.hR] = lerp(p[P.hR], -.30, k); p[P.hR + 1] = lerp(p[P.hR + 1], .52, k); p[P.hR + 2] = lerp(p[P.hR + 2], .12, k); qypr(a4, 0, 0, -1.5); qnlerp(p, P.hRq, p, P.hRq, a4, 0, k); p[P.opR] = .9; } },
  m_horn: { med: 1, f(p, u) { const k = S01(seg(u, 0, .2)) * (1 - S01(seg(u, .85, 1))); p[P.hLw] = 0; p[P.hL] = lerp(p[P.hL], .06, k); p[P.hL + 1] = lerp(p[P.hL + 1], .24, k); p[P.hL + 2] = lerp(p[P.hL + 2], .20, k); qypr(a4, 0, 0, -.22 * k); qmul(p, P.hdQ, p, P.hdQ, a4, 0); p[P.opL] = .2; } },
  /** the foot in the stirrup, the string pulled up with both hands, a bolt laid on */
  m_span: { base: 'ready', med: 1, f(p, u) { const k = S01(seg(u, 0, .14)) * (1 - S01(seg(u, .84, 1))), pull = S01(seg(u, .22, .50)) * (1 - S01(seg(u, .56, .66))); p[P.aim] *= 1 - k; qypr(a4, 0, 0, .62 * k * (1 - pull * .55)); qmul(p, P.chQ, a4, 0, p, P.chQ); p[P.pel + 1] -= .10 * k * (1 - pull * .6); p[P.w] = lerp(p[P.w], -.02, k); p[P.w + 1] = lerp(p[P.w + 1], -.34 + pull * .02, k); p[P.w + 2] = lerp(p[P.w + 2], .30, k); qypr(a4, 0, 0, 1.45); qnlerp(p, P.wQ, p, P.wQ, a4, 0, k); p[P.hLw] = 1 - k; p[P.hL] = .10; p[P.hL + 1] = lerp(-.42, -.12, pull); p[P.hL + 2] = .30; } },
});

// ------------------------------------------------------------------ the files
let kit = null; export let medKit = null;
const kitGear = (kind, n) => { const k = MEDKITS[kind] || [''], v = k[n % k.length]; let g = MEDLOOK[kind].gear; for (const w of v.split(' ')) if (w) g = w[0] === '-' ? g.filter(x => x !== w.slice(1)) : [...g, w.slice(1)]; return g; };
/** the same services that people.js offers for the modern soldiers, on a vertex buffer of its own */
export function loadMed(K, upload) {
  return kit ||= (async () => {
    const B = await MD.loadBin('med_men'), rig = K.rig, G = B.meta.groups, geo = {}, wgeo = {}, looks = {}, wmat = MD.dress(MD.material(false), MD.look({ tex: B.tex, dirt: .2, dirtH: -5, detailScale: 6, detailAmp: .10, gain: 1.35 }));
    const M = { rig, gait: K.gait, wmat, amat: wmat, fmat: wmat, B,
      body(kind, n = 0, bare = false) { const L = MEDLOOK[kind], g = kitGear(kind, n).filter(x => !bare || !/scutum|heater|round|pavise/.test(x)), arms = WEAPONS[L.weapon].parts, k = g.join() + '|' + arms.join(); if (geo[k]) return geo[k]; const lods = [], out = []; for (let l = 0; l < 3; l++) { const s0 = out.length; for (const q of l ? [...g, ...arms] : g) { const R = G[q], [a, c] = B.lods[R[Math.min(l, R.length - 1)]]; for (let i = 0; i < c; i++) out.push(B.index[a + i]); } lods.push([s0, out.length - s0]); } return geo[k] = MD.geometry({ geo: B.geo }, new T.BufferAttribute(Uint32Array.from(out), 1), lods, 1.6, .8); },
      look(kind) { const L = MEDLOOK[kind]; return looks[kind] ||= MD.look({ tex: B.tex, soldier: true, camoMap: false, bands: [], tint: L.tint, gear: L.webbing, dirtH: .55, dirt: .55, detailScale: 3.2, detailAmp: .10, gain: 1.35, splat: 2.6, cloth: 3 }); },
      weapon(names) { const k = names.join('+'); if (!wgeo[k]) { const x = MD.groupIndex(B, names); wgeo[k] = MD.geometry(B, x.index, x.lods, 1, .1); } return wgeo[k]; },
      async everything() { const out = []; for (const kind in MEDLOOK) { M.look(kind); for (let i = 0; i < (MEDKITS[kind] || ['']).length; i++) { out.push(M.body(kind, i)); await breathe(); } } for (const w of Object.values(WEAPONS)) if (G[w.parts[0]]) out.push(M.weapon(w.parts)); for (const w of ['arrow', 'string', 'pavise']) out.push(M.weapon([w])); return [...new Set(out)]; },
    }; await upload?.(Object.values(B.tex), await M.everything()); return medKit = M;
  })();
}
void noise1; void smooth;
