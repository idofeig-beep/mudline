// Heightfield + ground masks. All other modules (nav, terrain mesh, water, flora) read the ground from here.
import { getBin } from './bin.js';
// Grid: 2048 x 2048 samples, 1 m apart, covering [-1024,1024). Baked at 2 m by tools/build/gen_map.py.
export const HN = 2048, HO = -1024;
const BN = 1024, BS = 2;

export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PT = new Uint8Array(512); { const r = rng(99); const a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) PT[i] = a[i & 255]; }
/** cheap value noise in [-1,1] */
export function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), u = x - xi, v = z - zi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const X = xi & 255, Z = zi & 255, h = (i, j) => PT[PT[i & 255] + (j & 255)] / 127.5 - 1;
  const p = h(X, Z), q = h(X + 1, Z), r = h(X, Z + 1), s = h(X + 1, Z + 1);
  return (p + (q - p) * a) * (1 - b) + (r + (s - r) * a) * b;
}
export const fbm = (x, z, o = 4) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, z); x = x * 2.03 + 17.1; z = z * 2.03 - 9.3; a *= .5; } return s; };
export const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

async function loadMask(url) { // rgb png -> Uint8 rgba
  const img = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, img.width, img.height).data;
}
export async function loadMap(base) {
  const [raw, info, ma, mb] = await Promise.all([getBin(base + 'height.bin'), fetch(base + 'map.json').then(r => r.json()), loadMask(base + 'mask_a.png'), loadMask(base + 'mask_b.png')]);
  const b = new Uint8Array(raw), n = BN * BN, B = new Float32Array(n), q = new Uint16Array(n);
  for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) { const k = j * BN + i, d = b[k] | (b[k + n] << 8); q[k] = i ? q[k - 1] + d : j ? q[k - BN] + d : d; B[k] = q[k] / 65535 * 120 - 40; }
  // upsample 2 m -> 1 m with Catmull-Rom, then add small natural relief away from roads
  const H = new Float32Array(HN * HN), T = new Float32Array(HN * BN), C = (a, b, c, d) => (9 * (b + c) - a - d) / 16;
  for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) { const k = j * BN, a = B[k + Math.max(i - 1, 0)], c = B[k + Math.min(i + 1, BN - 1)], d = B[k + Math.min(i + 2, BN - 1)], o = j * HN + i * 2; T[o] = B[k + i]; T[o + 1] = C(a, B[k + i], c, d); }
  for (let j = 0; j < BN; j++) { const r0 = Math.max(j - 1, 0) * HN, r1 = j * HN, r2 = Math.min(j + 1, BN - 1) * HN, r3 = Math.min(j + 2, BN - 1) * HN, o = j * 2 * HN; for (let i = 0; i < HN; i++) { H[o + i] = T[r1 + i]; H[o + HN + i] = C(T[r0 + i], T[r1 + i], T[r2 + i], T[r3 + i]); } }
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
    const k = j * HN + i, h = H[k]; if (h < -6) continue; if (i > 1146 && i < 1215 && j > 1412 && j < 1547) { H[k] = 2.0; continue; } // quay: flat bed for the concrete slab
    const m = ((j >> 1) * BN + (i >> 1)) * 4, road = ma[m + 2] / 255;
    const rough = Math.max(0, 1 - road * 1.3); if (rough > 0) H[k] = h + rough * (.17 * noise(i * .31, j * .31) + .09 * noise(i * .73 + 9, j * .73)) * (h < 0 ? .7 : 1);
  }
  return new GroundMap(H, ma, mb, info);
}

