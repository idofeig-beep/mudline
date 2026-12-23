// Seeded random numbers and cheap value noise, shared by everything that has to look the same on every visit.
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

