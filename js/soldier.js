// soldier.js: the human. One "control rig" drives everything:
//   a pose is a flat vector (pelvis, chest, head, feet, weapon, hands, elbows...) -> solve() turns it into bones with
//   two-bone IK, so hands always hold the weapon and feet stay on the ground, whatever is being blended.
// Sources of a pose: authored stances (POSES), a recorded walk/run cycle, timed actions (reload, throw, treat...), ragdoll.
// Changes of state are inertialised: the difference to the new pose fades out over ~0.25 s, so nothing ever snaps.
import { GUNS } from './data-wasteland.js';
import * as T from 'three';
import { clamp, lerp, smooth, wrap, damp, qset, qcopy, qmul, qinv, qnorm, qypr, qnlerp, qrot, qframe, noise1 } from './rigmath.js';

// ---- pose vector layout
export const P = { pel: 0, pelQ: 3, chQ: 7, hdQ: 11, fL: 15, fLq: 18, kL: 22, fR: 25, fRq: 28, kR: 32, w: 35, wQ: 38, hL: 42, hLq: 45, hLw: 49, hR: 50, hRq: 53, hRw: 57, eL: 58, eR: 61, aim: 64, conf: 65, opL: 66, opR: 67, N: 68 };
const QUATS = [P.pelQ, P.chQ, P.hdQ, P.fLq, P.fRq, P.wQ, P.hLq, P.hRq];
const D2R = Math.PI / 180;

// ---- weapons: how each one is held. Frame: origin at the firing hand's grip, +Z muzzle, +Y up.
// lh = where the supporting hand goes relative to the standard rifle hold; butt = shoulder contact; mag = magazine
export const WEAPONS = {
  m4: { parts: ['m4', 'm4_mag'], butt: [.055, -.235], lh: [.0, .03, -.06], muzzle: [0, .092, .56], mag: [0, -.03, .1] },
  ak: { parts: ['ak', 'ak_mag'], butt: [.0, -.225], lh: [0, 0, 0], muzzle: [0, .07, .5], mag: [0, -.09, .22] },
  m249: { parts: ['m249'], butt: [.07, -.3], lh: [0, .02, -.02], muzzle: [0, .147, .74], mag: [0, .03, .15] },
  m95: { parts: ['m95', 'm95_mag'], butt: [.06, -.36], lh: [0, .01, -.2], muzzle: [0, .112, .8], mag: [0, .02, -.2] },
  rpg: { parts: ['rpg'], rocket: 'rpg_rocket', butt: null, shoulder: [.03, -.2], lh: [0, -.03, -.5], lhv: 1, muzzle: [0, .122, .25], mag: [0, .12, .25] },
  stinger: { parts: ['stinger'], butt: null, shoulder: [.07, -.2], lh: [.0, .03, -.12], muzzle: [0, .115, .72], mag: [0, .1, -.3] },
  pistol: { parts: ['pistol'], butt: null, lh: null, muzzle: [0, .06, .17], mag: [0, -.05, 0] },
  beam: { parts: ['beam'], fut: 1, butt: [.06, -.33], lh: [0, .055, .0], muzzle: [0, .155, .89], mag: [0, .0, .02] },
  carb: { parts: ['carb'], fut: 1, butt: [.04, -.22], lh: [0, .03, -.03], muzzle: [0, .062, .69], mag: [0, -.05, .12] },
  lash: { parts: ['lash'], al: 1, butt: [.045, -.26], lh: [0, .0, .0], muzzle: [0, .062, .68], mag: [0, -.02, .115] },
  needle: { parts: ['needle'], al: 1, butt: [.05, -.38], lh: [0, .005, .0], muzzle: [0, .07, 1.10], mag: [0, .0, .13] },
  ...GUNS,
  mortar: { parts: [], butt: [.0, -.225], lh: [0, 0, 0], muzzle: [0, .07, .5], mag: [0, 0, .2] },
};
/** set by knights.js: chooses the pose for blades, shafts, shields and bows */
export const HOOK = { key: null };
const mirQ = q => [q[0], q[1], q[2], q[3], -q[4], -q[5], q[6]], RGRIP = [-.55652, -.11843, .35245, .74299];
// wrist frames on the reference rifle (measured from the original artist pose)
const REF_L = [.0906, -.0081, .3491, -.4971, .3172, .6441, .4872], REF_R = [-.011, -.0147, -.0499, .5266, .3967, .6553, .3687];

// ---- skeleton data shared by all soldiers
export class Rig {
  constructor(meta) {
    const B = this.bones = meta.bones, n = this.n = B.length; this.parent = B.map(b => b.p);
    this.bp = new Float32Array(n * 3); this.bq = new Float32Array(n * 4); this.ix = {};
    B.forEach((b, i) => { this.bp.set(b.b.slice(0, 3), i * 3); this.bq.set(b.b.slice(3), i * 4); this.ix[b.n] = i; });
    const I = this.ix, q = new Float32Array(4), q2 = new Float32Array(4), v = new Float32Array(3);
    this.V = (a, b) => [0, 1, 2].map(k => this.bp[b * 3 + k] - this.bp[a * 3 + k]);
    const limb = (a, b, c, hinge) => { // bind frames of a two-bone limb
      const A = I[a], M = I[b], C = I[c], u = this.V(A, M), l = this.V(M, C), f1 = new Float32Array(4), f2 = new Float32Array(4);
      qframe(f1, 0, ...u, ...hinge); qinv(f1, 0, f1, 0); qframe(f2, 0, ...l, ...hinge); qinv(f2, 0, f2, 0);
      return { a: A, m: M, c: C, l1: Math.hypot(...u), l2: Math.hypot(...l), f1, f2 };
    };
    this.legL = limb('LeftUpLeg', 'LeftLeg', 'LeftFoot', [1, 0, 0]); this.legR = limb('RightUpLeg', 'RightLeg', 'RightFoot', [1, 0, 0]);
    // the elbow hinge in the bind pose: forward bend, axis = across the arm
    this.armL = limb('LeftArm', 'LeftForeArm', 'LeftHand', [-1, 0, .2]); this.armR = limb('RightArm', 'RightForeArm', 'RightHand', [-1, 0, -.2]);
    // hand delta rotations while holding the reference rifle
    const rel = (R, name) => { qinv(q, 0, this.bq, I[name] * 4); const o = new Float32Array(4); qmul(o, 0, R, 3, q, 0); qnorm(o, 0); return o; };
    this.refS = rel(mirQ([-REF_R[0], ...REF_R.slice(1)]), 'LeftHand'); this.refL = rel(REF_L, 'LeftHand'); this.refR = rel(REF_R, 'RightHand');
    // finger chains relative to their hand for: hold (artist pose), open (bind pose), fist (curled)
    this.fingers = ['Left', 'Right'].map(side => {
      const h = I[side + 'Hand'], list = []; B.forEach((b, i) => { if (b.n.startsWith(side + 'Hand') && i !== h) list.push(i); });
      const build = mode => {
        const wq = {}, wp = {}, gq = new Float32Array(list.length * 4), gp = new Float32Array(list.length * 3); wq[h] = this.bq.slice(h * 4, h * 4 + 4); wp[h] = [0, 0, 0];
        list.forEach((i, k) => {
          const p = B[i].p, lq = new Float32Array(4); qinv(q, 0, this.bq, p * 4); qmul(lq, 0, q, 0, this.bq, i * 4);           // bind local rotation
          const off = this.V(p, i); qrot(v, 0, q, 0, ...off); const lp = [v[0], v[1], v[2]];
          if (mode === 'hold') lq.set(B[i].r);
          if (mode === 'fist') { qypr(q2, 0, 0, /Thumb/.test(B[i].n) ? .35 : 1.05); qmul(lq, 0, lq, 0, q2, 0); }
          const w = new Float32Array(4); qmul(w, 0, wq[p], 0, lq, 0); wq[i] = w; qrot(v, 0, wq[p], 0, ...lp); wp[i] = [wp[p][0] + v[0], wp[p][1] + v[1], wp[p][2] + v[2]];
          qinv(q, 0, this.bq, i * 4); qmul(gq, k * 4, w, 0, q, 0); gp.set(wp[i], k * 3);
        });
        return { gq, gp };
      };
      // a fist around a shaft: every finger bends about the axis that runs across the hand
      const grip = build('hold'), fist = build('fist'), F1 = I[side + 'HandIndex1'], F4 = I[side + 'HandPinky1'] ?? I[side + 'HandRing1'], ax = this.V(F1, F4), al = Math.hypot(...ax), dir = this.V(h, I[side + 'HandMiddle1']), mi = list.indexOf(I[side + 'HandMiddle3'] ?? I[side + 'HandMiddle2']), tip = [0, 1, 2].map(k => fist.gp[mi * 3 + k] - dir[k]), nx = ax[1] * dir[2] - ax[2] * dir[1], ny = ax[2] * dir[0] - ax[0] * dir[2], nz = ax[0] * dir[1] - ax[1] * dir[0], sg = nx * tip[0] + ny * tip[1] + nz * tip[2] > 0 ? 1 : -1, wp = { [h]: [0, 0, 0] }, wd = { [h]: new Float32Array([0, 0, 0, 1]) };
      list.forEach((i, k) => { const p = B[i].p, off = this.V(p, i); qrot(v, 0, wd[p] || wd[h], 0, ...off); const base = wp[p] || wp[h]; wp[i] = [base[0] + v[0], base[1] + v[1], base[2] + v[2]]; if (/Thumb/.test(B[i].n)) { fist.gq.set(grip.gq.subarray(k * 4, k * 4 + 4), k * 4); fist.gp.set(grip.gp.subarray(k * 3, k * 3 + 3), k * 3); wd[i] = wd[h]; return; } const n = +B[i].n.slice(-1) || 1, a = [0, 1.15, 2.55, 3.35, 3.5][n] * .5 * sg, s = Math.sin(a) / al; wd[i] = new Float32Array([ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a)]); fist.gq.set(wd[i], k * 4); fist.gp.set(wp[i], k * 3); });
      return { h, list, hold: build('hold'), open: build('open'), fist };
    });
    // useful bind offsets
    this.chest = I.Spine2; this.shoulderR = this.V(I.Spine2, I.RightArm); this.shoulderL = this.V(I.Spine2, I.LeftArm);
    this.ankleY = this.bp[I.LeftFoot * 3 + 1]; this.toeBind = this.V(I.LeftFoot, I.LeftToeBase);
  }
}

