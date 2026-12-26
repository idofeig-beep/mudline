// Texture helpers: webp sheet -> texture array, images kept unpremultiplied, shared noise.
import * as THREE from 'three';
import { rng } from './rand.js';
import { asset } from './maps.js';
export const bitmap = async (f, o = {}) => createImageBitmap(await (await fetch(asset(f))).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...o });
/** cuts a sheet of square tiles into a DataArrayTexture (row 0 of each tile = top = v 1) */
export async function sheetArray(f, size, cols, count, srgb, R, aniso = 8) {
  const data = await (ahead.get(f) || cut(f, size, cols, count)); ahead.delete(f);
  const t = new THREE.DataArrayTexture(data, size, size, count); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(aniso, R.renderer.capabilities.getMaxAnisotropy()); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; }; return t;
}
// the cutting takes a second on the way to the menu, so it is done by helpers beside the game and starts before anybody asks for it
const WORK = `onmessage=async e=>{const [id,u,size,cols,count]=e.data;try{const b=await createImageBitmap(await (await fetch(u)).blob(),{colorSpaceConversion:'none',premultiplyAlpha:'none'}),c=new OffscreenCanvas(size,size),g=c.getContext('2d',{willReadFrequently:true}),d=new Uint8Array(size*size*4*count);g.globalCompositeOperation='copy';for(let i=0;i<count;i++){g.setTransform(1,0,0,-1,0,size);g.drawImage(b,(i%cols)*size,(i/cols|0)*size,size,size,0,0,size,size);d.set(g.getImageData(0,0,size,size).data,i*size*size*4)}postMessage([id,d],[d.buffer])}catch(x){postMessage([id,null])}}`;
const ahead = new Map(), waits = new Map(); let hands = null, turnN = 0, idN = 0;
function here(f, size, cols, count) { return bitmap(f).then(bmp => { const c = new OffscreenCanvas(size, size), g = c.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(size * size * 4 * count); g.globalCompositeOperation = 'copy'; for (let i = 0; i < count; i++) { g.setTransform(1, 0, 0, -1, 0, size); g.drawImage(bmp, (i % cols) * size, (i / cols | 0) * size, size, size, 0, 0, size, size); data.set(g.getImageData(0, 0, size, size).data, i * size * size * 4); } bmp.close?.(); return data; }); }
function cut(f, size, cols, count) {
  if (!hands) { try { const u = URL.createObjectURL(new Blob([WORK], { type: 'text/javascript' })); hands = [0, 1, 2].slice(0, Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1))).map(() => { const w = new Worker(u); w.onmessage = e => { const q = waits.get(e.data[0]); waits.delete(e.data[0]); q?.(e.data[1]); }; w.onerror = () => { for (const [k, q] of waits) { waits.delete(k); q(null); } hands = []; }; return w; }); } catch { hands = []; } }
  if (!hands.length) return here(f, size, cols, count); const id = ++idN, w = hands[turnN++ % hands.length]; return new Promise(r => { waits.set(id, r); setTimeout(() => { if (waits.delete(id)) r(null); }, 20000); w.postMessage([id, asset(f), size, cols, count]); }).then(d => d || here(f, size, cols, count));
}
/** starts on the sheets that every map needs, while the land is still being worked out */
export function startSheets() { for (const [f, ...a] of [['ground_c.webp', 1024, 4, 8], ['ground_n.webp', 1024, 4, 8], ['build_c.webp', 768, 4, 16], ['build_n.webp', 512, 4, 16], ['bark_c.webp', 768, 4, 4], ['bark_n.webp', 512, 4, 4]]) if (!ahead.has(f)) { const p = cut(f, ...a); p.catch(() => ahead.delete(f)); ahead.set(f, p); } }
/** all sheets are cut: the helpers go home */
export function endSheets() { for (const w of hands || []) w.terminate(); hands = null; ahead.clear(); }
export async function imageTex(f, srgb, R, { repeat = false, aniso = 4 } = {}) { const t = new THREE.Texture(await bitmap(f, { imageOrientation: 'flipY' })); t.flipY = false; t.premultiplyAlpha = false; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(aniso, R.renderer.capabilities.getMaxAnisotropy()); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
let NT = null; /** tileable 256x256 noise: r,g = smooth fractal, b = finer fractal, a = white */
export function noiseTex() {
  if (NT) return NT; const n = 256, d = new Uint8Array(n * n * 4), r = rng(31), lat = {}; const val = (p, s, x, y) => { const k = s + '_' + p; if (!lat[k]) { const a = lat[k] = new Float32Array(p * p); for (let i = 0; i < p * p; i++) a[i] = r(); } const a = lat[k], u = x / n * p, v = y / n * p, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv), g = (q, w) => a[(w % p) * p + (q % p)]; return (g(i, j) * (1 - su) + g(i + 1, j) * su) * (1 - sv) + (g(i, j + 1) * (1 - su) + g(i + 1, j + 1) * su) * sv; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4; let a = 0, b = 0, c = 0, w = .5; for (let k = 0; k < 5; k++) { a += w * val(4 << k, 'a', x, y); b += w * val(4 << k, 'b', x, y); w *= .5; } w = .5; for (let k = 0; k < 4; k++) { c += w * val(16 << k, 'c', x, y); w *= .5; } d[o] = Math.min(255, Math.max(0, (a - .22) * 1.8 * 255)); d[o + 1] = Math.min(255, Math.max(0, (b - .22) * 1.8 * 255)); d[o + 2] = Math.min(255, Math.max(0, (c - .2) * 1.7 * 255)); d[o + 3] = r() * 255; }
  NT = new THREE.DataTexture(d, n, n); NT.wrapS = NT.wrapT = THREE.RepeatWrapping; NT.minFilter = THREE.LinearMipmapLinearFilter; NT.magFilter = THREE.LinearFilter; NT.generateMipmaps = true; NT.needsUpdate = true; return NT;
}
