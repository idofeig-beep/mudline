// batch.js: all soldiers (or all machines) in view with the same clothes and the same detail in one draw call. The bones and everything
// else that differs from man to man (colour, dirt, blood, place) lie in two textures with one row for each of them.
// Shadows and the mirror in the water still use the single meshes: those are only a few men close by.
import * as T from 'three';
import * as MD from './models.js';

export const LAYER = 5; // single meshes of batched men: seen by shadows and mirror, not by the main camera
const PW = 12 + MD.MAX_HIT * 2, DECL = [['uniform vec3 uTeam, uTint', 'uniform vec3 uTint'], ['uniform float uBurn, uSeed, uCamoScale', 'uniform float uCamoScale'], ['uDirtH, uDirt, uDetailScale, uBandWear, uAge;', 'uDirtH, uDetailScale;'], ['uniform float uKnee, uSplat, uPanel, uFar;', 'uniform float uSplat, uPanel;'], [/uniform vec4 uMud, uMuz, uHit\[MAX_HIT\], uHitD\[MAX_HIT\]; uniform vec3 uVar, uWet; uniform int uHitN;/, ''], ['uniform float uGain, uNum, uCloth;', 'uniform float uGain, uCloth;'], ['uniform vec4 uGlow;', '']];
const VH = `vec2 uScroll; attribute vec4 skinIndex; attribute vec4 skinWeight; attribute float aSlot; uniform highp sampler2D uBones, uMen; flat varying int vSlot;
mat4 boneOf(float j){ int x=int(j+.5)*4, y=int(aSlot+.5); return mat4(texelFetch(uBones,ivec2(x,y),0),texelFetch(uBones,ivec2(x+1,y),0),texelFetch(uBones,ivec2(x+2,y),0),texelFetch(uBones,ivec2(x+3,y),0)); }`;
const FH = `uniform highp sampler2D uMen; flat varying int vSlot; vec3 uTeam,uVar,uWet; float uBurn,uSeed,uDirt,uBandWear,uAge,uKnee,uFar,uNum; vec4 uMud,uMuz,uGlow; int uHitN;
#define MAN(i) texelFetch(uMen,ivec2(i,vSlot),0)`;
const LOAD = `{ vec4 a=MAN(4),b=MAN(5),c=MAN(6),d=MAN(7); uTeam=a.xyz; uBandWear=a.w; uVar=b.xyz; uKnee=b.w; uWet=c.xyz; uDirt=c.w; uSeed=d.x; uNum=d.y; uFar=d.z; uHitN=int(d.w+.5); uMud=MAN(8); uGlow=MAN(9); uMuz=MAN(10); a=MAN(11); uBurn=a.x; uAge=a.y; }`;
const swap = (s, a, b) => { const r = s.replace(a, b); if (r === s) throw new Error('batch shader: ' + a); return r; };