export class GroundMap {
  constructor(H, ma, mb, info) { this.H = H; this.ma = ma; this.mb = mb; this.info = info; this.scorch = new Uint8Array(HN * HN); this.dirty = []; this.craters = []; this.version = 0; }
  /** bilinear terrain / seabed height */
  height(x, z) {
    let u = x - HO, v = z - HO; u = u < 0 ? 0 : u > HN - 1.001 ? HN - 1.001 : u; v = v < 0 ? 0 : v > HN - 1.001 ? HN - 1.001 : v;
    const i = u | 0, j = v | 0, H = this.H, k = j * HN + i; u -= i; v -= j;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + HN] * (1 - u) + H[k + HN + 1] * u) * v;
  }
  normal(x, z, out, e = 1) { const a = this.height(x - e, z), b = this.height(x + e, z), c = this.height(x, z - e), d = this.height(x, z + e), nx = a - b, nz = c - d, ny = 2 * e, l = 1 / Math.hypot(nx, ny, nz); out.x = nx * l; out.y = ny * l; out.z = nz * l; return out; }
  slope(x, z, e = 2) { return Math.hypot(this.height(x + e, z) - this.height(x - e, z), this.height(x, z + e) - this.height(x, z - e)) / (2 * e); }
  /** baked masks 0..1: 0 grass 1 forest 2 road 3 sand 4 open-water exposure 5 delta swamp */
  mask(c, x, z) { const i = Math.min(BN - 1, Math.max(0, (x - HO) / BS | 0)), j = Math.min(BN - 1, Math.max(0, (z - HO) / BS | 0)), k = (j * BN + i) * 4; return (c < 3 ? this.ma[k + c] : this.mb[k + c - 3]) / 255; }
  /** dig a crater; returns the changed rect */
  crater(x, z, r, depth) { this.keep(x, z, r * 2.2 + 2);
    const R = r * 1.9, i0 = Math.max(1, Math.floor(x - R - HO)), i1 = Math.min(HN - 2, Math.ceil(x + R - HO)), j0 = Math.max(1, Math.floor(z - R - HO)), j1 = Math.min(HN - 2, Math.ceil(z + R - HO)), H = this.H;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i + HO - x, dz = j + HO - z, a = Math.atan2(dz, dx), d = Math.hypot(dx, dz) / r * (1 + .16 * noise(a * 2.2 + x, z) + .1 * noise(a * 5 + z, x)), k = j * HN + i;
      if (d < 1.9) { const under = H[k] < -.3 ? .45 : 1; H[k] += under * depth * (d < 1 ? -(1 - d * d) : 0) + under * depth * .3 * Math.exp(-((d - 1.12) ** 2) / .06); if (H[k] < -30) H[k] = -30; }
      const s = Math.max(0, 1 - d / 1.8); this.scorch[k] = Math.min(255, this.scorch[k] + s * 330);
    }
    const rect = { i0, i1, j0, j1 }; this.dirty.push(rect); this.version++; return rect;
  }
  /** remembers the ground here before it changes, so that a new game can put it back */
  keep(x, z, r) { const i0 = Math.max(0, Math.floor(x - r - HO)), i1 = Math.min(HN - 1, Math.ceil(x + r - HO)), j0 = Math.max(0, Math.floor(z - r - HO)), j1 = Math.min(HN - 1, Math.ceil(z + r - HO)), w = i1 - i0 + 1; if (w < 1 || j1 < j0) return; const h = new Float32Array(w * (j1 - j0 + 1)), s = new Uint8Array(h.length); for (let j = j0; j <= j1; j++) { const o = j * HN + i0; h.set(this.H.subarray(o, o + w), (j - j0) * w); s.set(this.scorch.subarray(o, o + w), (j - j0) * w); } (this.undo ||= []).push({ i0, i1, j0, j1, w, h, s }); }
  restore() { for (const u of (this.undo || []).reverse()) { for (let j = u.j0; j <= u.j1; j++) { const o = j * HN + u.i0, q = (j - u.j0) * u.w; this.H.set(u.h.subarray(q, q + u.w), o); this.scorch.set(u.s.subarray(q, q + u.w), o); } this.dirty.push({ i0: u.i0, i1: u.i1, j0: u.j0, j1: u.j1 }); } this.undo = []; this.craters.length = 0; this.version++; }
  burn(x, z, r, k = 1) { this.keep(x, z, r + 1); const i0 = Math.max(1, Math.floor(x - r - HO)), i1 = Math.min(HN - 2, Math.ceil(x + r - HO)), j0 = Math.max(1, Math.floor(z - r - HO)), j1 = Math.min(HN - 2, Math.ceil(z + r - HO)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(i + HO - x, j + HO - z) / r; if (d < 1) { const q = j * HN + i; this.scorch[q] = Math.min(255, this.scorch[q] + k * 255 * (1 - d) * (1 - d * .4)); } } this.dirty.push({ i0, i1, j0, j1 }); this.version++; }
}
