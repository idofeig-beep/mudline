// bodies.js: ready-made skinned meshes. Each one has its own material and bone texture that the graphics card already
// knows, so a new soldier, tank or wreck never has to wait for anything. Used ones come back and are dressed again.
import * as T from 'three';
import * as MD from './models.js';
// a skeleton stand-in: three.js only needs a bone texture, the matrices come from SoldierAnim.write() / Vehicle.sync()
class Bones {
  constructor(n) { const s = Math.ceil(Math.sqrt(n * 4) / 4) * 4; this.boneMatrices = new Float32Array(s * s * 4); this.boneTexture = new T.DataTexture(this.boneMatrices, s, s, T.RGBAFormat, T.FloatType); this.boneTexture.needsUpdate = true; this.bones = []; this.frame = -1; }
  update() { } computeBoneTexture() { return this; } dispose() { this.boneTexture.dispose(); }
}
const I4 = new T.Matrix4(), free = { man: [], veh: [], ghostM: [], ghostV: [] }, SIZE = { man: 60, ghostM: 60, veh: 100, ghostV: 100 }, GHOST = { transparent: true, opacity: .62, emissiveIntensity: .22 }; let dummy = null, prime = null; export const made = { man: 0, veh: 0, ghostM: 0, ghostV: 0 };
export const setPrime = f => { prime = f; };
function make(kind) {
  dummy = dummy || new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(9, 3)); const ghost = kind.startsWith('ghost'), mat = MD.material(kind === 'man' || kind === 'ghostM', ghost ? GHOST : {}), m = new T.SkinnedMesh(dummy, mat); if (ghost) mat.emissive = new T.Color();
  m.bindMode = T.DetachedBindMode; m.bindMatrix.copy(I4); m.bindMatrixInverse.copy(I4); m.skeleton = new Bones(SIZE[kind]); m.matrixAutoUpdate = false; MD.lodMesh(m); made[kind]++; const b = { kind, mesh: m, mat }; prime?.(m); return b;
}
// a body belongs to one unit at a time: handing it back twice would give the same one to two units, and one of them would not be seen
export const getBody = kind => { const b = free[kind].pop() || make(kind); b.idle = false; return b; };
export const freeBody = b => { if (b.idle) return; b.idle = true; b.mesh.parent?.remove(b.mesh); b.mesh.shadowLod = undefined; b.mesh.frustumCulled = true; b.mesh.matrix.identity(); b.mesh.matrixWorldNeedsUpdate = true; free[b.kind].push(b); };
/** keeps `n` spare bodies; makes at most one per call */
export function stock(kind, n) { if (free[kind].length >= n) return false; const b = make(kind); b.idle = true; free[kind].unshift(b); return true; }