/** opt.men: people or machines, opt.rows: how many at most, opt.look(s): what they wear */
export function createBatch(root, layer, opt) {
  const ROWS = opt.rows, BW = opt.men ? 256 : 400;
  const bones = new Float32Array(ROWS * BW * 4), men = new Float32Array(ROWS * PW * 4), tex = (a, w) => { const t = new T.DataTexture(a, w, ROWS, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t; }, tB = tex(bones, BW), tM = tex(men, PW), free = Array.from({ length: ROWS }, (_, i) => ROWS - 1 - i), mats = new Map(), sets = new Map(), used = [], list = [], all = [];
  const key = opt.men ? () => 'unit-many' : () => 'unit-manyv';
  function patch(s) {
    MD.patch.call(this, s); s.uniforms.uBones = { value: tB }; s.uniforms.uMen = { value: tM };
    s.vertexShader = swap(swap(swap(swap(s.vertexShader, 'uniform vec2 uScroll;', ''), '#include <common>', '#include <common>\n' + VH), '#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vSlot=int(aSlot+.5); uScroll=texelFetch(uMen,ivec2(11,vSlot),0).zw; mat4 mSkin=boneOf(skinIndex.x)*skinWeight.x+boneOf(skinIndex.y)*skinWeight.y+boneOf(skinIndex.z)*skinWeight.z+boneOf(skinIndex.w)*skinWeight.w;
mat4 mMan=mat4(texelFetch(uMen,ivec2(0,vSlot),0),texelFetch(uMen,ivec2(1,vSlot),0),texelFetch(uMen,ivec2(2,vSlot),0),texelFetch(uMen,ivec2(3,vSlot),0));
objectNormal=mat3(mSkin)*objectNormal; objectNormal=mMan[0].xyz/dot(mMan[0].xyz,mMan[0].xyz)*objectNormal.x+mMan[1].xyz/dot(mMan[1].xyz,mMan[1].xyz)*objectNormal.y+mMan[2].xyz/dot(mMan[2].xyz,mMan[2].xyz)*objectNormal.z;`), '#include <project_vertex>', 'transformed=(mMan*(mSkin*vec4(transformed,1.))).xyz;\n#include <project_vertex>');
    let f = s.fragmentShader; for (const [a, b] of DECL) f = swap(f, a, b); f = swap(f, '#define MAX_HIT', FH + '\n#define MAX_HIT'); f = swap(f, '#define HITA(i) uHit[i]', '#define HITA(i) MAN(12+i)'); f = swap(f, '#define HITD(i) uHitD[i]', `#define HITD(i) MAN(${12 + MD.MAX_HIT}+i)`); f = swap(f, 'vec4 h=uHit[i], d=uHitD[i];', `vec4 h=MAN(12+i), d=MAN(${12 + MD.MAX_HIT}+i);`); s.fragmentShader = swap(f, 'void main() {', 'void main() {\n' + LOAD);
  }
  /** the first rows of a table go to the graphics card; the rest is not in use */
  const send = (t, a, w, rows) => { const r = opt.renderer, h = r?.properties.get(t).__webglTexture; if (!h) { t.needsUpdate = true; return; } const gl = r.getContext(), st = r.state; st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, h); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, rows, gl.RGBA, gl.FLOAT, a, 0); };
  const matOf = look => { let m = mats.get(look); if (!m) { m = MD.dress(MD.material(opt.men), look); m.customProgramCacheKey = key; m.onBeforeCompile = patch; mats.set(look, m); } return m; };
  function setOf(geo, look, l) {
    let G = sets.get(geo); if (!G) sets.set(geo, G = new Map()); let L = G.get(look); if (!L) G.set(look, L = []); let s = L[l]; if (s) return s;
    const g = new T.InstancedBufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); const at = new T.InstancedBufferAttribute(new Float32Array(ROWS), 1); at.setUsage(T.DynamicDrawUsage); g.setAttribute('aSlot', at); const D = geo.userData.lods, r = D[Math.min(l, D.length - 1)]; g.setDrawRange(r[0], r[1]); g.instanceCount = 0; g.boundingSphere = new T.Sphere(new T.Vector3(), 1e5);
    const m = new T.Mesh(g, matOf(look)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = false; m.layers.set(layer); m.userData.noMirror = true; m.visible = false; root.add(m); const q = L[l] = { m, g, at, n: 0 }; all.push(q); return q;
  }
  const api = {
    /** makes the material while the loading picture is up */
    prime(geo, look) { setOf(geo, look, 1); },
    /** the soldier gets a row of his own; without a free one he is simply drawn alone */
    join(s) { if (!free.length) return; { let k = 0; for (let i = 1; i < free.length; i++) if (free[i] < free[k]) k = i; s.row = free[k]; free[k] = free[free.length - 1]; free.pop(); } /* low rows first */ s.rv = -1; s.mesh.layers.set(LAYER); },
    leave(s) { if (s.row === undefined) return; free.push(s.row); s.row = undefined; s.mesh.layers.set(0); },
    begin() { list.length = 0; }, add(s, l) { list.push(s, l); },
    end() {
      for (const q of used) q.n = 0; used.length = 0; let hi = 0, fresh = false;
      for (let i = 0; i < list.length; i += 2) { const s = list[i], q = setOf(s.mesh.geometry, opt.look(s), list[i + 1]), sk = s.mesh.skeleton; if (s.rv !== sk.boneTexture.version) { s.rv = sk.boneTexture.version; bones.set(sk.boneMatrices, s.row * BW * 4); fresh = true; } /* new pose */ if (!q.n) used.push(q); q.at.array[q.n++] = s.row; if (s.row >= hi) hi = s.row + 1; const o = s.row * PW * 4, a = men, U = s.U, e = s.group.matrixWorld.elements; for (let k = 0; k < 16; k++) a[o + k] = e[k];
        let c = U.uTeam.value, v; a[o + 16] = c.r; a[o + 17] = c.g; a[o + 18] = c.b; a[o + 19] = U.uBandWear.value; c = U.uVar.value; a[o + 20] = c.r; a[o + 21] = c.g; a[o + 22] = c.b; a[o + 23] = U.uKnee.value; v = U.uWet.value; a[o + 24] = v.x; a[o + 25] = v.y; a[o + 26] = v.z; a[o + 27] = U.uDirt.value; a[o + 28] = U.uSeed.value; a[o + 29] = U.uNum.value; a[o + 30] = U.uFar.value; const n = a[o + 31] = U.uHitN.value; v = U.uMud.value; a[o + 32] = v.x; a[o + 33] = v.y; a[o + 34] = v.z; a[o + 35] = v.w; v = U.uGlow.value; a[o + 36] = v.x; a[o + 37] = v.y; a[o + 38] = v.z; a[o + 39] = v.w; v = U.uMuz.value; a[o + 40] = v.x; a[o + 41] = v.y; a[o + 42] = v.z; a[o + 43] = v.w; a[o + 44] = U.uBurn.value; a[o + 45] = U.uAge.value; v = U.uScroll.value; a[o + 46] = v.x; a[o + 47] = v.y;
        for (let j = 0; j < n; j++) { let p = o + 48 + j * 4; v = U.uHit.value[j]; a[p] = v.x; a[p + 1] = v.y; a[p + 2] = v.z; a[p + 3] = v.w; p += MD.MAX_HIT * 4; v = U.uHitD.value[j]; a[p] = v.x; a[p + 1] = v.y; a[p + 2] = v.z; a[p + 3] = v.w; } }
      for (const q of all) { q.g.instanceCount = q.n; q.m.visible = q.n > 0; if (q.n) { q.at.clearUpdateRanges(); q.at.addUpdateRange(0, q.n); q.at.needsUpdate = true; } }
      if (hi) { send(tM, men, PW, hi); if (fresh) send(tB, bones, BW, hi); } },
    get sets() { return all.length; }, tB, tM,
  };
  return api;
}
