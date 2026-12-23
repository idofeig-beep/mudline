// rigmath.js: tiny allocation-free vector/quaternion helpers on flat arrays (x,y,z,w). `o` = offset into the array.
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export function qset(q, o, x, y, z, w) { q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = w; }
export function qcopy(q, o, a, i) { q[o] = a[i]; q[o + 1] = a[i + 1]; q[o + 2] = a[i + 2]; q[o + 3] = a[i + 3]; }
export function qmul(r, o, a, i, b, j) {
  const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = b[j], by = b[j + 1], bz = b[j + 2], bw = b[j + 3];
  r[o] = ax * bw + aw * bx + ay * bz - az * by; r[o + 1] = ay * bw + aw * by + az * bx - ax * bz;
  r[o + 2] = az * bw + aw * bz + ax * by - ay * bx; r[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qinv(r, o, a, i) { r[o] = -a[i]; r[o + 1] = -a[i + 1]; r[o + 2] = -a[i + 2]; r[o + 3] = a[i + 3]; }
export function qnorm(q, o) { const l = 1 / (Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]) || 1); q[o] *= l; q[o + 1] *= l; q[o + 2] *= l; q[o + 3] *= l; }
// yaw about y, then pitch about x (positive leans forward/down), then roll about z
export function qypr(q, o, yaw, pitch, roll = 0) {
  const c1 = Math.cos(pitch / 2), c2 = Math.cos(yaw / 2), c3 = Math.cos(roll / 2), s1 = Math.sin(pitch / 2), s2 = Math.sin(yaw / 2), s3 = Math.sin(roll / 2);
  q[o] = s1 * c2 * c3 + c1 * s2 * s3; q[o + 1] = c1 * s2 * c3 - s1 * c2 * s3; q[o + 2] = c1 * c2 * s3 - s1 * s2 * c3; q[o + 3] = c1 * c2 * c3 + s1 * s2 * s3;
}
export function qnlerp(r, o, a, i, b, j, t) {
  const s = a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3] < 0 ? -t : t, u = 1 - t;
  r[o] = a[i] * u + b[j] * s; r[o + 1] = a[i + 1] * u + b[j + 1] * s; r[o + 2] = a[i + 2] * u + b[j + 2] * s; r[o + 3] = a[i + 3] * u + b[j + 3] * s; qnorm(r, o);
}
export function qrot(r, o, q, i, x, y, z) {
  const qx = q[i], qy = q[i + 1], qz = q[i + 2], qw = q[i + 3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  r[o] = x + qw * tx + qy * tz - qz * ty; r[o + 1] = y + qw * ty + qz * tx - qx * tz; r[o + 2] = z + qw * tz + qx * ty - qy * tx;
}
// quaternion whose axes are X=(a), Y=(b), Z=(c) (orthonormal)
export function qbasis(q, o, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const t = ax + by + cz; let s;
  if (t > 0) { s = .5 / Math.sqrt(t + 1); q[o + 3] = .25 / s; q[o] = (bz - cy) * s; q[o + 1] = (cx - az) * s; q[o + 2] = (ay - bx) * s; }
  else if (ax > by && ax > cz) { s = 2 * Math.sqrt(1 + ax - by - cz); q[o + 3] = (bz - cy) / s; q[o] = .25 * s; q[o + 1] = (bx + ay) / s; q[o + 2] = (cx + az) / s; }
  else if (by > cz) { s = 2 * Math.sqrt(1 + by - ax - cz); q[o + 3] = (cx - az) / s; q[o] = (bx + ay) / s; q[o + 1] = .25 * s; q[o + 2] = (cy + bz) / s; }
  else { s = 2 * Math.sqrt(1 + cz - ax - by); q[o + 3] = (ay - bx) / s; q[o] = (cx + az) / s; q[o + 1] = (cy + bz) / s; q[o + 2] = .25 * s; }
  qnorm(q, o);
}
// frame with Y along (dx,dy,dz) and X as close as possible to (hx,hy,hz)
export function qframe(q, o, dx, dy, dz, hx, hy, hz) {
  let l = 1 / (Math.hypot(dx, dy, dz) || 1); dx *= l; dy *= l; dz *= l;
  let k = hx * dx + hy * dy + hz * dz; hx -= k * dx; hy -= k * dy; hz -= k * dz; l = Math.hypot(hx, hy, hz);
  if (l < 1e-5) { if (Math.abs(dx) < .8) { hx = 1 - dx * dx; hy = -dx * dy; hz = -dx * dz; } else { hx = -dz * dx; hy = -dz * dy; hz = 1 - dz * dz; } l = Math.hypot(hx, hy, hz); }
  hx /= l; hy /= l; hz /= l;
  qbasis(q, o, hx, hy, hz, dx, dy, dz, hy * dz - hz * dy, hz * dx - hx * dz, hx * dy - hy * dx);
}
// small seeded generator (deterministic simulations)
export function rng(seed) { let s = (seed * 2654435761 >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// smooth 1-d noise in -1..1
export function noise1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f), h = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; }; return h(i) * (1 - u) + h(i + 1) * u; }