// ---- recorded gait
export class Gait {
  constructor(j) { this.c = {}; for (const k in j) { const f = new Float32Array(j[k].frames.length * 29); j[k].frames.forEach((r, i) => f.set(r, i * 29)); const n = j[k].frames.length; for (const o of [3, 7, 11, 18, 25]) for (let i = 1; i < n; i++) { const p = (i - 1) * 29 + o, q = i * 29 + o; if (f[p] * f[q] + f[p + 1] * f[q + 1] + f[p + 2] * f[q + 2] + f[p + 3] * f[q + 3] < 0) for (let m = 0; m < 4; m++) f[q + m] = -f[q + m]; } /* two neighbouring pictures must spell a turn the same way, or the foot spins round once in every step */ this.c[k] = { ...j[k], f, n }; } }
  // o: Float32Array(29): hips p,q | chest q | head q | L ankle p,q | R ankle p,q
  sample(name, ph, o) {
    const c = this.c[name], x = (ph - Math.floor(ph)) * c.n, i = Math.floor(x) % c.n, j = (i + 1) % c.n, t = x - Math.floor(x), f = c.f, a = i * 29, b = j * 29;
    for (let k = 0; k < 29; k++) o[k] = f[a + k] * (1 - t) + f[b + k] * t;
    if (!j) for (const k of [3, 7, 11, 18, 25]) if (f[a + k] * f[b + k] + f[a + k + 1] * f[b + k + 1] + f[a + k + 2] * f[b + k + 2] + f[a + k + 3] * f[b + k + 3] < 0) for (let m = k; m < k + 4; m++) o[m] = f[a + m] * (1 - t) - f[b + m] * t;
    return o;
  }
}

// ------------------------------------------------------------------ authored stances
// angles in degrees [pitch(+forward), yaw(+left), roll(+ = right side down... leaning left is +)], metres in model space (origin between the feet, +Z facing)
export function mk(o, base) {
  const p = base ? base.slice() : new Float32Array(P.N), q = (i, a) => a && qypr(p, i, (a[1] || 0) * D2R, (a[0] || 0) * D2R, (a[2] || 0) * D2R), v = (i, a) => a && p.set(a, i), n = (i, a) => a !== undefined && (p[i] = a);
  if (!base) { for (const i of QUATS) p[i + 3] = 1; p[P.hLw] = p[P.hRw] = 1; v(P.kL, [.15, 0, 1]); v(P.kR, [-.15, 0, 1]); v(P.eL, [.6, -1, .1]); v(P.eR, [-.8, -.8, -.2]); }
  v(P.pel, o.pel); q(P.pelQ, o.pelR); q(P.chQ, o.ch); q(P.hdQ, o.hd); v(P.fL, o.fL); q(P.fLq, o.fLr); v(P.kL, o.kL); v(P.fR, o.fR); q(P.fRq, o.fRr); v(P.kR, o.kR);
  v(P.w, o.w); q(P.wQ, o.wR); v(P.hL, o.hL); q(P.hLq, o.hLr); n(P.hLw, o.hLw); v(P.hR, o.hR); q(P.hRq, o.hRr); n(P.hRw, o.hRw); v(P.eL, o.eL); v(P.eR, o.eR); n(P.aim, o.aim); n(P.conf, o.conf); n(P.opL, o.opL); n(P.opR, o.opR);
  return p;
}
const A = .108; // ankle height
export const POSES = {};
export function buildPoses() {
  const S = POSES;
  S.ready = mk({ pel: [0, .935, 0], pelR: [2, -14, 0], ch: [7, -20, 0], hd: [2, 0, 0], fL: [.13, A, .11], fLr: [0, 6, 0], fR: [-.15, A, -.12], fRr: [0, -28, 0], kL: [.2, 0, 1], kR: [-.45, 0, 1], w: [-.1, -.13, .235], wR: [44, 38, 4], eL: [.7, -1, 0], eR: [-.9, -.9, -.25] });
  S.aim = mk({ pel: [0, .915, .01], pelR: [5, -20, 0], ch: [20, -26, 0], hd: [6, 0, -9], fL: [.12, A, .22], fLr: [0, 4, 0], fR: [-.17, A, -.2], fRr: [0, -36, 0], kL: [.2, 0, 1], kR: [-.5, 0, 1], eL: [.35, -1, .1], eR: [-1, -.55, -.1], aim: 1 }, S.ready);
  S.crouch = mk({ pel: [0, .56, -.06], pelR: [14, -14, 0], ch: [24, -18, 0], hd: [4, 0, 0], fL: [.14, A, .26], fLr: [0, 6, 0], fR: [-.15, A + .1, -.27], fRr: [48, -14, 0], kL: [.35, .2, 1], kR: [-.4, -.1, 1], w: [-.1, -.1, .24], wR: [30, 34, 4] }, S.ready);
  S.crouchAim = mk({ pel: [.02, .5, -.1], pelR: [6, -24, 0], ch: [18, -28, 0], hd: [6, 0, -9], fL: [.12, A, .28], fLr: [0, 0, 0], fR: [-.13, A + .09, -.42], fRr: [58, -18, 0], kL: [.3, .3, 1], kR: [-.55, -1, .6], eL: [.3, -1, .15], eR: [-1, -.6, -.1], aim: 1 }, S.aim);
  S.hide = mk({ pel: [0, .4, -.1], pelR: [16, -10, 0], ch: [38, -12, 0], hd: [22, 0, 0], fL: [.15, A, .22], fR: [-.15, A + .1, -.2], fRr: [48, -14, 0], kL: [.5, .35, 1], kR: [-.6, .1, 1], w: [-.08, -.12, .22], wR: [-28, 30, 0] }, S.crouch);
  S.blind = mk({ pel: [0, .44, -.08], pelR: [10, -8, 0], ch: [18, -10, 0], hd: [28, 14, 0], w: [-.12, .36, .26], wR: [6, 0, 0], eL: [.8, -.3, .3], eR: [-1, -.3, .1], aim: .001 }, S.hide);
  S.prone = mk({ pel: [0, .135, -.55], pelR: [84, 0, 0], ch: [58, 0, 0], hd: [4, 0, 0], fL: [.26, .1, -1.4], fLr: [120, 34, 0], fR: [-.24, .1, -1.4], fRr: [120, -34, 0], kL: [.8, -1, .2], kR: [-.8, -1, .2], w: [-.13, .02, .26], wR: [-62, 14, 0], eL: [.55, -1, .1], eR: [-.8, -1, -.1], conf: 1 }, S.aim);
  S.proneAim = mk({ aim: 1, hd: [4, 0, -8] }, S.prone);
  S.proneHide = mk({ pel: [0, .115, -.55], ch: [74, 0, 0], hd: [36, 18, 0], aim: 0, w: [-.16, .04, .25], wR: [-78, 16, 0] }, S.prone);
  S.allfours = mk({ pel: [0, .46, -.28], pelR: [52, 0, 0], ch: [52, -4, 0], hd: [4, 0, 0], fL: [.14, .16, -.6], fLr: [72, 8, 0], fR: [-.14, A, -.05], fRr: [6, -8, 0], kL: [.2, -1, .8], kR: [-.4, .2, 1], hLw: 0, hL: [.16, -.35, .32], hLr: [-40, 0, 0], opL: 1, w: [-.16, -.25, .22], wR: [-20, 20, 0], conf: .6 }, S.crouch);
  S.run = mk({ pel: [0, .9, 0], ch: [14, -8, 0], hd: [2, 0, 0], w: [-.12, -.11, .22], wR: [8, 52, 6], eL: [.8, -.8, 0], eR: [-.9, -.8, -.4] }, S.ready);
  S.patrol = mk({ w: [-.11, -.15, .225], wR: [38, 46, 4], ch: [5, -12, 0], pelR: [1, -6, 0] }, S.ready);
  // launchers sit on the right shoulder
  S.tubeCarry = mk({ w: [-.13, -.15, .24], wR: [-38, 40, 0], ch: [8, -12, 0] }, S.ready);
  S.tubeAim = mk({ ch: [6, -30, 0], hd: [4, 0, -5], eL: [.4, -1, .2], eR: [-.7, -1, 0], aim: 1 }, S.aim);
  S.tubeKneel = mk({ ch: [6, -30, 0], hd: [4, 0, -5], eL: [.4, -1, .2], eR: [-.7, -1, 0], aim: 1 }, S.crouchAim);
  // lying wounded: on the back, one knee up, hand on the wound
  S.woundBack = mk({ pel: [0, .12, -.1], pelR: [-88, 0, 4], ch: [-76, 6, 0], hd: [-46, 10, 0], fL: [.17, A, .42], fLr: [-4, 10, 0], fR: [-.14, .085, .8], fRr: [-62, -24, 0], kL: [.35, 1, .2], kR: [-.5, 1, 0], w: [-.22, -.12, .1], wR: [70, 20, 0], hLw: 0, hL: [.02, -.2, .17], hLr: [10, 70, -96], eL: [1, -.3, 0], eR: [-1, -.2, -.4], opL: .4, aim: 0, conf: 1 }, S.ready);
  S.woundAim = mk({ ch: [-46, 0, 0], hd: [-8, 0, -4], pel: [0, .12, -.1], eR: [-1, -.4, 0], eL: [.8, -.8, 0], w: [-.03, .1, .42], hLw: 0, aim: 1 }, S.woundBack);
  // sitting against cover
  S.woundSit = mk({ pel: [0, .13, -.12], pelR: [-24, 0, 0], ch: [-16, 4, 3], hd: [16, 12, 6], fL: [.17, A, .42], fLr: [-2, 12, 0], fR: [-.16, .09, .72], fRr: [-52, -22, 0], kL: [.4, 1, .2], kR: [-.5, 1, 0], w: [-.2, -.2, .18], wR: [40, 40, 0], conf: .6 }, S.woundBack);
  S.crawl = mk({ pel: [0, .15, -.55], pelR: [82, 0, 0], ch: [62, 0, 0], hd: [2, 0, 0], hLw: 0, hL: [.2, -.04, .42], hLr: [-60, 0, 0], opL: .7, w: [-.2, .0, .3], wR: [-58, 24, 0], eL: [1, -.4, 0], eR: [-1, -.4, 0], aim: 0 }, S.prone);
  // badly hurt and dragging himself along: on the belly with dead legs, on one hip with a hand on the wound, or on the elbows with one useless leg
  S.dragBelly = mk({ pel: [0, .12, -.55], pelR: [89, 0, 0], ch: [80, 0, 0], hd: [58, 12, 0], fL: [.13, .075, -1.44], fLr: [142, 30, 0], fR: [-.19, .075, -1.42], fRr: [146, -46, 0], kL: [.5, -1, .1], kR: [-.7, -1, .1], hLw: 0, hRw: 0, hL: [.27, .1, .17], hLr: [-84, 20, 0], hR: [-.3, .02, .17], hRr: [-84, -20, 0], opL: .75, opR: .6, eL: [1, -.35, -.15], eR: [-1, -.35, -.15], w: [.02, -.05, -.24], wR: [70, 90, 0], aim: 0, conf: 1 }, S.prone);
  S.dragSide = mk({ pel: [0, .19, -.55], pelR: [84, 0, -58], ch: [78, 0, -44], hd: [50, 14, -26], fL: [.3, .1, -1.0], fLr: [88, 30, 0], fR: [-.06, .075, -1.44], fRr: [140, -20, -40], kL: [1, .1, .7], kR: [-.6, -.4, .4], hLw: 0, hRw: 0, hL: [.3, .1, .22], hLr: [-80, 0, 0], hR: [.04, -.26, .16], hRr: [10, -70, 96], opL: .8, opR: .35, eL: [1, -.3, .1], eR: [-1, -.45, .1], w: [.02, -.05, -.24], wR: [70, 90, 0], aim: 0, conf: 1 }, S.prone);
  S.dragLeg = mk({ pel: [0, .13, -.55], pelR: [86, 0, 0], ch: [74, 0, 6], hd: [48, -10, 6], hL: [.26, .06, .22], hLr: [-78, 10, 0], opL: .75, eL: [1, -.35, -.1], w: [-.24, .04, .2], wR: [-72, 34, 0], fR: [-.2, .075, -1.44], fRr: [146, -52, 0], kR: [-.7, -1, .1], fL: [.2, .09, -1.34] }, S.crawl);
  // kneeling work: medic / engineer / mortar
  S.kneelWork = mk({ pel: [0, .44, -.12], pelR: [18, 0, 0], ch: [56, 0, 0], hd: [40, 0, 0], fL: [.16, A, .2], fR: [-.14, A + .08, -.42], fRr: [62, -8, 0], kL: [.4, .3, 1], kR: [-.3, -1, .7], hLw: 0, hRw: 0, hL: [.09, -.07, .6], hLr: [-14, -30, 0], hR: [-.1, -.1, .57], hRr: [-14, 30, 0], opL: .8, opR: .8, w: [.02, -.05, -.24], wR: [70, 90, 0], eL: [1, -.5, 0], eR: [-1, -.5, 0] }, S.crouch);
  S.sit = mk({ pel: [0, .47, -.1], pelR: [-6, 0, 0], ch: [4, 0, 0], hd: [0, 0, 0], fL: [.16, A, .34], fR: [-.16, A, .34], fRr: [0, -8, 0], kL: [.2, 1, 1], kR: [-.2, 1, 1], w: [-.08, -.2, .2], wR: [-64, 26, 0], aim: 0 }, S.ready);
  S.drive = mk({ hLw: 0, hRw: 0, hL: [.17, -.12, .44], hLr: [-50, 0, 30], hR: [-.17, -.12, .44], hRr: [-50, 0, -30] }, S.sit);
  S.getup = S.allfours;
  return S;
}

