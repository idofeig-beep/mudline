import { SIZE } from './maps.js';
// Everything solid that is not terrain: trunks, rocks, walls, sandbags, decks. Used for line of sight, projectile rays, cover and pushing units out of things.
// A solid: {t:'cyl'|'box', x,z, y0,y1, r | hx,hz,yaw, kind:'tree'|'rock'|'building'|'bridge'|'prop', obj, cov (cover height, 0 = none), crown:{r,y0,y1,k}|null, soft (vehicles may crush it)}
const CS = 8, CN = SIZE / 8, O = -SIZE / 2;
export class Solids {
  constructor(map) { this.map = map; this.cells = new Array(CN * CN).fill(null); this.stamp = 0; this.all = new Set(); this.platforms = new Array(CN * CN).fill(null); this.smokes = []; this.sea = 0; }
  add(s) {
    s.q = 0; if (s.t === 'box') { s.c = Math.cos(s.yaw || 0); s.s = Math.sin(s.yaw || 0); s.R = Math.hypot(s.hx, s.hz); } else s.R = s.r; if (s.crown) s.R = Math.max(s.R, s.crown.r);
    this._each(s, this.cells, (c, k) => (c[k] || (c[k] = [])).push(s)); this.all.add(s); return s;
  }
  remove(s) { if (!this.all.delete(s)) return; this._each(s, this.cells, (c, k) => { const a = c[k], i = a ? a.indexOf(s) : -1; if (i >= 0) { a[i] = a[a.length - 1]; a.pop(); } }); }
  /** walkable slab: {x,z,yaw,hx,hz,y,surface,obj} (y may be a function of (x,z) for ramps) */
  addPlatform(p) { p.c = Math.cos(p.yaw || 0); p.s = Math.sin(p.yaw || 0); p.R = Math.hypot(p.hx, p.hz); this._each(p, this.platforms, (c, k) => (c[k] || (c[k] = [])).push(p)); return p; }
  removePlatform(p) { this._each(p, this.platforms, (c, k) => { const a = c[k], i = a ? a.indexOf(p) : -1; if (i >= 0) a.splice(i, 1); }); }
  _each(s, arr, fn) { const i0 = Math.max(0, (s.x - s.R - O) / CS | 0), i1 = Math.min(CN - 1, (s.x + s.R - O) / CS | 0), j0 = Math.max(0, (s.z - s.R - O) / CS | 0), j1 = Math.min(CN - 1, (s.z + s.R - O) / CS | 0); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(arr, j * CN + i); }
  /** visit solids near a point once each */
  near(x, z, r, fn) { const q = ++this.stamp, i0 = Math.max(0, (x - r - O) / CS | 0), i1 = Math.min(CN - 1, (x + r - O) / CS | 0), j0 = Math.max(0, (z - r - O) / CS | 0), j1 = Math.min(CN - 1, (z + r - O) / CS | 0); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = this.cells[j * CN + i]; if (a) for (let k = 0; k < a.length; k++) { const s = a[k]; if (s.q !== q) { s.q = q; fn(s); } } } }
  /** highest platform under yMax at x,z; writes .hit */
  platform(x, z, yMax) {
    const i = (x - O) / CS | 0, j = (z - O) / CS | 0, a = i >= 0 && j >= 0 && i < CN && j < CN ? this.platforms[j * CN + i] : null; this.hit = null; let best = -1e9;
    if (a) for (let k = 0; k < a.length; k++) { const p = a[k], dx = x - p.x, dz = z - p.z, u = dx * p.c - dz * p.s, v = dx * p.s + dz * p.c; if (Math.abs(u) <= p.hx && Math.abs(v) <= p.hz) { const y = typeof p.y === 'function' ? p.y(u, v) : p.y; if (y <= yMax && y > best) { best = y; this.hit = p; } } }
    return best;
  }
  /** push a circle out of solids. Returns true if moved. out={x,z}. y: feet height, vehicles pass big=true to ignore soft things */
  push(out, r, y = 0, h = 1.7, big = false) {
    if (this.ghost) return false; // somebody is being helped out of a corner
    let moved = false; const x0 = out.x, z0 = out.z;
    this.near(x0, z0, r + 1, s => {
      if (s.y1 < y + .45 || s.y0 > y + h || (big && s.soft)) return;
      const dx = out.x - s.x, dz = out.z - s.z;
      if (s.t === 'cyl') { const d = Math.hypot(dx, dz), m = s.r + r; if (d < m) { const k = d > 1e-4 ? (m - d) / d : 1; out.x += dx * k; out.z += dz * k; moved = true; } }
      else { const u = dx * s.c - dz * s.s, v = dx * s.s + dz * s.c, cu = Math.max(-s.hx, Math.min(s.hx, u)), cv = Math.max(-s.hz, Math.min(s.hz, v)); let eu = u - cu, ev = v - cv, d = Math.hypot(eu, ev);
        if (d < r) { let pu, pv; if (d > 1e-4) { pu = eu / d * (r - d); pv = ev / d * (r - d); } else { const a = s.hx - Math.abs(u), b = s.hz - Math.abs(v); if (a < b) { pu = Math.sign(u || 1) * (a + r); pv = 0; } else { pu = 0; pv = Math.sign(v || 1) * (b + r); } } out.x += pu * s.c + pv * s.s; out.z += -pu * s.s + pv * s.c; moved = true; } }
    }); return moved;
  }
  /** something low or thin that a man in front of it can climb over, going (dx,dz) from x,z: {x,z = where he lands, h = how high}, else null */
  over(x, z, y, dx, dz, r = .3) {
    const L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L; let far = 0, top = 0, no = false;
    for (let n = 0; n < 3; n++) { // a second fence right behind the first belongs to the same climb
      const a = far, bx = x + ux * (far + .75), bz = z + uz * (far + .75); let more = 0;
      this.near(bx, bz, 1.6, s => {
        if (no || s.y1 < y + .45 || s.y0 > y + 1.7) return; const px = x - s.x, pz = z - s.z; let t0, t1; // the stretch of the way that lies inside it, his shoulders included
        if (s.t === 'cyl') { const R = s.r + r, b = px * ux + pz * uz, D = b * b - (px * px + pz * pz - R * R); if (D <= 0) return; const w = Math.sqrt(D); t0 = -b - w; t1 = -b + w; }
        else { const u = px * s.c - pz * s.s, v = px * s.s + pz * s.c, du = ux * s.c - uz * s.s, dv = ux * s.s + uz * s.c, hx = s.hx + r, hz = s.hz + r; t0 = -1e9; t1 = 1e9; for (const [o, d, h] of [[u, du, hx], [v, dv, hz]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) return; continue; } const p = (-h - o) / d, q = (h - o) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); } if (t0 > t1) return; }
        if (t1 <= a + .02 || t0 > a + .7) return; const h = s.y1 - y; if (s.obj?.city || s.obj?.enter || h > 2.6 || t1 > 3.4 || h > 1.6 && t1 - t0 > 1.6) { no = true; return; } more = Math.max(more, t1); top = Math.max(top, h);
      }); if (no) return null; if (more <= far) break; far = more;
    }
    if (!far || far > 3.4) return null; far += .06; return { x: x + ux * far, z: z + uz * far, h: top, d: far };
  }
  // parametric intersection helpers, segment o + t*d, t in [0,1]; returns t or 2
  _hit(s, ox, oy, oz, dx, dy, dz, n) {
    let t0 = 0, t1 = 1;
    if (s.t === 'cyl') {
      const px = ox - s.x, pz = oz - s.z, a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - s.r * s.r;
      if (a < 1e-9) { if (c > 0) return 2; } else { const D = b * b - a * c; if (D < 0) return 2; const q = Math.sqrt(D); t0 = Math.max(0, (-b - q) / a); t1 = Math.min(1, (-b + q) / a); }
      if (t0 > t1) return 2; let cap = false;
      if (Math.abs(dy) > 1e-9) { let a0 = (s.y0 - oy) / dy, a1 = (s.y1 - oy) / dy; if (a0 > a1) { const q = a0; a0 = a1; a1 = q; } if (a0 > t0) { t0 = a0; cap = true; } if (a1 < t1) t1 = a1; } else if (oy < s.y0 || oy > s.y1) return 2;
      if (t0 > t1) return 2; if (n) { if (cap) { n[0] = 0; n[1] = dy > 0 ? -1 : 1; n[2] = 0; } else { n[0] = (ox + dx * t0 - s.x) / s.r; n[1] = 0; n[2] = (oz + dz * t0 - s.z) / s.r; } } return t0;
    }
    const px = ox - s.x, pz = oz - s.z, u = px * s.c - pz * s.s, v = px * s.s + pz * s.c, du = dx * s.c - dz * s.s, dv = dx * s.s + dz * s.c; let ax = -1, sg = 0;
    for (let k = 0; k < 3; k++) { const o = k === 0 ? u : k === 1 ? oy : v, d = k === 0 ? du : k === 1 ? dy : dv, lo = k === 0 ? -s.hx : k === 1 ? s.y0 : -s.hz, hi = k === 0 ? s.hx : k === 1 ? s.y1 : s.hz;
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return 2; continue; } let a = (lo - o) / d, b = (hi - o) / d, g = -1; if (a > b) { const q = a; a = b; b = q; g = 1; } if (a > t0) { t0 = a; ax = k; sg = g; } if (b < t1) t1 = b; if (t0 > t1) return 2; }
    if (n) { if (ax === 1) { n[0] = 0; n[1] = sg; n[2] = 0; } else if (ax === 0) { n[0] = sg * s.c; n[1] = 0; n[2] = -sg * s.s; } else if (ax === 2) { n[0] = sg * s.s; n[1] = 0; n[2] = sg * s.c; } else { n[0] = 0; n[1] = 1; n[2] = 0; } } return t0;
  }
  /** walks 8 m cells along the segment; fn(cellArray, tEntry) returns true to stop */
  _walk(ax, az, bx, bz, fn) {
    let i = Math.floor((ax - O) / CS), j = Math.floor((az - O) / CS); const i1 = Math.floor((bx - O) / CS), j1 = Math.floor((bz - O) / CS), dx = bx - ax, dz = bz - az, si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
    const tdx = dx ? CS / Math.abs(dx) : 1e9, tdz = dz ? CS / Math.abs(dz) : 1e9; let tx = dx ? ((i + (si > 0 ? 1 : 0)) * CS + O - ax) / dx : 1e9, tz = dz ? ((j + (sj > 0 ? 1 : 0)) * CS + O - az) / dz : 1e9, t = 0;
    for (let n = Math.abs(i1 - i) + Math.abs(j1 - j) + 1; n > 0; n--) { if (i >= 0 && j >= 0 && i < CN && j < CN) { const a = this.cells[j * CN + i]; if (a && fn(a, t)) return; } if (tx < tz) { t = tx; tx += tdx; i += si; } else { t = tz; tz += tdz; j += sj; } if (t > 1) return; }
  }
  /** visibility 0..1 */
  los(ax, ay, az, bx, by, bz, ignore = null) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dz), M = this.map;
    // terrain: step grows with the clearance above ground
    for (let d = .6; d < L - .6;) { const t = d / L, y = ay + dy * t, c = y - M.height(ax + dx * t, az + dz * t); if (c < 0) return 0; d += Math.max(1.2, Math.min(9, c * 1.1)); }
    const q = ++this.stamp; let vis = 1, blocked = false;
    this._walk(ax, az, bx, bz, a => {
      for (let k = 0; k < a.length; k++) {
        const s = a[k]; if (s.q === q || s === ignore) continue; s.q = q;
        if (!(s.kind === 'tree' && s.r < .16)) { const t = this._hit(s, ax, ay, az, dx, dy, dz, null); if (t < 1 && t * L > .15 && (1 - t) * L > .35) { blocked = true; return true; } }
        const c = s.crown; if (c) { // chord through the leaf cylinder
          const px = ax - s.x, pz = az - s.z, A = dx * dx + dz * dz + 1e-9, B = px * dx + pz * dz, C = px * px + pz * pz - c.r * c.r, D = B * B - A * C; if (D <= 0) continue; const w = Math.sqrt(D); let t0 = Math.max(0, (-B - w) / A), t1 = Math.min(1, (-B + w) / A); if (t0 >= t1) continue;
          if (Math.abs(dy) > 1e-6) { let a0 = (c.y0 - ay) / dy, a1 = (c.y1 - ay) / dy; if (a0 > a1) { const e = a0; a0 = a1; a1 = e; } t0 = Math.max(t0, a0); t1 = Math.min(t1, a1); } else if (ay < c.y0 || ay > c.y1) continue;
          if (t1 > t0) { vis *= Math.exp(-(t1 - t0) * L * c.k); if (vis < .04) { vis = 0; return true; } } }
      } return false;
    });
    if (blocked || vis <= 0) return 0;
    for (const s of this.smokes) { const px = s.x - ax, py = s.y - ay, pz = s.z - az, A = dx * dx + dy * dy + dz * dz + 1e-9, t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / A)), d2 = (px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2, r2 = s.r * s.r; if (d2 < r2) vis *= Math.exp(-2 * Math.sqrt(r2 - d2) * s.k); }
    return vis < .04 ? 0 : vis;
  }
  ray(ox, oy, oz, dx, dy, dz, max) {
    const l = Math.hypot(dx, dy, dz) || 1, M = this.map; dx *= max / l; dy *= max / l; dz *= max / l; let best = 1.0001, hit = null; const n = [0, 0, 0], bn = [0, 1, 0], q = ++this.stamp;
    this._walk(ox, oz, ox + dx, oz + dz, (a, tc) => { if (tc > best) return true; for (let k = 0; k < a.length; k++) { const s = a[k]; if (s.q === q) continue; s.q = q; const t = this._hit(s, ox, oy, oz, dx, dy, dz, n); if (t < best && t > 0) { best = t; hit = s; bn[0] = n[0]; bn[1] = n[1]; bn[2] = n[2]; } } return false; });
    // terrain march up to the best hit so far
    const lim = Math.min(1, best); let t = 0, pt = 0, kind = hit ? hit.kind : null, obj = hit; const hx = Math.hypot(dx, dz);
    if (dy < 0 || oy < 60) for (let it = 0; it < 900 && t <= lim; it++) {
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t, c = y - M.height(x, z);
      if (c < 0) { let a = pt, b = t; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (oy + dy * m < M.height(ox + dx * m, oz + dz * m)) b = m; else a = m; } best = b; kind = 'terrain'; obj = null; const N = M.normal(ox + dx * b, oz + dz * b, {}); bn[0] = N.x; bn[1] = N.y; bn[2] = N.z; break; }
      pt = t; t += Math.max(.6, Math.min(40, c * .7)) / max; if (dy >= 0 && y > 62) break; if (pt < lim && t > lim) t = lim + 1e-9 > 1 ? 1 : lim; if (pt >= lim) break;
    }
    if (dy < 0 && oy > this.sea) { const tw = (this.sea - oy) / dy; if (tw < best && tw <= 1 && M.height(ox + dx * tw, oz + dz * tw) < this.sea) { best = tw; kind = 'water'; obj = null; bn[0] = 0; bn[1] = 1; bn[2] = 0; } }
    if (!kind || best > 1) return null;
    return { t: best * max, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best, nx: bn[0], ny: bn[1], nz: bn[2], kind: kind === 'prop' ? 'building' : kind, obj: obj ? obj.obj || obj : null };
  }
}
