// Navigation (weighted A* on a 4 m grid, one cost layer per movement kind), reachable regions, and cover search.
import { MAP, EXTRA } from './maps.js';
export const NC = 4, NN = 480 + EXTRA / 2, NO = -960 - EXTRA;                       // 480 x 480 cells over [-960,960): ships may circle outside the playable square
const ALL = NN * NN; // as many cells as there are
const KINDS = ['foot', 'wheel', 'track', 'amphib', 'boat', 'ship', 'swim']; // swim: soldiers, who walk where they can and swim where they must
const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1], DL = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];

export function createNav(map, solids, world) {
  const N = NN * NN, cost = {}, reg = {}, regOK = {}; for (const k of KINDS) { cost[k] = new Float32Array(N); reg[k] = new Int32Array(N); regOK[k] = false; }
  const hgt = new Float32Array(N), slp = new Float32Array(N), wet5 = new Uint8Array(N), clear5 = new Float32Array(N), deck = new Int8Array(N);  // deck: bridge index+1, -1 = beside a deck
  const g = new Float32Array(N), from = new Int32Array(N), stamp = new Uint32Array(N), closed = new Uint32Array(N); let gen = 0, version = 0;
  const heapN = new Int32Array(N * 2), heapF = new Float32Array(N * 2); let hl = 0;
  const push = (n, f) => { let i = hl++; while (i > 0) { const p = (i - 1) >> 1; if (heapF[p] <= f) break; heapF[i] = heapF[p]; heapN[i] = heapN[p]; i = p; } heapF[i] = f; heapN[i] = n; };
  const pop = () => { const r = heapN[0]; hl--; if (hl > 0) { const f = heapF[hl], n = heapN[hl]; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= hl) break; if (c + 1 < hl && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= f) break; heapF[i] = heapF[c]; heapN[i] = heapN[c]; i = c; } heapF[i] = f; heapN[i] = n; } return r; };
  const ci = x => Math.min(NN - 1, Math.max(0, (x - NO) / NC | 0)), cell = (x, z) => ci(z) * NN + ci(x), cx = c => (c % NN) * NC + NO + NC / 2, cz = c => (c / NN | 0) * NC + NO + NC / 2;

  function buildCell(c) {
    const x = cx(c), z = cz(c); let mn = 1e9, mx = -1e9, av = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const h = map.height(x + i * 2, z + j * 2); av += h; if (h < mn) mn = h; if (h > mx) mx = h; }
    av /= 9; hgt[c] = av; const s = slp[c] = (mx - mn) / 5; wet5[c] = av < -2.8 ? 1 : 0; const d = -av, road = map.mask(2, x, z), dk = deck[c];
    // obstacles
    let trunks = 0, big = 0, hard = 0, foot = 0, inside = 0, lastB = null;
    solids.near(x, z, 4.2, o => {
      if (o.kind === 'building' && o.obj !== lastB && o.obj?.city) { const b = lastB = o.obj; if (b.alive) { const c = Math.cos(b.yaw), s2 = Math.sin(b.yaw), px = x - b.x, pz = z - b.z; if (Math.max(Math.abs(px * c - pz * s2) - b.w / 2, Math.abs(px * s2 + pz * c) - b.d / 2) < .35) inside = 1; } }
      if (o.y1 < av + .35 || o.y0 > av + 2.2) return; const dx = x - o.x, dz = z - o.z; let e;
      if (o.t === 'cyl') e = Math.hypot(dx, dz) - o.r; else { const u = Math.abs(dx * o.c - dz * o.s) - o.hx, v = Math.abs(dx * o.s + dz * o.c) - o.hz; e = Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0); }
      if (o.soft) { if (e < 2.4) trunks++; } else { if (e < 2.0) hard++; if (e < 3.4) big++; if (e < .35) foot++; }
    });
    if (inside) { cost.foot[c] = cost.wheel[c] = cost.track[c] = cost.amphib[c] = cost.boat[c] = cost.swim[c] = 0; return; } // no way through a town house that still stands
    let f = 0, w = 0, t = 0, a = 0, b = 0, sh = 0;
    if (dk > 0) { f = 1; w = 1; t = 1; }
    else {
      if (dk < 0) { f = w = t = 0; }
      else {
        if (d < 1.0 && s < 1.05 && !foot) f = (d > .12 ? 1.5 + d * 1.6 : 1) + s * 1.5 + hard * .12 - road * .15;
        const mud = d > .05 ? 1 : 0;
        if (d < .75 && s < .42 && !hard) w = (1.5 - road * .62) + mud * 1.6 + s * 3 + trunks * 1.3 + big * .5;
        if (d < 1.15 && s < .62 && !hard) t = (1.25 - road * .4) + mud * .8 + s * 2 + trunks * .7 + big * .4;
      }
      if (!hard && s < (d > -2.5 ? 1.1 : .6)) a = d > .8 ? 2.6 : (1.25 - road * .3) + s * 2 + trunks * .7 + big * .4;
    }
    if (dk > 0) a = 1.1; else if (dk < 0) a = 0; // what can swim takes the deck of a bridge too: beside it are piers and railings
    if (d > .7 && !hard) b = 1 + (d < 1.8 ? 1.2 + (d < 1 ? 1.5 : 0) : 0) + big * .5;
    cost.foot[c] = f; cost.wheel[c] = w; cost.track[c] = t; cost.amphib[c] = a; cost.boat[c] = b; cost.swim[c] = f || (d > .5 && !foot ? 5 : 0);
  }
  function buildShips() { // distance to water too shallow for a ship (2.8 m)
    const D = clear5, big = 1e6; for (let c = 0; c < N; c++) D[c] = wet5[c] && deck[c] === 0 ? big : 0;
    for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) { const c = j * NN + i; if (!D[c]) continue; let m = D[c]; if (i) m = Math.min(m, D[c - 1] + 1); if (j) { m = Math.min(m, D[c - NN] + 1); if (i) m = Math.min(m, D[c - NN - 1] + 1.414); if (i < NN - 1) m = Math.min(m, D[c - NN + 1] + 1.414); } D[c] = m; }
    for (let j = NN - 1; j >= 0; j--) for (let i = NN - 1; i >= 0; i--) { const c = j * NN + i; if (!D[c]) continue; let m = D[c]; if (i < NN - 1) m = Math.min(m, D[c + 1] + 1); if (j < NN - 1) { m = Math.min(m, D[c + NN] + 1); if (i < NN - 1) m = Math.min(m, D[c + NN + 1] + 1.414); if (i) m = Math.min(m, D[c + NN - 1] + 1.414); } D[c] = m; const e = m * NC; cost.ship[c] = e < 13 ? 0 : 1 + Math.max(0, 46 - e) * .09; }
    for (let c = 0; c < N; c++) if (!D[c]) cost.ship[c] = 0;
    { // ponds and closed bays are no place for a ship: only water of some size counts
      const seen = new Uint8Array(N), L = []; for (let s = 0; s < N; s++) { if (seen[s] || !cost.ship[s]) continue; L.length = 0; L.push(s); seen[s] = 1; for (let h = 0; h < L.length; h++) { const c = L[h], i = c % NN; for (const e of [i ? c - 1 : -1, i < NN - 1 ? c + 1 : -1, c - NN, c + NN]) if (e >= 0 && e < N && !seen[e] && cost.ship[e]) { seen[e] = 1; L.push(e); } } if (L.length < 450) for (const c of L) cost.ship[c] = 0; }
    }
  }
  function markDecks() {
    deck.fill(0); world.bridges.forEach((b, n) => {
      const dx = b.bx - b.ax, dz = b.bz - b.az, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L; const R = L / 2 + 14, mx = (b.ax + b.bx) / 2, mz = (b.az + b.bz) / 2;
      for (let j = ci(mz - R); j <= ci(mz + R); j++) for (let i = ci(mx - R); i <= ci(mx + R); i++) { const c = j * NN + i, px = cx(c) - b.ax, pz = cz(c) - b.az, u = px * ux + pz * uz, v = Math.abs(px * uz - pz * ux); if (u > -2 && u < L + 2 && v < 3.1) { if (b.alive) deck[c] = n + 1; } else if (u > 3 && u < L - 3 && v < 11) { if (!deck[c]) deck[c] = -1; } }
    });
  }
  function build() { fields.clear(); fq.length = 0; markDecks(); for (let c = 0; c < N; c++) buildCell(c); buildShips(); for (const k of KINDS) { regOK[k] = false; stale[k] = false; } version++; }
  const stale = {}, now = () => performance.now(); let lastFlood = -1e9;
  /** call after terrain/solids changed inside a circle */
  /** the same as build(), spread over many frames, so that a new game does not freeze the picture; everything is ready afterwards */
  async function rebuild(nap) { fields.clear(); fq.length = 0; job = null; markDecks(); for (let c = 0; c < N; c++) { buildCell(c); if (!(c & 255)) await nap(); } buildShips(); await nap(); for (const k of KINDS) { job = null; for (const _ of flood(k, reg[k])) await nap(); regOK[k] = true; stale[k] = false; await nap(); } lastFlood = now(); version++; }
  function refresh(x, z, r) { let changed = false; for (let j = ci(z - r - 4); j <= ci(z + r + 4); j++) for (let i = ci(x - r - 4); i <= ci(x + r + 4); i++) { const c = j * NN + i; for (let q = 0; q < KINDS.length; q++) was[q] = cost[KINDS[q]][c] > 0; buildCell(c); for (let q = 0; q < KINDS.length; q++) { const k = KINDS[q], on = cost[k][c] > 0; if (on === was[q]) continue; changed = true; if (!regOK[k]) continue; stale[k] = true; const R = reg[k]; if (!on) R[c] = 0; else for (let d = 0; d < 4; d++) { const a = i + DI[d], b = j + DJ[d]; if (a >= 0 && b >= 0 && a < NN && b < NN && R[b * NN + a]) { R[c] = R[b * NN + a]; break; } } } } if (changed) version++; }
  const was = []; // regions stay in use while slightly out of date; one kind is flooded again at most every 3 s
  function regReady(k) { if (!regOK[k]) { regions(k); return; } }
  function bridgeChanged(only) { fields.clear(); fq.length = 0; for (const k of KINDS) stale[k] = true; job = null; lastFlood = -1e9; version++; markDecks(); for (const b of world.bridges) { if (only && b !== only) continue; const x = (b.ax + b.bx) / 2, z = (b.az + b.bz) / 2; refresh(x, z, Math.hypot(b.bx - b.ax, b.bz - b.az) / 2 + 12); } buildShips(); }
  const stackA = new Int32Array(N);
  function* flood(k, R) { // no corner cutting; pauses every few thousand cells
    const C = cost[k]; R.fill(0); let id = 0, w = 0;
    for (let s = 0; s < N; s++) { if (!C[s] || R[s]) continue; id++; let n = 0; stackA[n++] = s; R[s] = id; while (n) { if (++w > 5000) { w = 0; yield; } const c = stackA[--n], i = c % NN, j = c / NN | 0; for (let q = 0; q < 8; q++) { const a = i + DI[q], b = j + DJ[q]; if (a < 0 || b < 0 || a >= NN || b >= NN) continue; const e = b * NN + a; if (!C[e] || R[e]) continue; if (q > 3 && (!C[j * NN + a] || !C[b * NN + i])) continue; R[e] = id; stackA[n++] = e; } } }
  }
  let job = null, spare = new reg.foot.constructor(N);
  function regions(k) { if (job) job = null; for (const _ of flood(k, reg[k])); regOK[k] = true; stale[k] = false; lastFlood = now(); }
  /** called every frame: brings one out-of-date region map up to date, a slice at a time (about 0.4 ms) */
  function tick() { if (!job) { if (now() - lastFlood < 4000) return; const k = KINDS.find(q => stale[q] && regOK[q]); if (!k) return; stale[k] = false; job = { k, it: flood(k, spare) }; } if (job.it.next().done) { const k = job.k, o = reg[k]; reg[k] = spare; spare = o; job = null; lastFlood = now(); if (stale[k]) return; } }
  const ok = (k, x, z) => Math.abs(x) < -NO - 2 && Math.abs(z) < -NO - 2 && cost[k][cell(x, z)] > 0;
  const region = (k, x, z) => { regReady(k); return reg[k][cell(x, z)]; };
  function nearest(k, x, z, maxR = 40, wantReg = 0) { const C = cost[k]; if (wantReg) regReady(k); const c0 = cell(x, z); if (C[c0] && (!wantReg || reg[k][c0] === wantReg)) return { x, z }; const I = ci(x), J = ci(z), M = Math.ceil(maxR / NC); let best = 1e9, bc = -1;
    for (let r = 1; r <= M; r++) { for (let j = J - r; j <= J + r; j++) { if (j < 0 || j >= NN) continue; const st = Math.abs(j - J) === r ? 1 : 2 * r; for (let i = I - r; i <= I + r; i += st) { if (i < 0 || i >= NN) continue; const c = j * NN + i; if (!C[c] || (wantReg && reg[k][c] !== wantReg)) continue; const d = (i - I) ** 2 + (j - J) ** 2; if (d < best) { best = d; bc = c; } } } if (bc >= 0 && r * r > best) break; } return bc < 0 ? null : { x: cx(bc), z: cz(bc) }; }
  const extra = new Float32Array(N), exStamp = new Uint32Array(N); const cache = new Map();
  function segCost(C, x0, z0, x1, z1) { // sum of cost along a straight line, 0 when blocked
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 1.6)); let s = 0; for (let i = 0; i <= n; i++) { const t = i / n, c = C[cell(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)]; if (!c) return 0; s += c; } return s / (n + 1) * L; }
  // ---- shared ways: for a far goal one map is made that says for every place which way to go, and everybody who goes there reads it. It is made in small slices
  const dead = new Map(); /* there was no way a moment ago: do not search again at once */ const FAR = 52, MAXF = EXTRA ? 60 : 26, fields = new Map(), fq = []; let fuse = 0; const fd = new Float32Array(N), fb = new Uint8Array(N); // fb: settled marks of the one that is being made
  const fh = { n: new Int32Array(N * 2), f: new Float32Array(N * 2), l: 0 }, fpush = (n, f) => { const A = fh.n, F = fh.f; let i = fh.l++; while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= f) break; F[i] = F[p]; A[i] = A[p]; i = p; } F[i] = f; A[i] = n; }, fpop = () => { const A = fh.n, F = fh.f, r = A[0]; if (--fh.l > 0) { const f = F[fh.l], n = A[fh.l], l = fh.l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= l) break; if (c + 1 < l && F[c + 1] < F[c]) c++; if (F[c] >= f) break; F[i] = F[c]; A[i] = A[c]; i = c; } F[i] = f; A[i] = n; } return r; };
  const OFF = Array.from({ length: 8 }, (_, k) => DJ[k] * NN + DI[k]), HD = Array.from({ length: 8 }, (_, k) => DL[k] * .5), SA = OFF.map((_, k) => DI[k]), SB = OFF.map((_, k) => DJ[k] * NN);
  function* grow(q) { // from the goal outwards; dir = the step that leads one cell closer. The rim of the map counts as settled, so no neighbour has to be checked for being outside
    const C = cost[q.kind], D = q.next; fd.fill(1e9); fb.fill(0); for (let i = 0; i < NN; i++) fb[i] = fb[N - 1 - i] = fb[i * NN] = fb[i * NN + NN - 1] = 1; D.fill(255); fh.l = 0; fd[q.hub] = 0; fb[q.hub] = 0; if (q.hub < NN || q.hub >= N - NN || q.hub % NN === 0 || q.hub % NN === NN - 1) return; fpush(q.hub, 0); let w = 0;
    while (fh.l) { const c = fpop(); if (fb[c]) continue; fb[c] = 1; if (++w > 400) { w = 0; yield; } const gc = fd[c], cc = C[c]; for (let k = 0; k < 8; k++) { const e = c + OFF[k]; if (fb[e]) continue; const ce = C[e]; if (!ce || k > 3 && (!C[c + SA[k]] || !C[c + SB[k]])) continue; const g2 = gc + HD[k] * (cc + ce); if (g2 < fd[e]) { fd[e] = g2; D[e] = k; fpush(e, g2); } } }
  }
  function field(kind, T) {
    const bx = (T % NN) >> 4, bz = (T / NN | 0) >> 4, key = kind + '_' + bx + '_' + bz + '_' + reg[kind][T]; let q = fields.get(key); if (q) { q.use = ++fuse; if (q.ready && q.v !== version && now() - q.t > 45000 && !q.it) { q.again = true; if (!fq.includes(q)) fq.push(q); } return q; }
    if (fields.size >= MAXF) { let b = null; for (const f of fields.values()) if (!fq.includes(f) && (!b || f.use < b.use)) b = f; if (!b) return null; fields.delete(b.key); q = { next: b.next }; } else q = { next: new Uint8Array(N) }; Object.assign(q, { key, kind, hub: T, use: ++fuse, ready: false, v: version, t: 0, it: null }); fields.set(key, q); fq.push(q); return q;
  }
  /** a slice of that work, at most ms long; called by every step of the battle */
  function work(ms = 1) { if (!fq.length) return; ms *= N / 230400; const t = performance.now(); do { const q = fq[0]; if (!q.it) { if (q.again) { q.old = q.next; q.next = new Uint8Array(N); q.make = q.next; q.next = q.old; } q.v = version; q.it = grow(q.again ? { kind: q.kind, hub: q.hub, next: q.make } : q); if (!cost[q.kind][q.hub]) { fq.shift(); fields.delete(q.key); continue; } } if (q.it.next().done) { if (q.again) { q.next = q.make; q.make = q.old = null; q.again = false; } q.it = null; q.ready = true; q.t = now(); fq.shift(); } } while (fq.length && performance.now() - t < ms); }
  const broken = q => { if (q.v !== version && !q.it && !q.again && now() - q.t > 1500) { q.again = true; fq.push(q); return undefined; } return null; }; // a crater or a fallen house lies on it: made anew. Otherwise there simply is no way
  /** the cells of the shared way from S towards T, [] when it is no use from here; undefined: it is still being made */
  function follow(kind, S, T, most = 4000) { const q = field(kind, T); if (!q) return []; if (!q.ready && !(q.it && !q.again && q.next[S] !== 255)) return undefined; /* half made will do, once it reaches this place */ const C = cost[kind], D = q.next, L = [S], ti = T % NN, tj = T / NN | 0; let c = S; for (let n = 0; n < most && c !== q.hub; n++) { const k = D[c]; if (k === 255 || !C[c]) return broken(q); c -= DJ[k] * NN + DI[k]; if (!C[c]) return broken(q); L.push(c); if (Math.hypot(c % NN - ti, (c / NN | 0) - tj) < 14) break; } return L; }
  function path(kind, x0, z0, x1, z1, { avoid = null, maxNodes = 5000, sync = false } = {}) {
    const C = cost[kind]; regReady(kind); let a = nearest(kind, x0, z0, 28); if (!a) return null; let R = reg[kind][cell(a.x, a.z)]; const e0 = nearest(kind, x1, z1, 36), Re = e0 ? reg[kind][cell(e0.x, e0.z)] : 0; if (e0 && Re !== R) { const a2 = nearest(kind, x0, z0, 13, Re); if (a2) { a = a2; R = Re; } } /* he stands in a tiny pocket beside the open ground */ const b = nearest(kind, x1, z1, 36, R); if (!b) return null;
    const S = cell(a.x, a.z), T0 = cell(b.x, b.z); let T = T0, head = null, tail = null; const key0 = kind + S + '_' + T0 + '_' + version; { const t = dead.get(key0); if (t !== undefined) { if (now() - t < 4000) return null; dead.delete(key0); } if (dead.size > 600) dead.clear(); } if (!avoid?.length && cache.has(key0)) return cache.get(key0).map(q => ({ ...q })); if (sync) maxNodes = ALL;
    else if (Math.hypot(T % NN - S % NN, (T / NN | 0) - (S / NN | 0)) > FAR) { const L = follow(kind, S, T); if (!L) { if (L === null) dead.set(key0, now()); return L; } if (L.length > 1) { if (avoid && avoid.length) { const k = Math.min(L.length - 1, 34); T = L[k]; tail = L.slice(k); } else { head = L; } } else maxNodes = ALL; }
    const S1 = head ? head[head.length - 1] : S, S0 = S; return search(kind, S1, T, S0, T0, head, tail, a, b, avoid, maxNodes, key0);
  }
  function search(kind, S, T, S0, T0, head, tail, a, b, avoid, maxNodes, key0) {
    const C = cost[kind], key = avoid && avoid.length ? null : key0;
    gen++; if (avoid) for (const v of avoid) { const r = v.r; for (let j = ci(v.z - r); j <= ci(v.z + r); j++) for (let i = ci(v.x - r); i <= ci(v.x + r); i++) { const c = j * NN + i, d = Math.hypot(cx(c) - v.x, cz(c) - v.z); if (d < r + 2) { if (exStamp[c] !== gen) { exStamp[c] = gen; extra[c] = 0; } extra[c] += (v.cost ?? 4) * (1 - d / (r + 2) * .6); } } }
    const ti = T % NN, tj = T / NN | 0, far = Math.hypot(ti - S % NN, tj - (S / NN | 0)), W = (1.12 + .33 * Math.min(1, Math.max(0, far - 30) / 90)) * (kind === 'wheel' || kind === 'track' ? .92 : kind === 'swim' || kind === 'amphib' ? 1.2 : 1), H = c => { const i = Math.abs(c % NN - ti), j = Math.abs((c / NN | 0) - tj); return W * (i > j ? i + .4142 * j : j + .4142 * i); };
    hl = 0; g[S] = 0; from[S] = -1; stamp[S] = gen; push(S, H(S)); let n = 0, found = false;
    while (hl) { const c = pop(); if (closed[c] === gen) continue; closed[c] = gen; if (c === T) { found = true; break; } if (++n > maxNodes) break; const i = c % NN, j = c / NN | 0, gc = g[c];
      for (let q = 0; q < 8; q++) { const p = i + DI[q], o = j + DJ[q]; if (p < 0 || o < 0 || p >= NN || o >= NN) continue; const e = o * NN + p, ce = C[e]; if (!ce || closed[e] === gen) continue; if (q > 3 && (!C[j * NN + p] || !C[o * NN + i])) continue; const ng = gc + DL[q] * (.5 * (C[c] + ce) + (exStamp[e] === gen ? extra[e] : 0)); if (stamp[e] !== gen || ng < g[e]) { stamp[e] = gen; g[e] = ng; from[e] = c; push(e, ng + H(e)); } } }
    if (!found) { if (n > maxNodes && maxNodes < ALL && !tail && !head) { const L = follow(kind, S0, T0); if (!L) { if (L === null) dead.set(key0, now()); return L; } if (L.length > 1) return search(kind, L[L.length - 1], T0, S0, T0, L, null, a, b, avoid, 20000, key0); return search(kind, S0, T0, S0, T0, null, null, a, b, avoid, ALL, key0); } dead.set(key0, now()); return null; }
    let pts = []; for (let c = T; c >= 0; c = from[c]) pts.push(c); pts.reverse();
    if (head || tail) { const G = pts.map(c => g[c]), add = (L, g0) => { const o = [g0]; for (let i = 1; i < L.length; i++) { const p = L[i - 1], q = L[i], dg = p % NN !== q % NN && (p / NN | 0) !== (q / NN | 0) ? 1.4142 : 1; o.push(o[i - 1] + dg * .5 * (C[p] + C[q])); } return o; }; if (head) { const H0 = add(head, 0), e = H0[H0.length - 1]; for (let i = 0; i < G.length; i++) G[i] += e; pts = [...head.slice(0, -1), ...pts]; G.unshift(...H0.slice(0, -1)); } else { const H1 = add(tail, G[G.length - 1]); pts = [...pts, ...tail.slice(1)]; G.push(...H1.slice(1)); if (tail[tail.length - 1] !== T0) b = { x: cx(tail[tail.length - 1]), z: cz(tail[tail.length - 1]) }; } gen++; for (let i = 0; i < pts.length; i++) g[pts[i]] = G[i]; }
    // string pulling, never making the route more expensive; keep bridge crossings on the centre line
    const P = pts.map(c => ({ x: cx(c), z: cz(c), d: kind !== 'boat' && kind !== 'ship' ? Math.max(0, deck[c]) : 0, g: g[c] * NC })); P[0].x = a.x; P[0].z = a.z; P[P.length - 1].x = b.x; P[P.length - 1].z = b.z;
    const Q = []; for (let i = 0; i < P.length; i++) { const d = P[i].d; if (d) { let e = i; while (e + 1 < P.length && P[e + 1].d === d) e++; const br = world.bridges[d - 1]; const ends = i > 0 || e < P.length - 1; if (ends) { const L = Math.hypot(br.bx - br.ax, br.bz - br.az), ux = (br.bx - br.ax) / L, uz = (br.bz - br.az) / L, pr = q => Math.max(0, Math.min(L, (q.x - br.ax) * ux + (q.z - br.az) * uz)), s0 = pr(P[i]), s1 = pr(P[e]), dr = s1 > s0 ? 1 : -1, on = s => ({ x: br.ax + ux * s, z: br.az + uz * s }), veh = kind !== 'foot' && kind !== 'swim';
        // a vehicle lines up in front of the bridge first, and leaves it straight
        if (veh && (s0 < 6 || s0 > L - 6) && Math.abs(s1 - s0) > 8) { const q = on(s0 - dr * 11), o = P[0], lat = Math.abs((o.x - br.ax) * uz - (o.z - br.az) * ux), al = (s0 - ((o.x - br.ax) * ux + (o.z - br.az) * uz)) * dr; if (ok(kind, q.x, q.z) && !(al < 11 && lat < 2)) Q.push({ ...q, g: P[i].g, pin: 2 }); }
        Q.push({ ...on(s0), g: P[i].g, pin: 1 }, { ...on(s1), g: P[e].g, pin: 1 }); if (veh && e < P.length - 1 && (s1 < 6 || s1 > L - 6) && Math.abs(s1 - s0) > 8) { const q = on(s1 + dr * 7); if (ok(kind, q.x, q.z)) Q.push({ ...q, g: P[e].g, pin: 2 }); } i = e; continue; } } Q.push(P[i]); }
    const o = []; let i = 0; while (i < Q.length - 1) { let k = i + 1; for (let s = i + 2; s < Q.length && s < i + 26; s++) { if (Q[s - 1].pin && s - 1 > i) break; if (avoid && s > i + 6) break; const sc = segCost(C, Q[i].x, Q[i].z, Q[s].x, Q[s].z); if (sc && sc <= (Q[s].g - Q[i].g) * 1.03 + .6) k = s; } i = k; o.push({ x: Q[i].x, z: Q[i].z, pin: Q[i].pin || 0 }); }
    if (!o.length) o.push({ x: b.x, z: b.z });
    if (key) { if (cache.size > 400) cache.clear(); cache.set(key, o); return o.map(q => ({ ...q })); } return o;
  }
  const onDeck = (x, z) => deck[cell(x, z)] !== 0;
  /** a place to stay: nobody parks on a bridge or at its end, where all the others want to pass */
  function offDeck(k, x, z) {
    const I = ci(x), J = ci(z), busy = (i, j) => { for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < NN && q < NN && deck[q * NN + p] > 0) return true; } return false; }; if (!busy(I, J)) return { x, z }; regReady(k); const R = reg[k][cell(x, z)]; let bc = -1, best = 1e9;
    for (let r = 1; r <= 34; r++) { for (let j = J - r; j <= J + r; j++) { if (j < 0 || j >= NN) continue; const st = Math.abs(j - J) === r ? 1 : 2 * r; for (let i = I - r; i <= I + r; i += st) { if (i < 0 || i >= NN) continue; const c = j * NN + i, d = (i - I) ** 2 + (j - J) ** 2; if (d >= best || !cost[k][c] || R && reg[k][c] !== R || busy(i, j)) continue; best = d; bc = c; } } if (bc >= 0 && r * r > best) break; } return bc < 0 ? { x, z } : { x: cx(bc), z: cz(bc) };
  }
  /** metres of deep water around a place (long ships need more than short ones) */
  const room = (x, z) => clear5[cell(x, z)] * NC;
  return { room, onDeck, offDeck, tick, work, get waiting() { return fq.length; }, path, ok, nearest, region, build, rebuild, refresh, bridgeChanged, cost, kinds: KINDS, cell, get version() { return version; }, get nodes() { return gen; } };
}