// ------------------------------------------------------------------ one soldier's animation state
const g29 = new Float32Array(29), h29 = new Float32Array(29), q0 = new Float32Array(4), q1 = new Float32Array(4), q2 = new Float32Array(4), q3 = new Float32Array(4), v0 = new Float32Array(3), v1 = new Float32Array(3), v2 = new Float32Array(3), TP = new Float32Array(P.N), ID = new Float32Array([0, 0, 0, 1]);
const TMPL = new Float32Array(P.N);

export class SoldierAnim {
  constructor(rig, gait, seed = Math.random() * 100) {
    this.rig = rig; this.gait = gait; this.seed = seed; this.scale = 1;
    const n = rig.n; this.q = new Float32Array(n * 4); this.p = new Float32Array(n * 3); // delta rotation + position per bone, model space
    this.cur = new Float32Array(P.N); this.off = new Float32Array(P.N); this.offT = 1; this.offD = .25; this.first = true; this.key = '';
    this.phase = seed % 1; this.lock = [null, null]; this.lockW = [0, 0]; this.lx = [0, 0]; this.lz = [0, 0]; this.rx = [0, 0]; this.rz = [0, 0];
    this.recoil = 0; this.recV = 0; this.flinch = new Float32Array(4); this.flV = new Float32Array(4); this.breath = seed; this.headYaw = 0; this.headPitch = 0; this.slopeX = 0; this.slopeZ = 0; this.speedS = 0; this.dirS = 0;
    this.wPos = new Float32Array(3); this.wQ = new Float32Array(4); this.wQ[3] = 1; this.rag = null; this.fx = new Float32Array(6);
    // input, written by the simulation
    this.in = { stance: 'stand', up: 0, vx: 0, vz: 0, yaw: 0, aimYaw: 0, aimPitch: 0, lookYaw: 0, lookPitch: 0, lean: 0, hide: false, blind: false, action: null, t: 0, dur: 1, weapon: 'm4', limp: 0, drag: 0, gasp: false, tube: false, suppressed: 0, seat: null, tired: 0 };
  }
  kick(k = 1) { this.recV += 9 * k; }
  hit(yaw, k) { this.flV[0] += Math.cos(yaw) * 9 * k; this.flV[1] += (Math.random() - .5) * 8 * k; this.flV[2] += -Math.sin(yaw) * 9 * k; }
  // choose the base stance for the current input
  baseKey() {
    const i = this.in; if (i.seat) return i.seat;
    if (i.wounded) return i.wounded; // 'woundBack' | 'woundSit' | 'woundAim' | 'crawl'
    if (i.action && ACTIONS[i.action] && ACTIONS[i.action].base) return ACTIONS[i.action].base;
    const sp = this.speedS, W = WEAPONS[i.weapon];
    if (W?.cls && HOOK.key && i.stance !== 'prone') { const k = HOOK.key(W, i, sp); if (k) return k; }
    if (i.stance === 'prone') return sp > .15 ? 'crawl' : i.hide ? 'proneHide' : i.up > .5 ? 'proneAim' : 'prone';
    if (i.tube) return i.stance === 'crouch' ? (i.up > .5 ? 'tubeKneel' : 'crouch') : i.up > .5 ? 'tubeAim' : 'tubeCarry';
    if (i.stance === 'crouch') return i.blind ? 'blind' : i.hide ? 'hide' : i.up > .5 ? 'crouchAim' : 'crouch';
    if (sp > 2.6) return i.up > .5 ? 'aim' : 'run';
    return i.up > .5 ? 'aim' : i.alert ? 'ready' : 'patrol';
  }
  // ground(x,z) -> height relative to the soldier's root; rootYaw/x/z needed for planting feet in the world
  update(dt, x, y, z, yaw, groundAt) {
    if (this.rag) { this.rag.step(dt); if (!this.rag.posed) { this.rag.toPose(this.cur); this.solve(this.cur, 1); this.gunInHand(); this.off.fill(0); this.offT = 1; } return; }
    const i = this.in, R = this.rig, T_ = TP, key = this.baseKey(), S = POSES[key];
    this.breath += dt * (1 + i.tired * 1.4);
    const sp = Math.hypot(i.vx, i.vz); this.speedS = damp(this.speedS, sp, 10, dt);
    if (sp > .1) { const d = wrap(Math.atan2(i.vx, i.vz) - yaw); this.dirS = wrap(this.dirS + wrap(d - this.dirS) * (1 - Math.exp(-(3 + 6 * smooth(.4, 1.6, sp)) * dt))); }
    T_.set(S);
    const loco = !i.seat && !i.wounded && i.stance !== 'prone' ? smooth(.12, .7, this.speedS) : 0;
    const crouch = i.stance === 'crouch' ? 1 : 0;
    if (loco > 0) this.locomotion(T_, dt, loco, crouch);
    else if (i.wounded && i.wounded.startsWith('drag')) this.dragOn(T_, i.wounded);
    else if (i.stance === 'prone') this.crawl(T_, dt);
    if (i.lean) this.applyLean(T_, i.lean);
    if (i.limp > 0 && loco > 0) { const s = Math.sin(this.phase * Math.PI * 2); T_[P.pel + 1] -= .05 * i.limp * Math.max(0, s); qypr(q0, 0, 0, .12 * i.limp, .1 * i.limp * s); qmul(T_, P.chQ, T_, P.chQ, q0, 0); }
    this.strHand = this.draw = this.nock = 0; if (i.action && ACTIONS[i.action]) ACTIONS[i.action].f(T_, clamp(i.t / i.dur, 0, 1), i, this);
    // breathing and small weight shifts
    const b = Math.sin(this.breath * 1.7), am = .6 + i.tired; qypr(q0, 0, noise1(this.breath * .21) * .03, b * .011 * am, noise1(this.breath * .17 + 9) * .014); qmul(T_, P.chQ, T_, P.chQ, q0, 0); T_[P.pel + 1] += b * .0025 * am; if (!loco && i.stance !== 'prone') T_[P.pel] += noise1(this.breath * .13) * .018;
    // weapon wobble
    T_[P.w] += noise1(this.breath * .5 + 3) * .004; T_[P.w + 1] += b * .003 * am;
    // aiming: torso follows the target sideways; the weapon itself is pointed exactly in solve()
    const aw = T_[P.aim]; if (aw > .5) { const lim = i.stance === 'prone' ? .45 : i.seat ? 2.5 : 1.1, ay = clamp(i.aimYaw, -lim, lim); qypr(q0, 0, ay * .85, 0); qmul(T_, P.chQ, q0, 0, T_, P.chQ); qypr(q0, 0, 0, clamp(i.aimPitch, -.7, .5) * .55); qmul(T_, P.chQ, T_, P.chQ, q0, 0); qypr(q0, 0, i.aimYaw, i.aimPitch * .9 + .16, -.2); qnlerp(T_, P.hdQ, T_, P.hdQ, q0, 0, .9); if (!loco && i.stance !== 'prone') { qypr(q0, 0, ay * .35, 0); qmul(T_, P.pelQ, q0, 0, T_, P.pelQ); } }
    else if (!i.wounded || i.wounded !== 'woundBack') { qypr(q0, 0, clamp(i.lookYaw, -1.2, 1.2), clamp(i.lookPitch, -.7, .7)); qmul(T_, P.hdQ, q0, 0, T_, P.hdQ); }
    if (i.suppressed > .05) { qypr(q0, 0, 0, .3 * i.suppressed); qmul(T_, P.chQ, T_, P.chQ, q0, 0); T_[P.pel + 1] -= .06 * i.suppressed * (i.stance === 'stand' ? 1 : .4); }
    // slope: lying bodies follow the ground, standing ones place each foot
    this.ground(T_, dt, x, y, z, yaw, groundAt, loco);
    // inertial blending between states
    if (!this.first) { const c = this.cur; for (const k of QUATS) if (c[k] * T_[k] + c[k + 1] * T_[k + 1] + c[k + 2] * T_[k + 2] + c[k + 3] * T_[k + 3] < 0) for (let m = 0; m < 4; m++) T_[k + m] = -T_[k + m]; } // one turn has two spellings: always the one next to what is shown now
    if (key !== this.key || i.action !== this.act || this.turned) { this.turned = false;
      if (!this.first) { const c = this.cur, o = this.off; for (let k = 0; k < P.N; k++) o[k] = c[k] - T_[k]; for (const k of QUATS) if (c[k] * T_[k] + c[k + 1] * T_[k + 1] + c[k + 2] * T_[k + 2] + c[k + 3] * T_[k + 3] < 0) for (let m = 0; m < 4; m++) o[k + m] = -c[k + m] - T_[k + m]; this.offT = 0; const big = Math.abs(o[P.pel + 1]) + Math.abs(o[P.pel + 2]); this.offD = clamp(.24 + big * .75, .24, 1.0) * (i.action && ACTIONS[i.action].fast ? .6 : 1); }
      this.key = key; this.act = i.action;
    }
    this.first = false; const c = this.cur;
    if (this.offT < 1) { this.offT = Math.min(1, this.offT + dt / this.offD); const w = 1 - smooth(0, 1, this.offT), o = this.off; for (let k = 0; k < P.N; k++) c[k] = T_[k] + o[k] * w; for (const k of QUATS) qnorm(c, k); } else c.set(T_);
    // recoil and hit springs
    const f = this.flinch, fv = this.flV, ns = Math.min(12, Math.ceil(dt / .016)), sd = Math.min(dt, .19) / ns; for (let n = 0; n < ns; n++) { this.recV += (-this.recoil * 420 - this.recV * 26) * sd; this.recoil += this.recV * sd; for (let k = 0; k < 3; k++) { fv[k] += (-f[k] * 130 - fv[k] * 15) * sd; f[k] += fv[k] * sd; } } // small steps keep the springs stable at any frame rate
    this.recV = clamp(this.recV, -40, 40);
    if (Math.abs(f[0]) + Math.abs(f[1]) + Math.abs(f[2]) > .002) { qypr(q0, 0, f[1], f[0], f[2]); qmul(c, P.chQ, q0, 0, c, P.chQ); qypr(q0, 0, f[1] * .5, f[0] * 1.2, f[2]); qmul(c, P.hdQ, q0, 0, c, P.hdQ); c[P.pel + 1] -= Math.abs(f[0]) * .06; }
    this.solve(c, 1);
  }
  // while falling the rifle hangs in the right hand
  gunInHand() { const R = this.rig, h = R.ix.RightHand; qinv(q0, 0, R.refR, 0); qmul(this.wQ, 0, this.q, h * 4, q0, 0); qrot(v0, 0, this.wQ, 0, REF_R[0], REF_R[1], REF_R[2]); for (let k = 0; k < 3; k++) this.wPos[k] = this.p[h * 3 + k] - v0[k]; }
  // change of the root frame (after a ragdoll came to rest): keeps the visible pose where it is
  reroot(dx, dy, dz, dyaw) { const c = this.cur; qypr(q1, 0, -dyaw, 0); for (const o of [P.pel, P.fL, P.fR]) { qrot(v0, 0, q1, 0, c[o] - dx, c[o + 1] - dy, c[o + 2] - dz); c[o] = v0[0]; c[o + 1] = v0[1]; c[o + 2] = v0[2]; } for (const o of [P.pelQ, P.chQ, P.hdQ, P.fLq, P.fRq]) qmul(c, o, q1, 0, c, o); for (const o of [P.kL, P.kR]) qrot(c, o, q1, 0, c[o], c[o + 1], c[o + 2]); this.key = '?'; this.lock[0] = this.lock[1] = null; }
  locomotion(T_, dt, w, crouch) {
    const G = this.gait, sp = this.speedS, runW = crouch ? smooth(2.4, 3.4, sp) * .5 : smooth(1.9, 3.0, sp), wk = G.c.walk, rn = G.c.run;
    const v0 = lerp(wk.speed, rn.speed, runW), f0 = 1 / lerp(wk.dur, rn.dur, runW), r = sp / v0, fr = Math.pow(Math.max(r, .05), .58), str = clamp(r / fr, .25, 1.4);
    let dir = this.dirS, rev = 1; const back = Math.abs(dir) > (this.back ? 1.4 : 1.85); if (back !== !!this.back) { this.back = back; this.phase += .5; this.turned = true; } /* the other foot is where this one would be, so nothing jumps */ if (back) { dir = wrap(dir + Math.PI); rev = -1; } // walking backwards plays the cycle backwards
    this.phase += dt * f0 * fr * rev; this.cad = f0 * fr;
    const a = G.sample('walk', this.phase, g29), b = G.sample('run', this.phase + (this.runShift ?? .5), h29); // cycles aligned on the left footfall
    for (const k of [3, 7, 11, 18, 25]) if (a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3] < 0) for (let m = 0; m < 4; m++) b[k + m] = -b[k + m]; /* the same turn written the other way round: mixing them as they are would flip a foot over */ for (let k = 0; k < 29; k++) a[k] = a[k] * (1 - runW) + b[k] * runW; for (const k of [3, 7, 11, 18, 25]) qnorm(a, k);
    const py = T_[P.pel + 1], bob = a[1] - lerp(.925, .872, runW), sd = Math.sin(dir), cd = Math.cos(dir), hy = lerp(py, py - .03 * runW + runW * clamp(1 - r, 0, .5) * .13, w), leg = crouch ? .85 : 1;
    T_[P.pel] = lerp(T_[P.pel], a[0] * .8, w); T_[P.pel + 1] = hy + bob * w * leg + (crouch ? .12 * w : 0); T_[P.pel + 2] = lerp(T_[P.pel + 2], crouch ? -.04 : 0, w);
    // pelvis turns toward the direction of travel, chest keeps facing
    qypr(q0, 0, dir * .62, 0); qmul(q1, 0, q0, 0, a, 3); if (crouch) { qypr(q2, 0, 0, .25); qmul(q1, 0, q1, 0, q2, 0); } qnlerp(T_, P.pelQ, T_, P.pelQ, q1, 0, w);
    const lean = lerp(.02, .12, runW) * w; qypr(q0, 0, 0, lean * cd * rev, -lean * sd * .5); qmul(T_, P.chQ, q0, 0, T_, P.chQ);
    // counter rotation of the shoulders from the recording
    qypr(q2, 0, 0, -.2); const cy = 2 * (a[7 + 3] * a[7 + 1]); qypr(q0, 0, cy * .5, 0); qmul(T_, P.chQ, q0, 0, T_, P.chQ);
    T_[P.w + 1] += Math.sin(this.phase * 4 * Math.PI) * .012 * w * (1 + runW); T_[P.w] += Math.sin(this.phase * 2 * Math.PI) * .012 * w * (1 + runW);
    for (let s = 0; s < 2; s++) {
      const g = s ? 22 : 15, o = s ? P.fR : P.fL, oq = s ? P.fRq : P.fLq, ok = s ? P.kR : P.kL, side = s ? -1 : 1;
      const lz = a[g + 2] * str, lx = Math.abs(a[g]) * side * (crouch ? 1.5 : 1.15), ly = A + (a[g + 1] - .12) * clamp(.35 + .65 * r, .4, 1.1) * (crouch ? .7 : 1);
      const px = lx * cd * 1 + lz * sd + (Math.abs(sd) > .3 ? lx * 0 : 0), pz = lz * cd - lx * sd * .35;
      T_[o] = lerp(T_[o], px, w); T_[o + 1] = lerp(T_[o + 1], ly, w); T_[o + 2] = lerp(T_[o + 2], pz + (crouch ? -.03 : 0), w);
      qypr(q0, 0, dir * .8 + side * .1, 0); qmul(q1, 0, q0, 0, a, g + 3); qnlerp(T_, oq, T_, oq, q1, 0, w);
      const kx = Math.sin(dir * .7) + side * (crouch ? .38 : .12), kz = Math.cos(dir * .7); T_[ok] = lerp(T_[ok], kx, w); T_[ok + 1] = lerp(T_[ok + 1], crouch ? .2 : .1, w); T_[ok + 2] = lerp(T_[ok + 2], kz, w);
      this.stance = this.stance || [0, 0]; this.stance[s] = a[g + 1] < .135 + .02 * runW ? 1 : 0;
    }
  }
  /** hurt: reach out, claw into the ground, haul the body after with a jolt, sink down, breathe. `i.drag` counts the hauls, `i.gasp` is the moment he cannot go on */
  dragOn(T_, key) {
    const i = this.in, f = i.drag - Math.floor(i.drag), n = Math.floor(i.drag) % 2, e3 = (u, a, b) => { const x = clamp((u - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, r = e3(f, 0, .3) * (1 - e3(f, .34, .7)), up = Math.sin(Math.PI * clamp(f / .3, 0, 1)), p = Math.sin(Math.PI * clamp((f - .28) / .46, 0, 1)), g = this.gaspS = this.gaspS === undefined ? 0 : this.gaspS + ((i.gasp ? 1 : 0) - this.gaspS) * .12, sh = noise1(this.breath * 11) * .03 * (p + g * .5), side = key === 'dragSide', leg = key === 'dragLeg', big = side || leg ? 1 : n ? .75 : 1;
    // the arm that pulls; on the belly the other one helps half-heartedly
    T_[P.hL + 1] += r * .4 * big; T_[P.hL + 2] += r * .02 - up * .09 + p * .1; T_[P.hL] += -r * .1 + sh; T_[P.eL + 1] += p * .5; T_[P.opL] = 1 - p; if (!side && !leg) { const q = n ? 1 : .55; T_[P.hR + 1] += r * .4 * q; T_[P.hR + 2] += r * .02 - up * .06 * q + p * .1; T_[P.hR] += r * .09 * q - sh; T_[P.opR] = 1 - p; } if (leg) { T_[P.w + 1] += r * .1; T_[P.w + 2] += p * .03; } if (side) { T_[P.hR] += sh * .6; T_[P.hR + 1] += noise1(this.breath * 2.3) * .02; }
    // the trunk rises on the arm with the effort and drops again; the head comes up to look, then hangs
    qypr(q0, 0, (r - .3) * (side ? -.16 : leg ? -.12 : n ? .12 : -.14), -p * .3 - r * .04 + g * .05, sh * 1.4 + p * (n ? .06 : -.06)); qmul(T_, P.chQ, q0, 0, T_, P.chQ); qypr(q0, 0, noise1(this.breath * .6) * .16, -r * .75 - p * .35 + g * (.2 + Math.sin(this.breath * 5) * .07), sh); qmul(T_, P.hdQ, T_, P.hdQ, q0, 0);
    qypr(q0, 0, p * (n ? -.1 : .1), 0, (side ? .1 : .16) * p * (n ? 1 : -1)); qmul(T_, P.pelQ, q0, 0, T_, P.pelQ); T_[P.pel] += p * (n ? .03 : -.03); T_[P.pel + 1] += p * .015;
    // legs: one good knee pushes along, whatever is broken is only pulled behind
    const push = r - p * .55; if (side) { T_[P.fL + 2] += Math.max(0, push) * .3 - p * .2; T_[P.fL] += Math.max(0, push) * .08; } else if (leg) { T_[P.fL + 2] += Math.max(0, push) * .4 - p * .05; T_[P.fL] += Math.max(0, push) * .16; T_[P.kL] += Math.max(0, push) * 1.2; } else { T_[P.fL + 2] -= p * .03; T_[P.fL] += (n ? .04 : -.02) * p; }
    T_[P.fR + 2] -= p * .05; T_[P.fR] += noise1(this.breath * .8 + 4) * .03 + (n ? .03 : -.03) * p; T_[P.chQ + 0] += 0; const pant = Math.sin(this.breath * 5.2) * (.004 + .012 * (g + (1 - r) * .3)); T_[P.pel + 1] += pant * .3; qypr(q0, 0, 0, -pant * 3); qmul(T_, P.chQ, T_, P.chQ, q0, 0);
  }
  crawl(T_, dt) {
    const w = smooth(.05, .3, this.speedS), d = this.in.wounded ? 1 : 0; if (w <= 0) return; this.phase += dt * this.speedS / (d ? .55 : .8);
    const ph = this.phase * Math.PI * 2, s = Math.sin(ph), c = Math.cos(ph);
    qypr(q0, 0, s * .16 * w, 0, c * .1 * w); qmul(T_, P.chQ, q0, 0, T_, P.chQ); qypr(q0, 0, -s * .2 * w, 0, -c * .16 * w); qmul(T_, P.pelQ, q0, 0, T_, P.pelQ);
    // arms reach alternately, knees draw up on the opposite side (a wounded man drags one leg)
    T_[P.hL + 2] += s * .2 * w; T_[P.hL + 1] += Math.max(0, c) * .1 * w; T_[P.w + 2] += -s * .12 * w; T_[P.w + 1] += Math.max(0, -c) * .06 * w;
    const l = Math.max(0, -s) * w, r = Math.max(0, s) * w * (d ? .1 : 1); T_[P.fL + 2] += l * .42; T_[P.fL] += l * .12; T_[P.kL] += l * 1.2; T_[P.fR + 2] += r * .42; T_[P.fR] -= r * .12; T_[P.kR] -= r * 1.2;
    T_[P.pel + 1] += .02 * Math.abs(s) * w;
  }
  applyLean(T_, k) { // peek out sideways: hips shift, trunk tilts, outer leg takes the weight
    T_[P.pel] += -k * .16; T_[P.pel + 1] -= Math.abs(k) * .03; qypr(q0, 0, 0, 0, k * .3); qmul(T_, P.chQ, q0, 0, T_, P.chQ); qypr(q0, 0, 0, 0, k * .12); qmul(T_, P.pelQ, q0, 0, T_, P.pelQ);
    const o = k > 0 ? P.fR : P.fL; T_[o] += -k * .14;
  }
  ground(T_, dt, x, y, z, yaw, G, loco) {
    const c = Math.cos(yaw), s = Math.sin(yaw), sc = this.scale, at = (lx, lz) => (G(x + (lx * c + lz * s) * sc, z + (lz * c - lx * s) * sc) - y) / sc, k = T_[P.conf];
    if (this.in.seat) { this.lock[0] = this.lock[1] = null; return; }
    if (k > .01) {
      const f = at(0, .55), b = at(0, -1.1), l = at(.35, -.2), r = at(-.35, -.2), px = -Math.atan2(f - b, 1.65), pz = Math.atan2(l - r, .7); this.slopeX = damp(this.slopeX, clamp(px, -.7, .7), 8, dt); this.slopeZ = damp(this.slopeZ, clamp(pz, -.5, .5), 8, dt);
      qypr(q3, 0, 0, this.slopeX * k, this.slopeZ * k); const mid = (f + b) * .5 - .0;
      const rot = o => { qrot(v0, 0, q3, 0, T_[o], T_[o + 1], T_[o + 2] + .27); T_[o] = v0[0]; T_[o + 1] = v0[1] + mid * k; T_[o + 2] = v0[2] - .27; };
      rot(P.pel); rot(P.fL); rot(P.fR); for (const o of [P.pelQ, P.chQ, P.hdQ, P.fLq, P.fRq]) qmul(T_, o, q3, 0, T_, o);
      for (const o of [P.fL, P.fR]) { const h = at(T_[o], T_[o + 2]) + .07; if (T_[o + 1] < h) T_[o + 1] = h; }
      const h = at(T_[P.pel], T_[P.pel + 2]) + .1; if (T_[P.pel + 1] < h) T_[P.pel + 1] = h; this.lock[0] = this.lock[1] = null; return;
    }
    let low = 1e9; const f = this.fx;
    for (let e = 0; e < 2; e++) {
      const o = e ? P.fR : P.fL, oq = e ? P.fRq : P.fLq; let h = at(T_[o], T_[o + 2]);
      // plant: keep the foot where it touched down while it carries weight
      const st = loco > .3 ? this.stance[e] : 1, wx = x + (T_[o] * c + T_[o + 2] * s) * sc, wz = z + (T_[o + 2] * c - T_[o] * s) * sc;
      if (st) {
        if (!this.lock[e]) { this.lock[e] = 1; this.lx[e] = wx + this.rx[e]; this.lz[e] = wz + this.rz[e]; }
        const ex = this.lx[e] - wx, ez = this.lz[e] - wz, d = Math.hypot(ex, ez), lim = loco > .3 ? .22 : .16;
        if (d > lim) { if (loco > .3) { const m = lim / d; this.lx[e] = wx + ex * m; this.lz[e] = wz + ez * m; } else if (!this.stepT || this.stepT[e] <= 0) { this.stepT = this.stepT || [0, 0]; if (!(this.stepT[1 - e] > 0)) { this.stepT[e] = .26; this.sx = this.sx || [0, 0]; this.sz = this.sz || [0, 0]; this.sx[e] = this.lx[e]; this.sz[e] = this.lz[e]; } } }
        let lift = 0; if (this.stepT && this.stepT[e] > 0) { this.stepT[e] -= dt; const u = 1 - clamp(this.stepT[e] / .26, 0, 1), k2 = smooth(0, 1, u); this.lx[e] = lerp(this.sx[e], wx, k2); this.lz[e] = lerp(this.sz[e], wz, k2); lift = Math.sin(u * Math.PI) * .07; }
        const ux = (this.lx[e] - x) / sc, uz = (this.lz[e] - z) / sc; T_[o] = ux * c - uz * s; T_[o + 2] = uz * c + ux * s; h = at(T_[o], T_[o + 2]); T_[o + 1] += lift; this.rx[e] = this.lx[e] - wx; this.rz[e] = this.lz[e] - wz;
      } else { // let go: the foot swings on from where it stood instead of snapping into the step
        this.lock[e] = null; if (this.stepT) this.stepT[e] = 0; const q = Math.hypot(this.rx[e], this.rz[e]) > .7 ? 0 : Math.exp(-11 * dt), X = this.rx[e] *= q, Z = this.rz[e] *= q; T_[o] += (X * c - Z * s) / sc; T_[o + 2] += (Z * c + X * s) / sc; }
      this.lockW[e] = damp(this.lockW[e], h, 22, dt); T_[o + 1] += this.lockW[e]; low = Math.min(low, this.lockW[e]);
      // tilt the sole with the ground
      const fw = at(T_[o], T_[o + 2] + .15), bk = at(T_[o], T_[o + 2] - .1); const pt = clamp(Math.atan2(fw - bk, .25), -.5, .5) * (st ? 1 : .3); f[e] = damp(f[e], pt, 14, dt); qypr(q0, 0, 0, -f[e]); qmul(T_, oq, q0, 0, T_, oq);
    }
    this.drop = damp(this.drop || 0, clamp(low, -.45, .1), 12, dt); T_[P.pel + 1] += this.drop;
  }

  // ------------------------------------------------ pose vector -> bones
  solve(C, detail) {
    const R = this.rig, I = R.ix, q = this.q, p = this.p, bp = R.bp;
    const set = (b, src, o) => qcopy(q, b * 4, src, o), chain = b => { const a = R.parent[b]; qrot(v0, 0, q, a * 4, bp[b * 3] - bp[a * 3], bp[b * 3 + 1] - bp[a * 3 + 1], bp[b * 3 + 2] - bp[a * 3 + 2]); p[b * 3] = p[a * 3] + v0[0]; p[b * 3 + 1] = p[a * 3 + 1] + v0[1]; p[b * 3 + 2] = p[a * 3 + 2] + v0[2]; };
    const H = I.Hips, S0 = I.Spine, S1 = I.Spine1, S2 = I.Spine2;
    // the pelvis target must stay within reach of planted feet
    p[H * 3] = C[P.pel]; p[H * 3 + 1] = C[P.pel + 1]; p[H * 3 + 2] = C[P.pel + 2]; set(H, C, P.pelQ);
    qnlerp(q, S0 * 4, C, P.pelQ, C, P.chQ, .3); qnlerp(q, S1 * 4, C, P.pelQ, C, P.chQ, .68); set(S2, C, P.chQ); chain(S0); chain(S1); chain(S2);
    qnlerp(q, I.Neck * 4, C, P.chQ, C, P.hdQ, .45); if (C[P.aim] > .01) { qypr(q0, 0, 0, .3 * C[P.aim]); qmul(q, I.Neck * 4, q, I.Neck * 4, q0, 0); } chain(I.Neck); set(I.Head, C, P.hdQ); chain(I.Head);
    // legs
    this.limb(R.legL, C[P.fL], C[P.fL + 1], C[P.fL + 2], C[P.kL], C[P.kL + 1], C[P.kL + 2], 1); this.limb(R.legR, C[P.fR], C[P.fR + 1], C[P.fR + 2], C[P.kR], C[P.kR + 1], C[P.kR + 2], 1);
    for (let s = 0; s < 2; s++) { const f = s ? I.RightFoot : I.LeftFoot, t = s ? I.RightToeBase : I.LeftToeBase; set(f, C, s ? P.fRq : P.fLq); chain(t);
      // toes stay flat while the heel lifts
      qrot(v1, 0, q, f * 4, 0, 0, 1); const down = Math.asin(clamp(-v1[1], -1, 1)); qypr(q0, 0, 0, -clamp(down, 0, .95) * .8); qmul(q, t * 4, q, f * 4, q0, 0); }
    // shoulders
    const W = WEAPONS[this.in.weapon] || WEAPONS.m4, wq = this.wQ, wp = this.wPos, cx = p[S2 * 3], cy = p[S2 * 3 + 1], cz = p[S2 * 3 + 2];
    // weapon frame: carried (relative to the chest) blended with exact aiming
    qmul(wq, 0, C, P.chQ, C, P.wQ); qrot(wp, 0, C, P.chQ, C[P.w], C[P.w + 1], C[P.w + 2]); wp[0] += cx; wp[1] += cy; wp[2] += cz;
    const aw = smooth(0, 1, C[P.aim]);
    if (aw > .001) {
      qypr(q1, 0, this.in.aimYaw, this.in.aimPitch, -.03);
      if (W.butt || W.shoulder) {
        const sh = W.shoulder; qrot(v1, 0, C, P.chQ, sh ? -.15 : -.135, sh ? .15 : .118, sh ? -.02 : .115); const by = sh ? sh[0] : W.butt[0], bz = sh ? sh[1] : W.butt[1]; qrot(v2, 0, q1, 0, sh ? .0 : 0, by, bz); v1[0] += cx - v2[0]; v1[1] += cy - v2[1]; v1[2] += cz - v2[2];
      } else { qrot(v1, 0, C, P.chQ, C[P.w], C[P.w + 1], C[P.w + 2]); v1[0] += cx; v1[1] += cy; v1[2] += cz; }
      for (let k = 0; k < 3; k++) wp[k] = lerp(wp[k], v1[k], aw); qnlerp(wq, 0, wq, 0, q1, 0, aw);
    }
    if (this.recoil > .001 || this.recoil < -.001) { const r = this.recoil; qypr(q0, 0, r * .05, -r * .16); qmul(wq, 0, wq, 0, q0, 0); qrot(v1, 0, wq, 0, 0, r * .012, -r * .1); wp[0] += v1[0]; wp[1] += v1[1]; wp[2] += v1[2]; }
    this.arm(0, C, W, cx, cy, cz); this.arm(1, C, W, cx, cy, cz);
  }
  arm(s, C, W, cx, cy, cz) {
    const R = this.rig, I = R.ix, q = this.q, p = this.p, bp = R.bp, L = s ? R.armR : R.armL, sh = s ? I.RightShoulder : I.LeftShoulder, ref = s ? REF_R : REF_L, rr = s ? R.refR : R.refL, oH = s ? P.hR : P.hL, oQ = s ? P.hRq : P.hLq, oW = s ? P.hRw : P.hLw, oE = s ? P.eR : P.eL, S2 = I.Spine2;
    let tx, ty, tz; const w = (!s && !W.lh) ? 0 : clamp(C[oW], 0, 1), sh2 = !s && W.shaft;
    // on the weapon
    const d = s ? null : W.lh || [0, 0, 0]; if (sh2) qrot(v1, 0, this.wQ, 0, -REF_R[0] + d[0], REF_R[1] + d[1], REF_R[2] + d[2]); else qrot(v1, 0, this.wQ, 0, ref[0] + (s ? 0 : d[0]), ref[1] + (s ? 0 : d[1]), ref[2] + (s ? 0 : d[2])); tx = this.wPos[0] + v1[0]; ty = this.wPos[1] + v1[1]; tz = this.wPos[2] + v1[2]; qmul(q1, 0, this.wQ, 0, sh2 ? R.refS : rr, 0);
    if (!s && W.lhv) { qypr(q0, 0, 0, 0, -.5); qmul(q0, 0, this.wQ, 0, q0, 0); qmul(q1, 0, q0, 0, rr, 0); }
    if (w < .999) { qrot(v2, 0, C, P.chQ, C[oH], C[oH + 1], C[oH + 2]); tx = lerp(cx + v2[0], tx, w); ty = lerp(cy + v2[1], ty, w); tz = lerp(cz + v2[2], tz, w); qmul(q2, 0, C, P.chQ, C, oQ); qnlerp(q1, 0, q2, 0, q1, 0, w); }
    if (s && W.bow && this.strHand > 0) { const k = this.strHand; qrot(v2, 0, this.wQ, 0, 0, 0, -lerp(.178, .70, this.draw) - .095); tx = lerp(tx, this.wPos[0] + v2[0], k); ty = lerp(ty, this.wPos[1] + v2[1], k); tz = lerp(tz, this.wPos[2] + v2[2], k); qmul(q2, 0, this.wQ, 0, RGRIP, 0); qnlerp(q1, 0, q1, 0, q2, 0, k); }
    // collar bone follows a little when the hand reaches far or high
    const sb = sh * 4, a = R.parent[sh]; qrot(v0, 0, q, a * 4, bp[sh * 3] - bp[a * 3], bp[sh * 3 + 1] - bp[a * 3 + 1], bp[sh * 3 + 2] - bp[a * 3 + 2]); for (let k = 0; k < 3; k++) p[sh * 3 + k] = p[a * 3 + k] + v0[k];
    const ax = bp[L.a * 3] - bp[sh * 3], ay = bp[L.a * 3 + 1] - bp[sh * 3 + 1], az = bp[L.a * 3 + 2] - bp[sh * 3 + 2]; qrot(v0, 0, C, P.chQ, ax, ay, az);
    let ex = tx - p[sh * 3], ey = ty - p[sh * 3 + 1], ez = tz - p[sh * 3 + 2]; const el = Math.hypot(ex, ey, ez) || 1, rl = Math.hypot(ax, ay, az); const k = clamp((el - .33) * 1.1, .06, .42);
    // shortest rotation from the resting direction toward the hand, scaled by k
    let nx = v0[1] * ez - v0[2] * ey, ny = v0[2] * ex - v0[0] * ez, nz = v0[0] * ey - v0[1] * ex; const sn = Math.hypot(nx, ny, nz) / (el * rl), cs = (v0[0] * ex + v0[1] * ey + v0[2] * ez) / (el * rl), an = Math.min(Math.atan2(sn, cs) * k, .5); if (sn > 1e-4) { const m = Math.sin(an / 2) / Math.hypot(nx, ny, nz); q0[0] = nx * m; q0[1] = ny * m; q0[2] = nz * m; q0[3] = Math.cos(an / 2); qmul(q, sb, q0, 0, C, P.chQ); } else qcopy(q, sb, C, P.chQ);
    // elbow pole in chest space
    qrot(v2, 0, C, P.chQ, C[oE], C[oE + 1], C[oE + 2]); this.limb(L, tx, ty, tz, v2[0], v2[1], v2[2], 0);
    const h = L.c, hb = h * 4, fb = L.m * 4; qcopy(q, hb, q1, 0);
    // forearm takes over part of the wrist twist
    qinv(q0, 0, q, fb); qmul(q2, 0, q0, 0, q1, 0); const dx = bp[h * 3] - bp[L.m * 3], dy = bp[h * 3 + 1] - bp[L.m * 3 + 1], dz = bp[h * 3 + 2] - bp[L.m * 3 + 2], dl = L.l2, pr = (q2[0] * dx + q2[1] * dy + q2[2] * dz) / dl; let tw = 2 * Math.atan2(pr, q2[3]); tw = wrap(tw) * .55; const sT = Math.sin(tw / 2) / dl; q3[0] = dx * sT; q3[1] = dy * sT; q3[2] = dz * sT; q3[3] = Math.cos(tw / 2); qmul(q, fb, q, fb, q3, 0);
    // fingers: rigid grip shapes, blended when the hand opens
    const F = R.fingers[s], op = C[s ? P.opR : P.opL], n = F.list.length, A_ = W.cls || s && this.strHand > .5 ? F.fist : F.hold, B_ = F.open;
    for (let i = 0; i < n; i++) { const b = F.list[i], i4 = i * 4, i3 = i * 3; if (op > .01) { qnlerp(q2, 0, A_.gq, i4, B_.gq, i4, op); qmul(q, b * 4, q1, 0, q2, 0); qrot(v0, 0, q1, 0, lerp(A_.gp[i3], B_.gp[i3], op), lerp(A_.gp[i3 + 1], B_.gp[i3 + 1], op), lerp(A_.gp[i3 + 2], B_.gp[i3 + 2], op)); } else { qmul(q, b * 4, q1, 0, A_.gq, i4); qrot(v0, 0, q1, 0, A_.gp[i3], A_.gp[i3 + 1], A_.gp[i3 + 2]); } p[b * 3] = p[h * 3] + v0[0]; p[b * 3 + 1] = p[h * 3 + 1] + v0[1]; p[b * 3 + 2] = p[h * 3 + 2] + v0[2]; }
  }
  // two-bone IK; the bend goes toward the pole direction
  limb(L, tx, ty, tz, kx, ky, kz, leg) {
    const R = this.rig, q = this.q, p = this.p, bp = R.bp, a = L.a, pa = R.parent[a]; qrot(v0, 0, q, pa * 4, bp[a * 3] - bp[pa * 3], bp[a * 3 + 1] - bp[pa * 3 + 1], bp[a * 3 + 2] - bp[pa * 3 + 2]);
    const x = p[a * 3] = p[pa * 3] + v0[0], y = p[a * 3 + 1] = p[pa * 3 + 1] + v0[1], z = p[a * 3 + 2] = p[pa * 3 + 2] + v0[2]; let dx = tx - x, dy = ty - y, dz = tz - z, d = Math.hypot(dx, dy, dz) || 1e-4; const mx = (L.l1 + L.l2) * .998, mn = Math.abs(L.l1 - L.l2) + .06; const D = clamp(d, mn, mx); dx /= d; dy /= d; dz /= d;
    let t = kx * dx + ky * dy + kz * dz; kx -= t * dx; ky -= t * dy; kz -= t * dz; let l = Math.hypot(kx, ky, kz); if (l < 1e-4) { kx = dy; ky = -dx; kz = 0; l = Math.hypot(kx, ky, kz) || 1; } kx /= l; ky /= l; kz /= l;
    const c = clamp((L.l1 * L.l1 + D * D - L.l2 * L.l2) / (2 * L.l1 * D), -1, 1), sn = Math.sqrt(1 - c * c), ux = dx * c + kx * sn, uy = dy * c + ky * sn, uz = dz * c + kz * sn, m = L.m, e = L.c;
    p[m * 3] = x + ux * L.l1; p[m * 3 + 1] = y + uy * L.l1; p[m * 3 + 2] = z + uz * L.l1; p[e * 3] = x + dx * D; p[e * 3 + 1] = y + dy * D; p[e * 3 + 2] = z + dz * D;
    // hinge axis: legs bend forward (k), so x = k cross -d ...; arms the other way round
    let hx = ky * dz - kz * dy, hy = kz * dx - kx * dz, hz = kx * dy - ky * dx;
    qframe(q0, 0, ux, uy, uz, hx, hy, hz); qmul(q, a * 4, q0, 0, L.f1, 0); qframe(q0, 0, p[e * 3] - p[m * 3], p[e * 3 + 1] - p[m * 3 + 1], p[e * 3 + 2] - p[m * 3 + 2], hx, hy, hz); qmul(q, m * 4, q0, 0, L.f2, 0);
  }
  // bone matrices for the GPU (column major, 16 floats per bone)
  write(M) {
    const R = this.rig, n = R.n, q = this.q, p = this.p, bp = R.bp;
    for (let i = 0; i < n; i++) {
      const a = i * 4, x = q[a], y = q[a + 1], z = q[a + 2], w = q[a + 3], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2, o = i * 16, bx = bp[i * 3], by = bp[i * 3 + 1], bz = bp[i * 3 + 2];
      const m0 = 1 - (yy + zz), m1 = xy + wz, m2 = xz - wy, m4 = xy - wz, m5 = 1 - (xx + zz), m6 = yz + wx, m8 = xz + wy, m9 = yz - wx, m10 = 1 - (xx + yy);
      M[o] = m0; M[o + 1] = m1; M[o + 2] = m2; M[o + 3] = 0; M[o + 4] = m4; M[o + 5] = m5; M[o + 6] = m6; M[o + 7] = 0; M[o + 8] = m8; M[o + 9] = m9; M[o + 10] = m10; M[o + 11] = 0;
      M[o + 12] = p[i * 3] - (m0 * bx + m4 * by + m8 * bz); M[o + 13] = p[i * 3 + 1] - (m1 * bx + m5 * by + m9 * bz); M[o + 14] = p[i * 3 + 2] - (m2 * bx + m6 * by + m10 * bz); M[o + 15] = 1;
    }
  }
}

// ------------------------------------------------------------------ timed actions, u = 0..1
const seg = (u, a, b) => clamp((u - a) / (b - a), 0, 1), S01 = x => x * x * (3 - 2 * x);
function leftHand(T_, w, x, y, z, a, b, c, open = 0) { // move the left hand off the weapon toward a chest-space point
  T_[P.hLw] = 1 - w; T_[P.hL] = x; T_[P.hL + 1] = y; T_[P.hL + 2] = z; qypr(T_, P.hLq, b * D2R, a * D2R, c * D2R); T_[P.opL] = open;
}
export const ACTIONS = {
  // magazine out, pouch, new magazine in, bolt
  reload: { f(T_, u, i, A_) {
    const W = WEAPONS[i.weapon] || WEAPONS.m4, m = W.mag; T_[P.aim] *= 1 - S01(seg(u, 0, .12)) * (1 - S01(seg(u, .86, 1)));
    // the rifle comes up in front of the chest, muzzle high and rolled so the magazine well faces the left hand
    const up = S01(seg(u, 0, .14)) * (1 - S01(seg(u, .86, 1))), lie = i.stance === 'prone' ? 1 : 0; qypr(q0, 0, .62, lie ? -1.02 : -.42, .5); qnlerp(T_, P.wQ, T_, P.wQ, q0, 0, up); T_[P.w] = lerp(T_[P.w], -.13, up); T_[P.w + 1] = lerp(T_[P.w + 1], lie ? .02 : -.045, up); T_[P.w + 2] = lerp(T_[P.w + 2], .27, up); qypr(q0, 0, .22 * up, .3 * up); qmul(T_, P.hdQ, T_, P.hdQ, q0, 0);
    // magazine position in chest space
    qrot(v0, 0, T_, P.wQ, m[0] + .06, m[1] - .07, m[2] - .05); const gx = T_[P.w] + v0[0], gy = T_[P.w + 1] + v0[1], gz = T_[P.w + 2] + v0[2], px = .13, py = -.3, pz = .2;
    const a = S01(seg(u, .06, .2)), b = S01(seg(u, .26, .42)), c = S01(seg(u, .5, .66)), d = S01(seg(u, .74, .86)); const k = b * (1 - c); leftHand(T_, a * (1 - d), lerp(gx, px, k), lerp(gy, py, k), lerp(gz, pz, k), lerp(-70, -20, k), lerp(-40, -70, k), 40, .1);
    A_.magOut = u > .24 && u < .62;
  } },
  reloadTube: { base: 'crouch', f(T_, u, i, A_) { T_[P.aim] = 0; qypr(T_, P.wQ, .5, -.55, 0); T_[P.w] = -.06; T_[P.w + 1] = -.12; T_[P.w + 2] = .22; const m = WEAPONS[i.weapon].muzzle; qrot(v0, 0, T_, P.wQ, .06, m[1] - .02, m[2] + .02); const a = S01(seg(u, .05, .2)), b = S01(seg(u, .4, .62)), d = S01(seg(u, .86, .97)); leftHand(T_, a * (1 - d), lerp(.2, T_[P.w] + v0[0], b), lerp(.16, T_[P.w + 1] + v0[1], b), lerp(-.16, T_[P.w + 2] + v0[2], b), -40, -20, 40, .3); A_.rocketIn = u > .8; } },
  throw: { fast: 1, f(T_, u, i) {
    T_[P.aim] = 0; const a = S01(seg(u, 0, .32)), b = S01(seg(u, .42, .56)), c = S01(seg(u, .68, 1)); T_[P.hRw] = 0; const k = a * (1 - c);
    // right arm winds up behind the head and whips forward; the rifle hangs in the left hand
    T_[P.hR] = lerp(-.12, lerp(-.36, -.2, b), k); T_[P.hR + 1] = lerp(-.1, lerp(.22, .24, b), k); T_[P.hR + 2] = lerp(.25, lerp(-.22, .5, b), k); qypr(T_, P.hRq, 0, lerp(-1.2, lerp(-2.6, -.7, b), k), 0); T_[P.eR] = -1; T_[P.eR + 1] = lerp(-.6, .1, k); T_[P.eR + 2] = -.4; T_[P.opR] = b;
    qypr(q0, 0, lerp(0, lerp(-.75, .55, b), k), lerp(0, lerp(-.22, .35, b), k), 0); qmul(T_, P.chQ, q0, 0, T_, P.chQ); T_[P.w] = .1; T_[P.w + 1] = -.22; T_[P.w + 2] = .2; qypr(T_, P.wQ, .9, .5, 0); T_[P.pel + 2] += lerp(0, lerp(-.06, .1, b), k);
  } },
  treat: { base: 'kneelWork', f(T_, u, i, A_) { const t = A_.breath; T_[P.hL] += Math.sin(t * 3.1) * .035; T_[P.hL + 1] += Math.sin(t * 4.3) * .03; T_[P.hR] += Math.sin(t * 3.7 + 1) * .04; T_[P.hR + 1] += Math.max(0, Math.sin(t * 2.2)) * .07; T_[P.hR + 2] += Math.sin(t * 2.9) * .03; } },
  repair: { base: 'kneelWork', f(T_, u, i, A_) { const t = A_.breath, s = Math.max(0, Math.sin(t * 7)); qypr(q0, 0, 0, -.35); qmul(T_, P.chQ, T_, P.chQ, q0, 0); T_[P.hR + 1] += .06 + s * .13; T_[P.hR + 2] += .02 - s * .05; T_[P.opR] = 0; T_[P.hL + 2] += .02; } },
  place: { base: 'kneelWork', f(T_, u) { const k = Math.sin(Math.PI * u); T_[P.hL + 1] -= .12 * k; T_[P.hR + 1] -= .12 * k; T_[P.hL + 2] += .05 * k; T_[P.hR + 2] += .05 * k; } },
  // mortar: take a bomb from the carrier, hang it over the muzzle, drop, duck
  mortar: { base: 'kneelWork', f(T_, u) {
    const a = S01(seg(u, .1, .45)), b = S01(seg(u, .55, .62)), c = S01(seg(u, .66, .95)); qypr(q0, 0, 0, lerp(-.5, .15, b * (1 - c))); qmul(T_, P.chQ, T_, P.chQ, q0, 0); qypr(q0, 0, 0, lerp(-.6, .25, b * (1 - c))); qmul(T_, P.hdQ, T_, P.hdQ, q0, 0);
    const k = a * (1 - b); T_[P.hR] = lerp(-.16, -.0, k); T_[P.hR + 1] = lerp(-.24, .16, k); T_[P.hR + 2] = lerp(.22, .5, k); T_[P.hL] = lerp(.16, .1, k); T_[P.hL + 1] = lerp(-.2, .08, k); T_[P.hL + 2] = lerp(.3, .5, k); const cov = b * (1 - c); T_[P.hR] = lerp(T_[P.hR], -.13, cov); T_[P.hR + 1] = lerp(T_[P.hR + 1], .22, cov); T_[P.hR + 2] = lerp(T_[P.hR + 2], .12, cov); T_[P.hL] = lerp(T_[P.hL], .13, cov); T_[P.hL + 1] = lerp(T_[P.hL + 1], .22, cov); T_[P.hL + 2] = lerp(T_[P.hL + 2], .12, cov);
  } },
  signal: { f(T_, u) { const k = Math.sin(Math.PI * u); leftHand(T_, S01(clamp(k * 2.5, 0, 1)), .3, .28 + Math.sin(u * 18) * .05, .3, -120, 0, 0, 1); T_[P.eL] = 1; T_[P.eL + 1] = -.3; } },
  vault: { f(T_, u) { const k = Math.sin(Math.PI * u); T_[P.pel + 1] += k * .12; qypr(q0, 0, 0, .55 * k); qmul(T_, P.chQ, T_, P.chQ, q0, 0); T_[P.fL + 1] += k * .55; T_[P.fR + 1] += Math.sin(Math.PI * clamp(u * 1.5 - .5, 0, 1)) * .6; leftHand(T_, k, .2, -.45, .4, -60, 0, 0, 1); } },
  slide: { fast: 1, f(T_, u) { const k = Math.sin(Math.PI * clamp(u * 1.15, 0, 1)); T_[P.pel + 1] = lerp(T_[P.pel + 1], .3, k); qypr(q0, 0, 0, -.55 * k); qmul(T_, P.pelQ, T_, P.pelQ, q0, 0); T_[P.fL + 2] += .5 * k; T_[P.fL + 1] += .06 * k; } },
};

// ------------------------------------------------------------------ ragdoll
// 14 verlet points; the body falls the way it was moving and hit, then rests on the ground and freezes.
const RP = ['pel', 'ch', 'hd', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hiL', 'hiR', 'knL', 'knR', 'anL', 'anR'], RN = RP.length, RI = Object.fromEntries(RP.map((n, i) => [n, i]));
const RB = ['Hips', 'Spine2', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'], RR = [.13, .15, .13, .1, .1, .055, .055, .04, .04, .12, .12, .075, .075, .07, .07], RM = [3, 3, 1.4, 1.6, 1.6, .7, .7, .5, .5, 2, 2, 1.2, 1.2, .8, .8];
const LINKS = [['pel', 'ch'], ['ch', 'hd'], ['ch', 'shL'], ['ch', 'shR'], ['shL', 'shR'], ['shL', 'elL'], ['elL', 'haL'], ['shR', 'elR'], ['elR', 'haR'], ['pel', 'hiL'], ['pel', 'hiR'], ['hiL', 'hiR'], ['hiL', 'knL'], ['knL', 'anL'], ['hiR', 'knR'], ['knR', 'anR'], ['shL', 'hiL'], ['shR', 'hiR'], ['shL', 'hiR'], ['shR', 'hiL'], ['shL', 'pel'], ['shR', 'pel'], ['hd', 'shL'], ['hd', 'shR'], ['ch', 'hiL'], ['ch', 'hiR']].map(([a, b]) => [RI[a], RI[b]]);
export class Ragdoll {
  // model-space simulation; G(lx,lz) ground height in model space
  constructor(anim, G, vel, imp, impAt, power = 1) {
    const p = anim.p, I = anim.rig.ix; this.rig = anim.rig; this.G = G; this.x = new Float32Array(RN * 3); this.o = new Float32Array(RN * 3); this.t = 0; this.rest = 0; this.done = false; this.anim = anim; const h = this.h = 1 / 60;
    for (let i = 0; i < RN; i++) { const b = I[RB[i]] * 3; for (let k = 0; k < 3; k++) { this.x[i * 3 + k] = p[b + k]; } if (i === 2) this.x[i * 3 + 1] += .08; }
    // the front of the body, remembered per segment for the output frames
    this.L = LINKS.map(([a, b]) => { const r = this.bindLen(a, b); return r; });
    for (let i = 0; i < RN; i++) { const y = this.x[i * 3 + 1], w = clamp(1.25 - Math.abs(y - impAt) * 1.6, .12, 1.2) * power; for (let k = 0; k < 3; k++) this.o[i * 3 + k] = this.x[i * 3 + k] - (vel[k] + imp[k] * w + (Math.random() - .5) * .5) * h; }
    this.stiff = 1; this.acc = 0; this.last = new Float32Array(P.N); this.last.set(anim.cur); this.kneeF = [0, 0];
  }
  bindLen(a, b) { const bp = this.rig.bp, I = this.rig.ix, A_ = I[RB[a]] * 3, B = I[RB[b]] * 3; let y = 0; if (a === 2) y = -.08; if (b === 2) y = .08; return Math.hypot(bp[A_] - bp[B], bp[A_ + 1] - bp[B + 1] - y, bp[A_ + 2] - bp[B + 2]); }
  step(dt) {
    if (this.done) return; this.acc = Math.min(this.acc + dt, .1);
    while (this.acc >= this.h) { this.acc -= this.h; this.sub(); }
    this.t += dt; if (this.t > 1 && this.rest > .5 || this.t > 7) this.done = true;
  }
  // walls, trunks and vehicles stop a falling body: `solid(p)` moves a point {x,y,z} (model space) out of them
  walls() { const x = this.x, o = this.o, q = this.wq || (this.wq = { x: 0, y: 0, z: 0 }); for (let i = 0; i < RN; i++) { const a = i * 3; q.x = x[a]; q.y = x[a + 1]; q.z = x[a + 2]; if (this.solid(q, RR[i])) { x[a] = q.x; x[a + 2] = q.z; o[a] = lerp(o[a], q.x, .8); o[a + 2] = lerp(o[a + 2], q.z, .8); } } }
  sub() {
    if (this.solid && (this.wn = (this.wn || 0) + 1) % 2 === 0) this.walls();
    const x = this.x, o = this.o, h = this.h, g = -9.8 * h * h; let mv = 0;
    for (let i = 0; i < RN; i++) { const a = i * 3; for (let k = 0; k < 3; k++) { const c = x[a + k]; let v = (c - o[a + k]) * .992; if (this.t > 2.2) v *= .93; v = clamp(v, -.22, .22); o[a + k] = c; x[a + k] = c + v + (k === 1 ? g : 0); mv = Math.max(mv, Math.abs(v)); } }
    for (let it = 0; it < 7; it++) {
      for (let l = 0; l < LINKS.length; l++) this.link(LINKS[l][0], LINKS[l][1], this.L[l], 1);
      // keep knees, elbows and neck from folding through
      this.min(RI.hiL, RI.anL, .42); this.min(RI.hiR, RI.anR, .42); this.min(RI.shL, RI.haL, .22); this.min(RI.shR, RI.haR, .22); this.min(RI.knL, RI.knR, .17); this.min(RI.anL, RI.anR, .14); this.min(RI.hd, RI.pel, .5); this.min(RI.haL, RI.pel, .2); this.min(RI.haR, RI.pel, .2); this.min(RI.knL, RI.ch, .38); this.min(RI.knR, RI.ch, .38); this.min(RI.elL, RI.pel, .2); this.min(RI.elR, RI.pel, .2);
      this.hinge(RI.hiL, RI.knL, RI.anL); this.hinge(RI.hiR, RI.knR, RI.anR);
      for (let i = 0; i < RN; i++) { const a = i * 3, y = this.G(x[a], x[a + 2]) + RR[i]; if (x[a + 1] < y) { x[a + 1] = y; const f = i > 12 ? .55 : .42; o[a] = lerp(o[a], x[a], f); o[a + 2] = lerp(o[a + 2], x[a + 2], f); const vy = x[a + 1] - o[a + 1]; if (vy < 0) o[a + 1] = x[a + 1] + vy * .12; else o[a + 1] = lerp(o[a + 1], x[a + 1], .8); } }
    }
    this.rest = mv < .0035 ? this.rest + h : 0;
  }
  link(a, b, L, k) { const x = this.x, A_ = a * 3, B = b * 3, dx = x[B] - x[A_], dy = x[B + 1] - x[A_ + 1], dz = x[B + 2] - x[A_ + 2], d = Math.hypot(dx, dy, dz) || 1e-5, ma = 1 / RM[a], mb = 1 / RM[b], f = (d - L) / d * k / (ma + mb); x[A_] += dx * f * ma; x[A_ + 1] += dy * f * ma; x[A_ + 2] += dz * f * ma; x[B] -= dx * f * mb; x[B + 1] -= dy * f * mb; x[B + 2] -= dz * f * mb; }
  min(a, b, L) { const x = this.x, A_ = a * 3, B = b * 3; if (Math.hypot(x[B] - x[A_], x[B + 1] - x[A_ + 1], x[B + 2] - x[A_ + 2]) < L) this.link(a, b, L, .6); }
  // knees only bend forward: push the knee to the front side of the hip-ankle line
  hinge(h, k, a) {
    const x = this.x, H = h * 3, K = k * 3, A_ = a * 3, f = this.front(); const mx = (x[H] + x[A_]) / 2, my = (x[H + 1] + x[A_ + 1]) / 2, mz = (x[H + 2] + x[A_ + 2]) / 2, d = (x[K] - mx) * f[0] + (x[K + 1] - my) * f[1] + (x[K + 2] - mz) * f[2];
    if (d < .01) { const e = (.01 - d) * .5; for (let i = 0; i < 3; i++) { x[K + i] += f[i] * e; x[H + i] -= f[i] * e * .3; x[A_ + i] -= f[i] * e * .4; } }
  }
  front() { // forward direction of the pelvis = left x up
    const x = this.x, a = RI.hiL * 3, b = RI.hiR * 3, c = RI.ch * 3, p = RI.pel * 3; const lx = x[a] - x[b], ly = x[a + 1] - x[b + 1], lz = x[a + 2] - x[b + 2], ux = x[c] - x[p], uy = x[c + 1] - x[p + 1], uz = x[c + 2] - x[p + 2]; let fx = ly * uz - lz * uy, fy = lz * ux - lx * uz, fz = lx * uy - ly * ux; const l = Math.hypot(fx, fy, fz) || 1; const f = this._f || (this._f = [0, 0, 0]); f[0] = fx / l; f[1] = fy / l; f[2] = fz / l; return f;
  }
  toPose(C) {
    if (this.done && this.posed) return; if (this.done) this.posed = true;
    const x = this.x, b = i => i * 3, V = (o, i, j) => { o[0] = x[b(j)] - x[b(i)]; o[1] = x[b(j) + 1] - x[b(i) + 1]; o[2] = x[b(j) + 2] - x[b(i) + 2]; }, bp = this.rig.bp, I = this.rig.ix;
    if (!this.inv) { const f = (n1, n2, hx) => { const a = I[n1] * 3, c = I[n2] * 3, q = new Float32Array(4); qframe(q, 0, bp[c] - bp[a], bp[c + 1] - bp[a + 1], bp[c + 2] - bp[a + 2], ...hx); qinv(q, 0, q, 0); return q; }; this.inv = { pel: f('Hips', 'Spine2', [1, 0, 0]), ch: f('Hips', 'Spine2', [1, 0, 0]), hd: f('Spine2', 'Head', [1, 0, 0]), shL: f('LeftLeg', 'LeftFoot', [1, 0, 0]), shR: f('RightLeg', 'RightFoot', [1, 0, 0]), faL: f('LeftForeArm', 'LeftHand', [-1, 0, .2]), faR: f('RightForeArm', 'RightHand', [-1, 0, -.2]) }; }
    const u = v0, r = v1, q = q0;
    C[P.pel] = x[0]; C[P.pel + 1] = x[1]; C[P.pel + 2] = x[2]; V(u, 0, 1); V(r, RI.hiR, RI.hiL); qframe(q, 0, u[0], u[1], u[2], r[0], r[1], r[2]); qmul(C, P.pelQ, q, 0, this.inv.pel, 0); V(r, RI.shR, RI.shL); qframe(q, 0, u[0], u[1], u[2], r[0], r[1], r[2]); qmul(C, P.chQ, q, 0, this.inv.ch, 0);
    V(u, 1, 2); qframe(q, 0, u[0], u[1], u[2], r[0], r[1], r[2]); qmul(C, P.hdQ, q, 0, this.inv.hd, 0);
    const f = this.front();
    for (let s = 0; s < 2; s++) {
      const kn = s ? RI.knR : RI.knL, an = s ? RI.anR : RI.anL, hi = s ? RI.hiR : RI.hiL, o = s ? P.fR : P.fL, oq = s ? P.fRq : P.fLq, ok = s ? P.kR : P.kL; for (let k = 0; k < 3; k++) { C[o + k] = x[b(an) + k]; C[ok + k] = x[b(kn) + k] * 2 - x[b(hi) + k] - x[b(an) + k] + f[k] * .06; }
      // foot hangs from the shin, toes slightly pointed and rolled outward
      V(u, kn, an); const kx = C[ok], ky = C[ok + 1], kz = C[ok + 2]; r[0] = -(ky * u[2] - kz * u[1]); r[1] = -(kz * u[0] - kx * u[2]); r[2] = -(kx * u[1] - ky * u[0]); qframe(q, 0, u[0], u[1], u[2], -r[0], -r[1], -r[2]); qrot(v2, 0, q, 0, 1, 0, 0); if (v2[0] * (x[b(RI.hiL)] - x[b(RI.hiR)]) + v2[1] * (x[b(RI.hiL) + 1] - x[b(RI.hiR) + 1]) + v2[2] * (x[b(RI.hiL) + 2] - x[b(RI.hiR) + 2]) < 0) qframe(q, 0, u[0], u[1], u[2], r[0], r[1], r[2]);
      qmul(q1, 0, q, 0, s ? this.inv.shR : this.inv.shL, 0); qypr(q2, 0, (s ? -1 : 1) * .5, .55); qmul(C, oq, q1, 0, q2, 0);
    }
    // arms: free hands following the forearm
    qinv(q3, 0, C, P.chQ); const cp = this.anim.p, S2 = I.Spine2; const cx = C[P.pel], bh = I.Hips * 3, bc = S2 * 3; qrot(v2, 0, C, P.pelQ, bp[bc] - bp[bh], bp[bc + 1] - bp[bh + 1], bp[bc + 2] - bp[bh + 2]); const ox = C[P.pel] + v2[0], oy = C[P.pel + 1] + v2[1], oz = C[P.pel + 2] + v2[2];
    for (let s = 0; s < 2; s++) {
      const sh = s ? RI.shR : RI.shL, el = s ? RI.elR : RI.elL, ha = s ? RI.haR : RI.haL, o = s ? P.hR : P.hL, oq = s ? P.hRq : P.hLq, oe = s ? P.eR : P.eL; qrot(C, o, q3, 0, x[b(ha)] - ox, x[b(ha) + 1] - oy, x[b(ha) + 2] - oz); C[s ? P.hRw : P.hLw] = 0; C[s ? P.opR : P.opL] = .55; const ex = x[b(el)] * 2 - x[b(sh)] - x[b(ha)], ey = x[b(el) + 1] * 2 - x[b(sh) + 1] - x[b(ha) + 1], ez = x[b(el) + 2] * 2 - x[b(sh) + 2] - x[b(ha) + 2]; const l = Math.hypot(ex, ey, ez) || 1; qrot(C, oe, q3, 0, ex / l - f[0] * .35, ey / l - f[1] * .35, ez / l - f[2] * .35);
      V(u, el, ha); qframe(q, 0, u[0], u[1], u[2], -(x[b(RI.shL)] - x[b(RI.shR)]), -(x[b(RI.shL) + 1] - x[b(RI.shR) + 1]), -(x[b(RI.shL) + 2] - x[b(RI.shR) + 2])); qmul(q1, 0, q, 0, s ? this.inv.faR : this.inv.faL, 0); qypr(q2, 0, 0, .25); qmul(q1, 0, q1, 0, q2, 0); qmul(C, oq, q3, 0, q1, 0);
    }
    C[P.aim] = 0; C[P.conf] = 0;
  }
}
// hand a body over from the ragdoll to an authored lying pose: returns the yaw the root should take
export function ragdollYaw(anim) { const x = anim.rag.x, h = RI.hd * 3, p = RI.pel * 3, dx = x[h] - x[p], dz = x[h + 2] - x[p + 2], up = anim.rag.front()[1] > 0; return { yaw: Math.atan2(dx, dz) + (up ? Math.PI : 0), faceUp: up, px: x[p], pz: x[p + 2] }; }
