// codec.js: turns the state of a battle into few bytes. Numbers are kept in steps of 1/512 and only their change is sent.
import { Unit } from './unit.js';
import { WPN } from './defs.js';
import { rng } from './rigmath.js';
export const Q = 512, BIG = 4e6;
export class Out {
  constructor(n = 1 << 15) { this.b = new Uint8Array(n); this.v = new DataView(this.b.buffer); this.n = 0; }
  room(k) { if (this.n + k <= this.b.length) return; const b = new Uint8Array(Math.max(this.b.length * 2, this.n + k + 1024)); b.set(this.b); this.b = b; this.v = new DataView(b.buffer); }
  u8(x) { if (this.n >= this.b.length) this.room(1); this.b[this.n++] = x; }
  vu(x) { this.room(9); const b = this.b; while (x >= 128) { b[this.n++] = x % 128 + 128; x = Math.floor(x / 128); } b[this.n++] = x; }
  vi(x) { this.vu(x < 0 ? -x * 2 - 1 : x * 2); }
  f64(x) { this.room(8); this.v.setFloat64(this.n, x); this.n += 8; }
  raw(a) { this.room(a.length); this.b.set(a, this.n); this.n += a.length; }
  take() { const r = this.b.slice(0, this.n); this.n = 0; return r; }
}
export class In {
  constructor(b) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.n = 0; }
  u8() { return this.b[this.n++]; }
  vu() { let x = 0, k = 1, c; do { c = this.b[this.n++]; x += (c & 127) * k; k *= 128; } while (c > 127); return x; }
  vi() { const x = this.vu(); return x % 2 ? -(x + 1) / 2 : x / 2; }
  f64() { const x = this.v.getFloat64(this.n); this.n += 8; return x; }
}
const TE = new TextEncoder(), TD = new TextDecoder(), wname = new Map(Object.entries(WPN).map(([k, d]) => [d, k]));
/** words that were sent once are only a number afterwards. Both sides fill the same list */
export class Words { constructor() { this.m = new Map(); this.L = [null]; }
  put(o, s) { const i = this.m.get(s); if (i) return o.vu(i); this.m.set(s, this.L.push(s) - 1); o.vu(0); const b = TE.encode(s); o.vu(b.length); o.raw(b); }
  get(i) { const k = i.vu(); if (k) return this.L[k]; const n = i.vu(), s = TD.decode(i.b.subarray(i.n, i.n + n)); i.n += n; this.L.push(s); return s; } }
