// hex.js: a projected shield is a wall of six-sided panels, never a bubble. Every panel is a thing of its own: it can crack,
// burst and leave a gap that bullets really fly through, and grow back later. No drawing here; beams.js makes the picture.
const cache = new Map();
/** the panels of a shield. 'cap' = a curved wall before a walker (part of a sphere), 'arc' = the hand-held one (part of a tall drum) */
export function hexWall(s) {
  const key = s.kind + s.r + '/' + s.h + '/' + s.half; let W = cache.get(key); if (W) return W; const cap = s.kind === 'cap', r = s.r, a = cap ? 1.32 * Math.max(1, r / 15) : .43, lean = .30 / r, cells = []; const e0 = .40, se = Math.sin(e0), ce = Math.cos(e0);
  // flat sheet (u to the side, v up, metres) -> place in the world around a unit that looks along +z
  const at = cap ? (u, v) => { const h = Math.hypot(u, v) || 1e-6, t = h / r, S = Math.sin(t), C = Math.cos(t), ku = u / h * S, kv = v / h * S; return [ku * r, (C * se + kv * ce) * r, (C * ce - kv * se) * r]; }
    : (u, v) => { const q = u / r, y = v / s.h, k = r * (1 - lean * y * Math.abs(y)); return [Math.sin(q) * k, v, Math.cos(q) * k]; };
  const inside = cap ? (u, v) => { const p = at(u, v), el = Math.asin(p[1] / r), az = Math.abs(Math.atan2(p[0], p[2])) * Math.cos(el); return el > -.07 && el < 1.12 && az < s.half * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, el) / 1.16, 2) * .8)); }
    : (u, v) => Math.abs(u) < s.half * r + .02 && v > .02 && v < s.h - .1 && !(v > s.h * .72 && Math.abs(u) > s.half * r * .8);
  const dx = a * 1.5, dy = a * Math.sqrt(3), c0 = cap ? 0 : s.h * .5; for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) { const u = i * dx, v = (j + (i & 1) * .5) * dy + c0; if (!cap && Math.abs(u) > 4.5 || cap && Math.hypot(u, v) > r * 1.6 || !inside(u, v)) continue; const p = at(u, v); cells.push({ u, v, x: p[0], y: p[1], z: p[2] }); }
  cells.sort((p, q) => Math.hypot(p.u, (p.v - c0) * .9) - Math.hypot(q.u, (q.v - c0) * .9)); if (cells.length > 120) cells.length = 120; // from the middle outwards: the order in which they light up
  W = { key, a, at, cells, n: cells.length, cap, r, lean }; cache.set(key, W); return W;
}
/** fresh, whole wall. st: 0 = there, 1 = burst; t = when that happened; d = how cracked (0..1) */
export const hexState = W => ({ W, down: 0, st: new Uint8Array(W.n), t: new Float32Array(W.n).fill(-99), d: new Float32Array(W.n) });
const local = (s, x, y, z) => { const X = x - s.x, Z = z - s.z, S = Math.sin(s.yaw), C = Math.cos(s.yaw); return [X * C - Z * S, y - s.y, X * S + Z * C]; };
/** which panel is at this place; -1 = none, or a gap */
export function hexAt(s, x, y, z) { const W = s.hex.W, p = local(s, x, y, z), L = W.cells; let b = -1, bd = (W.a * 1.06) ** 2; if (!W.cap) { const k = Math.hypot(p[0], p[2]) || 1, q = (W.r * (1 - W.lean * (p[1] / s.h) ** 2)) / k; p[0] *= q; p[2] *= q; } const top = (s.up - .2) / .68 * W.n; for (let i = 0; i < L.length && i < top; i++) { const c = L[i], d = (c.x - p[0]) ** 2 + (c.y - p[1]) ** 2 + (c.z - p[2]) ** 2; if (d < bd) { bd = d; b = i; } } return b >= 0 && !s.hex.st[b] ? b : -1; }
/** how many panels should be gone at this strength: the first hits only crack, the last third falls apart fast */
const want = s => { let x = 1 - Math.max(0, s.hp) / s.max; if (s.kind === 'cap') x = Math.max(0, x - .45) / .55; /* the big one only cracks at first and holds together until almost half of its strength is gone */ return Math.min(s.hex.W.n - 1, Math.round(s.hex.W.n * .72 * Math.pow(Math.max(0, x - .06) / .94, 1.15))); };
/** a hit: the panel there cracks, and as the shield weakens those around the hit burst. Returns the panels that went */
export function hexHit(s, x, y, z, k, now) {
  const H = s.hex, W = H.W, p = local(s, x, y, z), D = W.cells.map((c, i) => [i, Math.hypot(c.x - p[0], c.y - p[1], c.z - p[2])]).filter(q => !H.st[q[0]]).sort((a, b) => a[1] - b[1]); const out = []; let n = want(s) - H.down; const big = W.cap ? k > 400 && s.hp < s.max * .55 : k > 130; if (big && n < 1 && D.length > 4) n = 1; // a tank shell always takes a piece with it
  for (const [i, d] of D) { if (n > 0) { n--; H.st[i] = 1; H.down++; H.t[i] = now + d * .012; H.d[i] = 1; out.push(W.cells[i]); continue; } const f = Math.exp(-d / (W.a * (1.1 + Math.min(2.4, k / 160)))); if (f < .05) break; H.d[i] = Math.min(1, H.d[i] + f * Math.min(.9, .10 + k / 300)); } return out;
}
/** all of it goes, in a wave from the place of the last hit */
export function hexBreak(s, x, y, z, now) { const H = s.hex, p = local(s, x, y, z); H.W.cells.forEach((c, i) => { if (H.st[i]) return; H.st[i] = 1; H.down++; H.d[i] = 1; H.t[i] = now + Math.hypot(c.x - p[0], c.y - p[1], c.z - p[2]) * (H.W.cap ? .026 : .07); }); }
/** gaps close again one panel at a time, the inner ones first */
export function hexGrow(s, now) { const H = s.hex; if (!s.on && s.up > .1 || now < (H.next || 0)) return; H.next = now + (H.W.cap ? .07 : .10); for (let i = 0; i < H.d.length; i++) if (!H.st[i] && now - s.hitT > 2) H.d[i] = Math.max(0, H.d[i] - .02); if (H.down <= want(s)) return; for (let i = 0; i < H.st.length; i++) if (H.st[i] && now - H.t[i] > 1.3) { H.st[i] = 0; H.down--; H.t[i] = now; H.d[i] = 0; return; } }
export const hexWorld = (s, c) => { const S = Math.sin(s.yaw), C = Math.cos(s.yaw); return { x: s.x + c.x * C + c.z * S, y: s.y + c.y, z: s.z - c.x * S + c.z * C }; };
