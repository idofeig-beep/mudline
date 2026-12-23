// Quay walls and the elevated road of Ruin City as plain numbers: used for collision (also in tests without graphics) and by city-street.js, which draws them.
import { rng } from './rand.js';
import { RIVER, CANAL, RAMPS, HIGHWAY, BRIDGES, land, water, walled } from './city-plan.js';
const PI = Math.PI, hyp = Math.hypot;
let LN = null; const onBridge = (x, z, h) => BRIDGES.some(b => { const dx = b.bx - b.ax, dz = b.bz - b.az, l = hyp(dx, dz), u = ((x - b.ax) * dx + (z - b.az) * dz) / l, v = Math.abs((x - b.ax) * dz - (z - b.az) * dx) / l; return u > -9 && u < l + 9 && v < b.w / 2 + h + .3; });
/** quay walls as stretches {ax,az,bx,bz,nx,nz (towards the water),y,k: 'river'|'canal'|'harbour', par: parapet or not}, highway legs */
export function lines() {
  if (LN) return LN; const walls = [], r = rng(515); const run = (P, k, sg) => { for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], l = hyp(bx - ax, bz - az); if (l < .1) continue; const n = Math.max(1, Math.round(l / 4)), dx = (bx - ax) / l, dz = (bz - az) / l, nx = -dz * sg, nz = dx * sg; for (let j = 0; j < n; j++) { const a = j / n, b = (j + 1) / n, A = [ax + (bx - ax) * a, az + (bz - az) * a], B = [ax + (bx - ax) * b, az + (bz - az) * b], mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2; if (!walled(mx, mz)) continue; if (RAMPS.some(q => Math.abs((mx - q.x) * q.nz - (mz - q.z) * q.nx) < q.hw + 1.7 && Math.abs((mx - q.x) * q.nx + (mz - q.z) * q.nz) < 5)) continue; if (water(mx + nx * 3, mz + nz * 3) < .5 || water(mx - nx * 3, mz - nz * 3) > -.5) continue;
        walls.push({ ax: A[0], az: A[1], bx: B[0], bz: B[1], nx, nz, y: land(mx - nx, mz - nz) + .05, k, par: k === 'harbour' || onBridge(mx, mz, l / n / 2) ? 0 : r() < (k === 'canal' ? .16 : .13) ? 0 : 1 }); } } };
  const off = (C, sg) => C.map((p, i) => { const a = C[Math.max(0, i - 1)], b = C[Math.min(C.length - 1, i + 1)], l = hyp(b[0] - a[0], b[1] - a[1]); return [p[0] - (b[1] - a[1]) / l * p[2] * sg, p[1] + (b[0] - a[0]) / l * p[2] * sg]; }), clip = P => P;
  run(off(RIVER, -1), 'river', 1); run(off(RIVER, 1).filter(p => p[0] < 484 || p[1] < 86), 'river', -1); run(off(CANAL, 1), 'canal', -1); run(off(CANAL, -1), 'canal', 1); { const e = CANAL.at(-1); const P = []; for (let i = 0; i <= 6; i++) { const a = i / 6 * PI; P.push([e[0] + Math.cos(a) * 7, e[1] + Math.sin(a) * 7]); } run(P, 'canal', -1); }
  run([[478, 86], [574, 86], [574, 216], [428, 216], [428, 300], [690, 300], [690, 362], [588, 362]], 'harbour', -1);
  const legs = []; for (let u = 14; u < HIGHWAY.len - 10; u += 27) { const p = hw(u); legs.push({ ...p, u, wet: water(p.x, p.z) > -2, gone: false }); }
  return LN = { walls, legs }; }
/** the elevated road at distance u */
export function hw(u) { const H = HIGHWAY; let i = 1; while (i < H.L.length - 1 && H.L[i] < u) i++; const a = H.p[i - 1], b = H.p[i], l = H.L[i] - H.L[i - 1], t = (u - H.L[i - 1]) / l; return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }; }
/** spans of the elevated road: 0 whole, 1 fallen, 2 hanging */
export const spanState = i => ({ 38: 1, 39: 2, 47: 2, 24: 1, 25: 2 })[i] || 0;
/** a fishing boat that went down at her berth: x, z, yaw, list, how deep */
export const WRECK = { x: 446, z: 294.4, yaw: 1.62, roll: .3, y: -1.35 };
export function streetSolids(world) {
  const S = world.solids, { walls, legs } = lines(); for (const w of walls) if (w.par) { const l = hyp(w.bx - w.ax, w.bz - w.az); S.add({ t: 'box', x: (w.ax + w.bx) / 2 - w.nx * .1, z: (w.az + w.bz) / 2 - w.nz * .1, hx: l / 2, hz: .2, yaw: Math.atan2(-(w.bz - w.az), w.bx - w.ax), y0: w.y - 1, y1: w.y + .85, kind: 'building', obj: { static: 1, mat: 'stone' }, cov: .85 }); }
  S.add({ t: 'box', x: WRECK.x, z: WRECK.z, hx: 2.2, hz: 7.2, yaw: WRECK.yaw, y0: -6, y1: 2.2, kind: 'building', obj: { static: 1, mat: 'metal' }, cov: 0 });
  legs.forEach((g, i) => { const h = land(g.x, g.z); for (const e of [-1, 1]) S.add({ t: 'box', x: g.x - g.dz * 4.6 * e, z: g.z + g.dx * 4.6 * e, hx: .95, hz: .95, yaw: Math.atan2(g.dx, g.dz), y0: -12, y1: HIGHWAY.y - 1, kind: 'building', obj: { static: 1, mat: 'concrete' }, cov: 3 }); if (i && !spanState(i)) { const a = legs[i - 1], m = hw((a.u + g.u) / 2); S.add({ t: 'box', x: m.x, z: m.z, hx: HIGHWAY.hw, hz: (g.u - a.u) / 2, yaw: Math.atan2(m.dx, m.dz), y0: HIGHWAY.y - 1.5, y1: HIGHWAY.y + .1, kind: 'building', obj: { static: 1, mat: 'concrete' }, cov: 0 }); } }); }

