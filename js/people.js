// people.js: turns the rig + model files into renderable soldiers (used by war.js and the test pages)
import * as T from 'three';
import * as MD from './models.js';
import { getBody, freeBody } from './bodies.js';
import { breathe } from './work.js';
import { Rig, Gait, SoldierAnim, buildPoses, WEAPONS, P, HOOK } from './soldier.js';
import { MEN as WSTMEN } from './data-wasteland.js';
import { MEDLOOK, medPoses, medKey, medKit, loadMed } from './knights.js';

// which pieces of kit each kind of soldier wears
const BASE = ['boots', 'helmet', 'face', 'eyes', 'mask', 'uniform', 'gloves', 'pouch', 'mags'];
export const LOOKS = {
  rifleman: { gear: [...BASE, 'nvg'], camo: 1, tint: [.92, .95, .85], webbing: [.9, .95, .8], weapon: 'm4' },
  gunner: { gear: [...BASE, 'ammo', 'pack'], camo: 1, tint: [.8, .82, .7], webbing: [.75, .7, .55], weapon: 'm249', h: 1.03, w: 1.05 },
  sniper: { gear: [...BASE.filter(x => x !== 'mags'), 'ghillie'], camo: 1, tint: [.62, .6, .42], webbing: [.5, .5, .36], weapon: 'm95', h: .99 },
  antitank: { gear: [...BASE, 'rockets'], camo: 1, tint: [1, .9, .74], webbing: [1.05, .92, .66], weapon: 'rpg' },
  antiair: { gear: [...BASE, 'tube', 'nvg'], camo: 0, tint: [.9, .92, .7], webbing: [.8, .84, .62], weapon: 'stinger' },
  medic: { gear: [...BASE, 'pack', 'medic'], camo: 0, tint: [1.05, 1.02, .8], webbing: [.95, .9, .72], weapon: 'ak', h: .98 },
  engineer: { gear: [...BASE, 'pack'], camo: 0, tint: [1.5, 1.22, .84], webbing: [1.25, 1, .68], weapon: 'ak', h: 1.01, w: 1.03 },
  mortar: { gear: [...BASE, 'bombs'], camo: 1, tint: [.9, .84, .7], webbing: [.9, .84, .62], weapon: 'ak' },
  // near future: own bodies and guns from fut_men.bin (own = with its texture sheet; dome and exo frame are plain and go over the ordinary uniform)
  lancer: { gear: ['lancer', 'jets', 'hands'], own: 1, camo: 0, tint: [1, 1, 1], webbing: [1, 1, 1], weapon: 'beam', h: 1.07, w: 1.05 },
  aegis: { gear: ['aegis', 'field', 'hands'], own: 1, camo: 0, tint: [1, 1, 1], webbing: [1, 1, 1], weapon: 'carb', h: 1.1, w: 1.09 },
  phantom: { gear: ['boots', 'uniform', 'gloves', 'pouch', 'dome', 'exo'], camo: 0, tint: [.42, .44, .43], webbing: [.42, .43, .4], weapon: 'carb', h: 1.02 },
  // the aliens: own bodies and guns from alien_men.bin
  husk: { gear: ['husk', 'huskhead'], own: 'alien', camo: 0, tint: [1, 1, 1], webbing: [1, 1, 1], weapon: 'lash', h: 1.08, w: 1.02 },
  longeye: { gear: ['husk', 'longhead', 'cape'], own: 'alien', camo: 0, tint: [1, 1, 1], webbing: [1, 1, 1], weapon: 'needle', h: 1.12, w: .97 },
  ...WSTMEN,
  crew: { gear: ['boots', 'helmet', 'face', 'eyes', 'mask', 'uniform', 'gloves'], camo: 0, tint: [.62, .66, .52], webbing: [.5, .52, .44], weapon: 'pistol', h: .97 },
};
// small differences between men of the same trade: +piece adds, -piece leaves out
const KITS = { rifleman: ['', '-nvg', '+pack', '-nvg +pack', '+pack', '-nvg +pack'], gunner: ['', '+nvg'], sniper: [''], antitank: ['', '+nvg'], antiair: ['', '-nvg'], medic: ['', '+nvg'], engineer: ['', '+nvg'], mortar: ['', ''], crew: [''], lancer: [''], aegis: [''], husk: [''], longeye: [''], purger: [''], warden: [''], phantom: ['', '-pouch'] };
export const kitOf = (kind, n) => { const k = KITS[kind] || [''], v = k[n % k.length]; let g = LOOKS[kind].gear; for (const w of v.split(' ')) if (w) g = w[0] === '-' ? g.filter(x => x !== w.slice(1)) : g.includes(w.slice(1)) ? g : [...g, w.slice(1)]; return g; };
// recognition colours: both upper arms, a band around the helmet, a panel on the back
export function soldierBands(rig, look, own) {
  if (look.own === 'alien') return [];
  const b = rig.bp, i = rig.ix, at = (n, k) => b[i[n] * 3 + k], arm = (s) => { const A = s + 'Arm', B = s + 'ForeArm', d = [0, 1, 2].map(k => at(B, k) - at(A, k)); return { c: [0, 1, 2].map(k => at(A, k) + d[k] * .5), h: [.13, .038, .13], dir: d }; };
  if (look.own === 'waste') return [...['Left', 'Right'].map(k => ({ ...arm(k), g: .67, h: [.16, .05, .16] })), { g: .67, c: [0, 1.74, .02], h: [.2, .02, .2], r: [.12, 0, 0] }, { g: .33, c: [0, 1.30, -.33], h: [.2, .035, .16] }];
  if (own) return [...['Left', 'Right'].map(k => ({ ...arm(k), g: .67, h: [.14, .045, .14] })), { g: .67, c: [0, own === 'aegis' ? 1.79 : 1.735, .02], h: [.2, .016, .2], r: [.12, 0, 0] }, { g: .33, c: [0, 1.36, -.25], h: [.085, .03, .17] }];
  return [arm('Left'), arm('Right'), { g: .67, c: [0, 1.725, .02], h: [.2, .013, .2], r: [.12, 0, 0] }, { g: .33, c: [0, 1.36, -.25], h: [.085, .03, .17] }];
}
Object.assign(LOOKS, MEDLOOK); HOOK.key = medKey;
let kit = null;
export async function loadPeople() {
  if (!kit) kit = (async () => {
    await MD.initMaterials(); buildPoses(); medPoses();
    const [S, W, F, M, AL, WS, g] = await Promise.all([MD.loadBin('soldier'), MD.loadBin('weapons'), MD.loadBin('weapons_far'), MD.loadBin('fut_men'), MD.loadBin('alien_men'), MD.loadBin('waste_men'), fetch(new URL('../assets/units/gait.json', import.meta.url)).then(r => r.json())]);
    const rig = new Rig(S.meta), gait = new Gait(g), geo = {}, wgeo = {}, looks = {}, wmat = MD.dress(MD.material(false), MD.look({ tex: W.tex, dirt: .25, dirtH: -5, detailScale: 6, detailAmp: .12, gain: 1.5 })), fmat = MD.dress(MD.material(false), MD.look({ tex: M.tex, dirt: .25, dirtH: -5, detailScale: 6, detailAmp: .12, gain: 1.5 })), smat = MD.dress(MD.material(false), MD.look({ tex: WS.tex, dirt: .35, dirtH: -5, detailScale: 6, detailAmp: .14, gain: 1.35 })), amat = MD.dress(MD.material(false), MD.look({ tex: AL.tex, dirt: .1, dirtH: -5, detailScale: 6, detailAmp: .05, gain: 1, gloss: 1 })); amat.userData.u.uGlow.value.set(.62, .80, .74, .9);
    // One vertex buffer for everybody: body, all kit and (without texture) all weapons. From about 18 m on, a soldier with
    // his weapon is a single mesh; only close up the weapon is a mesh of its own.
    const V0 = S.geo.position.count, V1 = V0 + F.geo.position.count, V2 = V1 + M.geo.position.count, V3 = V2 + AL.geo.position.count, N = V3 + WS.geo.position.count, all = {}; for (const k in S.geo) { const A = S.geo[k], n = A.itemSize, a = new A.array.constructor(N * n); a.set(A.array); a.set(F.geo[k].array, V0 * n); a.set(M.geo[k].array, V1 * n); a.set(AL.geo[k].array, V2 * n); a.set(WS.geo[k].array, V3 * n); all[k] = new T.BufferAttribute(a, n, A.normalized); if (k === 'skinIndex') for (let i = V0; i < V1; i++) a[i * 4] = rig.n; }
    const Ix = N > 65535 ? Uint32Array : Uint16Array, G = S.meta.groups, FG = F.meta.groups, MG = M.meta.groups, AG = AL.meta.groups, SG = WS.meta.groups;
    const K = {
      S, W, M, rig, gait, wmat, fmat, amat, smat, all,
      body(kind, n = 0) { const L = LOOKS[kind], g = kitOf(kind, n), w = WEAPONS[L.weapon], arms = w ? [...w.parts, ...(w.rocket ? [w.rocket] : [])].map(x => MG[x] && !L.own ? x + 'f' : x).filter(x => FG[x] || MG[x] || AG[x] || SG[x]) : [], k = g.join() + '|' + arms.join(); if (geo[k]) return geo[k]; const lods = [], out = [];
        for (let l = 0; l < 3; l++) { const s0 = out.length; for (const q of g) { const B = SG[q] ? WS : AG[q] ? AL : MG[q] ? M : S, o = SG[q] ? V3 : AG[q] ? V2 : MG[q] ? V1 : 0, D = SG[q] || AG[q] || MG[q] || G[q], [a, c] = B.lods[D[Math.min(l, D.length - 1)]]; for (let i = 0; i < c; i++) out.push(B.index[a + i] + o); } if (l) for (const q of arms) { if (SG[q]) { const [a, c] = WS.lods[SG[q][l]]; for (let i = 0; i < c; i++) out.push(WS.index[a + i] + V3); continue; } if (AG[q]) { const [a, c] = AL.lods[AG[q][l]]; for (let i = 0; i < c; i++) out.push(AL.index[a + i] + V2); continue; } if (MG[q]) { const [a, c] = M.lods[MG[q][l]]; for (let i = 0; i < c; i++) out.push(M.index[a + i] + V1); continue; } const [a, c] = F.lods[FG[q][l - 1]]; for (let i = 0; i < c; i++) out.push(F.index[a + i] + V0); } lods.push([s0, out.length - s0]); }
        return geo[k] = MD.geometry({ geo: all }, new T.BufferAttribute(Ix.from(out), 1), lods, 1.25, .8); },
      look(kind) { if (!looks[kind]) { const L = LOOKS[kind]; looks[kind] = MD.look({ tex: L.own === 'waste' ? WS.tex : L.own === 'alien' ? AL.tex : L.own ? M.tex : S.tex, soldier: true, gloss: L.own === 'alien' ? 1 : 0, camoMap: !!L.camo, bands: soldierBands(rig, L, L.own && kind), tint: L.tint, gear: L.webbing, dirtH: .55, dirt: .8, detailScale: 3.2, detailAmp: L.own === 'alien' ? .05 : .16, gain: L.own === 'alien' ? 1.05 : 1.4, splat: 2.6 }); } return looks[kind]; },
      weapon(names) { const k = names.join('+'); if (!wgeo[k]) { const B = SG[names[0]] ? WS : AG[names[0]] ? AL : MG[names[0]] ? M : W, x = MD.groupIndex(B, names); wgeo[k] = MD.geometry(B, x.index, x.lods, 1, .1); } return wgeo[k]; },
      // everything that can ever be drawn, made while the loading bar runs
      async everything() { const out = []; for (const kind in LOOKS) { if (LOOKS[kind].own === 'med') continue; K.look(kind); for (let i = 0; i < KITS[kind].length; i++) { out.push(K.body(kind, i)); await breathe(); } } for (const w of Object.values(WEAPONS)) { if (w.parts.length && !W.meta.groups[w.parts[0]] && !MG[w.parts[0]] && !AG[w.parts[0]] && !SG[w.parts[0]]) continue; if (w.parts.length) out.push(K.weapon(w.parts)); if (w.rocket) out.push(K.weapon([w.rocket])); } for (const w of ['missile', 'rocket', 'bomb', 'grenade', 'mortar']) out.push(K.weapon([w])); return [...new Set(out)]; },
    };
    return K;
  })();
  return kit;
}
// one visible soldier: skinned body + rigid weapon
export class Soldier {
  constructor(K, kind, teamColor, seed, ghost = false) {
    const L = LOOKS[kind]; if (L.own === 'med') K = medKit; this.K = K; this.kind = kind; this.look = L; this.bodyRef = getBody(ghost ? 'ghostM' : 'man'); this.mat = MD.dress(this.bodyRef.mat, K.look(kind)); this.U = this.mat.userData.u; this.U.uTeam.value.copy(teamColor); if (L.own === 'alien') { const t = teamColor, m = Math.max(t.r, t.g, t.b, .01); this.U.uGlow.value.set(.36 + t.r / m * .55, .60 + t.g / m * .30, .52 + t.b / m * .42, .9); }
    const q = k => (seed * k + k * .137) % 1, U = this.U, b = .84 + q(7.13) * .3, w = (q(11.7) - .5) * .14; U.uVar.value.setRGB(b * (1 + w), b * (1 + w * .2), b * (1 - w)); U.uBandWear.value = .5 + q(5.3) * .8; U.uDirt.value *= .5 + q(17.9) * .9; U.uMud.value.set(.56 + q(23.3) * .3, .1 + q(8.1) * .3, .2 + q(3.1) * .35, .46 + q(9.7) * .22); U.uKnee.value = .12 + q(13.9) * .4;
    const g = K.body(kind, this.n0 = Math.floor(q(29.1) * 60)), m = this.mesh = this.bodyRef.mesh; m.geometry = g; m.boundingSphere = g.boundingSphere; m.boundingBox = g.boundingBox; m.lod = 0; m.visible = true; m.castShadow = m.receiveShadow = true; this.anim = new SoldierAnim(K.rig, K.gait, seed * 31.7); this.anim.scale = (L.h || 1) * (.962 + q(3.7) * .076); this.wide = (L.w || 1) * (.97 + q(19.3) * .08);
    this.group = new T.Group(); this.group.matrixAutoUpdate = false; this.group.add(m); this.wmesh = null; this.gun = MD.lodMesh(new T.Mesh(m.geometry, K.wmat)); this.gun.matrixAutoUpdate = false; this.gun.castShadow = false; this.gun.receiveShadow = true; this.setWeapon(L.weapon);
  }
  /** the same man without his shield */
  reface() { const g = this.K.body(this.kind, this.n0, this.bare), m = this.mesh; m.geometry = g; m.boundingSphere = g.boundingSphere; m.boundingBox = g.boundingBox; }
  free() { this.group.remove(this.mesh); freeBody(this.bodyRef); }
  setWeapon(w) {
    this.weapon = w; this.anim.in.weapon = w; this.anim.in.tube = w === 'rpg' || w === 'stinger'; this.rocket = null; for (const c of [...this.gun.children]) this.gun.remove(c); const W = WEAPONS[w]; if (!W || !W.parts.length) { this.group.remove(this.gun); this.wmesh = null; return; }
    this.wmesh = this.gun; this.gun.geometry = this.K.weapon(W.parts); this.gun.material = W.waste ? this.K.smat : W.al ? this.K.amat : W.fut ? this.K.fmat : this.K.wmat; this.group.add(this.gun);
    if (W.bow) this.string();
    if (W.rocket) { this.rocket = MD.lodMesh(new T.Mesh(this.K.weapon([W.rocket]), this.K.wmat)); this.rocket.matrixAutoUpdate = false; this.gun.add(this.rocket); }
  }
  /** the string of a bow is two threads from the nocks to the fingers, and an arrow that lies on it */
  string() { const M = n => { const m = MD.lodMesh(new T.Mesh(this.K.weapon([n]), this.K.wmat)); m.matrixAutoUpdate = false; m.castShadow = false; this.gun.add(m); return m; }; this.cord = [M('string'), M('string'), M('arrow')]; }
  bend() { const a = this.anim, d = .178 + (.70 - .178) * (a.draw || 0), C = this.cord; for (let i = 0; i < 2; i++) { const y = i ? -.955 : .955; _p.set(0, -y, .178 - d + .0); const z = -.178, dy = -y, dz = -d - z, l = Math.hypot(dy, dz); _q.setFromUnitVectors(_y, _p.set(0, dy / l, dz / l)); C[i].matrix.compose(_p.set(0, y, z), _q, _v.set(.0017, l, .0017)); C[i].matrixWorldNeedsUpdate = true; } C[2].visible = !!a.nock; C[2].matrix.identity().setPosition(.012, 0, -d); C[2].matrixWorldNeedsUpdate = true; }
  // near: own weapon mesh with texture; further away the weapon is part of the body mesh
  detail(l, near) { const own = this.weapon === this.look.weapon && !this.dropped; this.mesh.lod = l; if (this.wmesh) { this.wmesh.visible = l === 0 || !own && near; this.wmesh.lod = l; } if (this.rocket) this.rocket.lod = l; if (this.cord) for (const c of this.cord) c.lod = l; }
  move(x, y, z, yaw) {
    const s = this.anim.scale, g = this.group.matrix, e = g.elements, c = Math.cos(yaw), n = Math.sin(yaw), w = s * this.wide; e[0] = c * w; e[1] = 0; e[2] = -n * w; e[4] = 0; e[5] = s; e[6] = 0; e[8] = n * w; e[9] = 0; e[10] = c * w; e[12] = x; e[13] = y; e[14] = z;
    this.group.matrixWorldNeedsUpdate = true; this.group.updateMatrixWorld(true);
  }
  /** the big shield of a crossbowman: on his back, or standing in the ground where he left it (`plant`: x, y, z, yaw) */
  gear(M, o, x, y, z, yaw) { const q = this.plant; if (q) { const s = this.anim.scale, w = s * this.wide; _m.makeRotationY(yaw).setPosition(x, y, z).scale(_p.set(w, s, w)).invert(); _n.makeRotationY(q.yaw).setPosition(q.x, q.y, q.z); _m.multiply(_n); _n.makeRotationX(-.16); _m.multiply(_n); } else _m.fromArray(M, this.K.rig.ix.Spine2 * 16).multiply(BACK); _m.toArray(M, o); }
  // place in the world and push bones
  sync(x, y, z, yaw) {
    const a = this.anim, M = this.mesh.skeleton.boneMatrices, o = this.K.rig.n * 16; a.write(M); if (this.wmesh && !this.dropped) { _q.fromArray(a.wQ); this.wmesh.matrix.compose(_p.fromArray(a.wPos), _q, this.short ? _z.set(1, this.short, 1) : _s); }
    if (this.weapon === this.look.weapon && !this.dropped && this.wmesh) this.wmesh.matrix.toArray(M, o); else for (let i = 0; i < 16; i++) M[o + i] = i === 15 ? 1 : 0;
    if (this.look.own === 'med') this.gear(M, o + 16, x, y, z, yaw); if (this.cord) this.bend();
    this.mesh.skeleton.boneTexture.needsUpdate = true; this.move(x, y, z, yaw);
  }
}
const _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(1, 1, 1), _v = new T.Vector3(), _z = new T.Vector3(), _y = new T.Vector3(0, 1, 0), _m = new T.Matrix4(), _n = new T.Matrix4(), BACK = new T.Matrix4().compose(new T.Vector3(0, .52, -.072), new T.Quaternion().setFromEuler(new T.Euler(-.06, Math.PI, 0)), new T.Vector3(.94, .94, .94));