export function createCover(map, solids, nav) {
  const walls = [], craters = map.craters; let uid = 1; const tmp = { x: 0, z: 0 };
  const free = (x, z, r, y) => { let okk = true; solids.near(x, z, r + .5, s => { if (!okk || s.y1 < y + .4 || s.y0 > y + 1.6) return; const dx = x - s.x, dz = z - s.z; if (s.t === 'cyl') { if (dx * dx + dz * dz < (s.r + r) ** 2) okk = false; } else { const u = Math.abs(dx * s.c - dz * s.s) - s.hx, v = Math.abs(dx * s.s + dz * s.c) - s.hz; if (Math.hypot(Math.max(u, 0), Math.max(v, 0)) < r && (u < r && v < r)) okk = false; } }); return okk; };
  function find(x, z, radius, tx, tz, { kind = 'foot', max = 8, team = null } = {}) {
    const out = [], eye = map.height(tx, tz) + (kind === 'foot' ? 1.6 : 2.3), veh = kind === 'vehicle', cr = veh ? 2.6 : .34;
    const test = (px, pz, h, type, id, q) => {
      const d = Math.hypot(px - x, pz - z); if (d > radius) return; const y = map.height(px, pz); if (y < (veh ? -.8 : -.45) || !(nav.ok(veh ? 'track' : 'foot', px, pz) || (MAP.strict && !veh && nav.nearest('foot', px, pz, 4))) || (!veh && !free(px, pz, cr, y))) return;
      let vx = tx - px, vz = tz - pz; const L = Math.hypot(vx, vz) || 1; vx /= L; vz /= L;
      let s = q + .35 * (1 - d / radius) + (L < 25 ? -.25 : 0) + (y < 0 ? -.12 : 0); out.push({ x: px, z: pz, type, nx: vx, nz: vz, score: s, id, h });
    };
    // behind the shield of a friend: a planted energy wall, a big walker's screen, a wall of shields. Worth a run
    for (const w of walls) {
      if (team && w.team && w.team !== team || veh && !w.big || Math.hypot(w.x - x, w.z - z) > radius + (w.big ? 22 : 15)) continue; const dx = tx - w.x, dz = tz - w.z, L = Math.hypot(dx, dz) || 1; if ((dx * w.s + dz * w.c) / L < .5 || L < 5) continue; const n = veh ? 1 : w.n || 2, gap = veh ? 6.5 : w.gap || 1.15, back = (w.back || 1.1) + (veh ? 7 : 0);
      for (let r = 0; r < (veh ? 1 : w.rows || 1); r++) for (let i = -n; i <= n; i++) { if (!i && !w.mid) continue; const b = back + r * 1.6, px = w.x - w.s * b + w.c * i * gap, pz = w.z - w.c * b - w.s * i * gap, y = map.height(px, pz), d = Math.hypot(px - x, pz - z); if (y < -.45 || !nav.ok(veh ? 'track' : 'foot', px, pz) || !veh && !free(px, pz, cr, y)) continue; out.push({ x: px, z: pz, type: 'low', nx: dx / L, nz: dz / L, score: 1.5 + .35 * Math.max(-1, 1 - d / radius) - r * .1 - Math.abs(i) * .02, id: 'wall' + w.id + '_' + r + '_' + i, h: 1.25, w, wx: w.x, wz: w.z }); }
    }
    const near = []; solids.near(x, z, radius, s => { if (s.cov) near.push(s); });
    near.forEach(s => {
      const h = s.cov; if (!h || (veh && h < 1.5)) return; const gy = map.height(s.x, s.z), top = Math.min(s.y1 - gy, h); if (top < .45) return;
      let dx = s.x - tx, dz = s.z - tz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; const type = top < .85 ? 'prone' : top < 1.45 ? 'low' : 'high', q = type === 'low' ? .62 : type === 'high' ? .52 : .34;
      if (s.t === 'cyl') { if (veh && s.r < 1.6) return; const r = s.r + (veh ? 3.6 : .5); test(s.x + dx * r, s.z + dz * r, top, type, s.id || (s.id = uid++), q + Math.min(.25, s.r * .3)); return; }
      const du = dx * s.c - dz * s.s, dv = dx * s.s + dz * s.c, along = Math.abs(dv) * s.hx > Math.abs(du) * s.hz * .8 || s.hx > s.hz * 3 ? 0 : 1, gap = veh ? 3.4 : .5; if (veh && Math.max(s.hx, s.hz) < 2) return;
      const id = (s.id || (s.id = uid++)) * 64, half = along ? s.hz : s.hx, side = along ? Math.sign(du || 1) * (s.hx + gap) : Math.sign(dv || 1) * (s.hz + gap), step = type === 'high' ? Math.max(.1, half - .35) : 1.6; let k = 0;
      for (let e = -half + .35; e <= half - .3 + 1e-3; e += Math.max(step * (type === 'high' ? 2 : 1), .8)) { const u = along ? side : e, v = along ? e : side; test(s.x + u * s.c + v * s.s, s.z - u * s.s + v * s.c, top, type, id + k++, q + .18); if (k > 9) break; }
    });
    if (!veh) for (const c of craters) { const d = Math.hypot(c.x - x, c.z - z); if (d > radius || c.r < 1.5) continue; let dx = tx - c.x, dz = tz - c.z; const L = Math.hypot(dx, dz) || 1; test(c.x + dx / L * c.r * .5, c.z + dz / L * c.r * .5, .8, 'prone', 1e6 + c.id, .45 + Math.min(.15, c.r * .03)); }
    // folds in the ground: hull-down for vehicles, reverse slope for men
    for (let k = 0; k < 18; k++) { const a = k * 2.399963 + 1, r = radius * Math.sqrt((k + .5) / 18), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y = map.height(px, pz); if (y < .1) continue; const lo = veh ? 1.1 : .5, hi = veh ? 2.4 : 1.6; if (terr(px, y + lo, pz) && !terr(px, y + hi, pz)) test(px, pz, lo, veh ? 'low' : 'prone', 2e6 + (Math.round(px / 3) * 4096 + Math.round(pz / 3)), veh ? .7 : .4); }
    function terr(px, y, pz) { const dx = tx - px, dz = tz - pz, L = Math.hypot(dx, dz); for (let d = 1.5; d < L - 1; d += Math.max(2.5, L / 60)) { const t = d / L; if (y + (eye - y) * t < map.height(px + dx * t, pz + dz * t)) return true; } return false; }
    out.sort((a, b) => b.score - a.score); const res = []; // verify the best ones really break the line of sight
    for (const c of out) { if (res.length >= max) break; const y = map.height(c.x, c.z), hy = c.type === 'prone' ? .3 : c.type === 'low' ? .8 : 1.1; if (!c.w && c.id < 2e6 && solids.los(tx, eye, tz, c.x, y + (veh ? .8 : hy), c.z) > .35) continue; res.push(c); } return res;
  }
  function add({ x, z, r, h, yaw, hx, hz, y }) { const g = y ?? map.height(x, z), s = solids.add(hx ? { t: 'box', x, z, hx, hz, yaw: yaw || 0, y0: g - .5, y1: g + h, kind: 'prop', cov: h } : { t: 'cyl', x, z, r, y0: g - .5, y1: g + h, kind: 'prop', cov: h }); nav.refresh(x, z, (r || Math.hypot(hx, hz)) + 3); let on = true; return { solid: s, remove() { if (on) { on = false; solids.remove(s); nav.refresh(x, z, (r || Math.hypot(hx, hz)) + 3); } } }; }
  return { walls, find, add };
}