export const isUnit = v => v instanceof Unit;
export const plain = v => { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null || Array.isArray(v); };
/** any small value: what an event was about. Units, weapons and pieces of the map go by their name or number */
export function put(o, W, v, ref, d = 5) {
  switch (typeof v) {
    case 'number': if (Number.isInteger(v) && Math.abs(v) < 1e14) { o.u8(3); o.vi(v); } else if (Math.abs(v) < BIG) { o.u8(4); o.vi(Math.round(v * Q)); } else { o.u8(5); o.f64(v); } return;
    case 'string': o.u8(6); W.put(o, v); return; case 'boolean': o.u8(v ? 1 : 2); return;
    case 'object': if (v === null) break; if (isUnit(v)) { o.u8(7); o.vu(v.id); return; } { const w = wname.get(v); if (w) { o.u8(8); W.put(o, w); return; } const r = ref?.(v); if (r) { o.u8(9); o.u8(r[0]); o.vu(r[1]); return; } }
      if (d <= 0) break; if (Array.isArray(v) || ArrayBuffer.isView(v)) { const n = Math.min(v.length, 400); o.u8(10); o.vu(n); for (let i = 0; i < n; i++) put(o, W, v[i], ref, d - 1); return; }
      if (!plain(v)) { if (typeof v.x === 'number' && typeof v.z === 'number') { o.u8(12); for (const k of 'xyz') o.vi(Math.round((v[k] || 0) * Q)); return; } break; }
      { const K = Object.keys(v); if (K.length === 3 && typeof v.x === 'number' && typeof v.y === 'number' && typeof v.z === 'number' && Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z) < BIG) { o.u8(12); o.vi(Math.round(v.x * Q)); o.vi(Math.round(v.y * Q)); o.vi(Math.round(v.z * Q)); return; }
        const L = K.filter(k => typeof v[k] !== 'function' && v[k] !== undefined); o.u8(11); o.vu(L.length); for (const k of L) { W.put(o, k); put(o, W, v[k], ref, d - 1); } } return;
  } o.u8(0);
}
export function get(i, W, un) {
  switch (i.u8()) { case 1: return true; case 2: return false; case 3: return i.vi(); case 4: return i.vi() / Q; case 5: return i.f64(); case 6: return W.get(i); case 7: return un.unit(i.vu()); case 8: return WPN[W.get(i)]; case 9: { const k = i.u8(); return un.ref(k, i.vu()); }
    case 10: { const n = i.vu(), a = []; for (let k = 0; k < n; k++) a.push(get(i, W, un)); return a; } case 11: { const n = i.vu(), o = {}; for (let k = 0; k < n; k++) { const q = W.get(i); o[q] = get(i, W, un); } return o; } case 12: return { x: i.vi() / Q, y: i.vi() / Q, z: i.vi() / Q }; } return null;
}
// ------------------------------------------------------------------ comparing an object with what was sent last
/** what nobody on the other side needs: thoughts, routes, memories */
const SKIP = new Set('war def view prev route squad pilot mind _cand stampQ threat threatM preyC _o _at _q nextThink nextSense contactT tgtT spot notice sees _blind idle job hunters hunterT firedBy intel path_ W cells nap rest_ pts slot id team'.split(' '));
export const names = new Set();
class Node { constructor(len) { this.len = len; this.s = Object.create(null); } }
class Path { constructor(id, up, key) { this.id = id; this.up = up; this.key = key; this.kids = Object.create(null); this.off = SKIP.has(key); } }
export class Diff {
  constructor() { this.top = new Path(0, null, ''); this.n = 0; this.sent = 0; }
  static shadow() { return new Node(0); }
  code(o, W, p, kind) { if (!p.id) { p.id = ++this.n; o.vu(p.id * 4 + kind); o.vu(p.up.id); W.put(o, p.key); } else o.vu(p.id * 4 + kind); }
  /** writes every change of `obj` since the last time */
  run(o, W, obj, node, ref, P = this.top, depth = 4) {
    const s = node.s, arr = node.len, L = arr ? obj.length : 0; let seen = 0;
    if (arr) for (let i = 0; i < L; i++) this.leaf(o, W, obj[i], i, s, ref, P, depth); else { for (const k in obj) { const c = P.kids[k]; if (c && c.off) continue; if (this.leaf(o, W, obj[k], k, s, ref, P, depth)) seen++; } if (seen < node.n) for (const k in s) if (!(k in obj)) { delete s[k]; this.code(o, W, P.kids[k], 3); } node.n = seen; }
  }
  leaf(o, W, v, k, s, ref, P, depth) {
    const old = s[k], c = P.kids[k] || (P.kids[k] = new Path(0, P, String(k))); if (c.off) return false;
    switch (typeof v) {
      case 'number': { if (v < BIG && v > -BIG) { const q = Math.round(v * Q); if (q === old) return true; if (typeof old === 'number') { const d = q - old; if (d < 2 && d > -2 && q % Q) return true; this.code(o, W, c, 0); o.vi(d); } else { this.code(o, W, c, 1); o.u8(3); o.vi(q); } s[k] = q; } else { const t = '#' + v; if (old !== t) { s[k] = t; this.code(o, W, c, 1); o.u8(5); o.f64(v); } } return true; }
      case 'string': case 'boolean': if (old !== v) { s[k] = v; this.code(o, W, c, 1); put(o, W, v); } return true;
      case 'undefined': if (old !== undefined && old !== null) { s[k] = null; this.code(o, W, c, 1); o.u8(0); } return k in s;
      case 'function': return false; }
    if (v === null) { if (old !== null) { s[k] = null; this.code(o, W, c, 1); o.u8(0); } return true; }
    if (isUnit(v)) { if (old !== v) { s[k] = v; this.code(o, W, c, 1); o.u8(7); o.vu(v.id); } return true; }
    const arr = Array.isArray(v) || ArrayBuffer.isView(v); if (!arr && !plain(v) || depth <= 0) return false; const len = arr ? v.length + 1 : 0; if (len > 400) return false; let n = old;
    if (!(n instanceof Node) || n.len !== len) { n = s[k] = new Node(len); this.code(o, W, c, 2); o.vu(ArrayBuffer.isView(v) ? 0 : 1); o.vu(len); }
    this.run(o, W, v, n, ref, c, depth - 1); return true;
  }
}
/** the other side: reads the changes and says where they belong */
export class Merge {
  constructor() { this.P = [{ up: 0, key: '' }]; }
  /** the changes of one object: [[path, kind, value]...]; Z = the last numbers of this object */
  read(i, W, un, Z) { const L = []; for (; ;) { const c = i.vu(); if (!c) return L; const id = c >> 2, kind = c & 3; if (id === this.P.length) { const up = i.vu(); this.P.push({ up, key: W.get(i) }); }
    if (kind === 0) { const z = Z[id] = (Z[id] || 0) + i.vi(); L.push(id, 0, z / Q); } else if (kind === 1) { if (i.b[i.n] === 3) { i.n++; const z = Z[id] = i.vi(); L.push(id, 1, z / Q); } else L.push(id, 1, get(i, W, un)); } else if (kind === 2) { const t = i.vu(), n = i.vu(); L.push(id, 2, n ? t ? -n : n : 0); } else L.push(id, 3, 0); } }
  at(o, id) { if (!id) return o; const p = this.P[id], q = this.at(o, p.up); return q ? q[p.key] : null; }
  /** carries the changes out. A number that moved a little goes there in `n` steps: those are returned in T */
  write(o, L, n, T) { for (let j = 0; j < L.length; j += 3) { const id = L[j], kind = L[j + 1], v = L[j + 2], p = this.P[id], a = this.at(o, p.up), k = p.key; if (!a) continue;
    if (kind === 2) { const c = a[k]; if (v < 0) a[k] = Array.isArray(c) && c.length === -v - 1 ? c : new Array(-v - 1).fill(null); else if (v === 0) { if (!c || typeof c !== 'object' || Array.isArray(c) || isUnit(c)) a[k] = {}; } /* a typed list exists already */ continue; } if (kind === 3) { if (Array.isArray(a)) a[k] = null; else delete a[k]; continue; }
    const was = a[k]; if (v?.late) { v.late.push(u => { a[k] = u; }); a[k] = null; continue; } if (kind === 0 && T && typeof was === 'number' && !(Number.isInteger(v) && Number.isInteger(was))) { let d = v - was; if (d > 5.6 && d < 7) d -= 6.283185; else if (d < -5.6 && d > -7) d += 6.283185; a[k] = was + d / n; if (n > 1) T.push(a, k, v, was + d, n - 1); } else a[k] = v; } }
}
/** both sides throw the same dice while something breaks */
export function dice(seed, f) { const k = Math.random; Math.random = rng(seed); try { return f(); } finally { Math.random = k; } }
