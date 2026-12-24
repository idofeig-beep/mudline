// mount-views.js: what horses and elephants add to the way living things move: lances that come down, riders that lean into the gallop, archers in the
// saddle and in the tower, a trunk that never keeps still. And the men who serve the great engines.
import { clamp, wrap, damp, lerp } from './rigmath.js';
const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, bump = (t, a, b, c) => t < b ? sm((t - a) / (b - a)) : 1 - sm((t - b) / (c - b));
export function createMountViews({ war, world, fx, audio, cam }) {
  void cam;
  const POSE = {
    horse(w, P, b, t, dead) { // the back works in the gallop, the head nods against it
      const u = w.u, D = u.def, ph = (w.gt || 0) * Math.PI * 2, k = clamp((u.speed - D.gait.trot) / 5, 0, 1), v = clamp(u.speed / 3, 0, 1), h = P[b.hull], q = dead ? 0 : 1; h.pitch += Math.sin(ph + .6) * .075 * k * q; h.y += Math.sin(ph + 2.2) * .07 * k * q; for (const i of b.neck) P[i].pitch += (.10 * k - .06 * (1 - v) + Math.sin(ph + 2.4) * .10 * k + Math.sin(ph * 2) * .025 * v * (1 - k)) * q; if (b.head >= 0) P[b.head].pitch += (.06 - .10 * k + Math.sin(ph + 1.4) * .05 * k) * q; if (w.br === undefined || t > w.br) { w.br = t + 6 + Math.random() * 12; w.brT = t; } const g = Math.exp(-((t - w.brT - .7) ** 2) * 6) * (1 - v) * q; for (const i of b.neck) { P[i].pitch += g * .28; P[i].yaw += g * .12 * Math.sin(t * 9); }
    },
    cavalry(w, P, b, t, dead) {
      POSE.horse(w, P, b, t, dead); const u = w.u, L = w.v.part('lance'), M = w.v.part('man'), k = dead ? .4 : sm(u.lance || 0), run = clamp(u.speed / 10, 0, 1), A = u.act?.k === 'stab' ? (t - u.act.t0) / u.act.T : -1, j = A >= 0 ? bump(A, 0, .45, 1) : 0; if (M) { M.pitch = lerp(-.02 + .02 * Math.sin(t * 1.4 + u.id), .30, k * run) + j * .16 - (P[b.hull].pitch || 0) * .45; M.roll = -(P[b.hull].roll || 0) * .4; M.yaw = -.10 * k; } if (L) { L.pitch = lerp(.02 + .015 * Math.sin(t * 2.1), 1.42 - (M?.pitch || 0) - (P[b.hull].pitch || 0) * .5, k) + .05 * Math.sin((w.gt || 0) * 6.28 + 1) * run; L.yaw = .10 * k; const F = w.v.part('pen'); if (F) F.yaw = Math.PI * sm(k * 1.3 - .2) + Math.sin(t * (5 + run * 9) + u.id) * (.16 + .12 * run) + (1 - run) * .5 * Math.sin(t * .6 + u.id); L.z = -.22 * bump(A, 0, .2, .45) * (A >= 0 ? 1 : 0) + (A > .2 ? .40 * bump(A, .2, .45, 1) : 0); }
    },
    rider(w, P, b, t, dead) { POSE.horse(w, P, b, t, dead); },
    elephant(w, P, b, t, dead) {
      const u = w.u, R = w.v.type.meta.rig, ix = w.v.type.ix, A = u.act, a = A && !dead ? clamp((t - A.t0) / A.T, 0, 1) : 0, hit = A?.a.at || .5, id = u.id, mad = u.mad === 1 ? 1 : 0; w.trk ||= [0, 0, 0, 0]; const up = A && (A.k === 'roar' || A.k === 'slam') ? bump(a, 0, hit * .8, 1) : 0, tos = A?.k === 'toss' ? 1 : 0, gore = A?.k === 'bite' ? bump(a, 0, hit, 1) : 0;
      R.trunk.forEach((n, i) => { const p = P[ix[n]], c = tos ? (a < hit ? lerp(0, .34, sm(a / hit)) - (i ? 0 : .5 * sm(a / hit)) : lerp(.34, -.75, sm((a - hit) / .18)) * (a > .85 ? (1 - a) / .15 : 1)) : 0, rest = .05 * Math.sin(t * .9 + id - i * .7) + (i > 1 ? .10 + .10 * Math.sin(t * .37 + id * 2) : -.03); w.trk[i] = damp(w.trk[i], dead ? .12 : rest + c - up * (i === 0 ? 1.15 : .55) - mad * (i === 0 ? .7 : .2) - gore * .25, 9, w._dt); p.pitch = w.trk[i]; p.yaw = dead ? 0 : .07 * Math.sin(t * .7 + id - i * .9) * (1 + i * .5) + clamp((u.yawV || 0) * -.2, -.2, .2); });
      const fl = .16 + .10 * Math.sin(t * .8 + id) + (mad + up) * .7, q = Math.sin(t * (mad ? 7 : 1.9) + id) * (mad ? .30 : .14); R.ears.forEach((n, i) => { const p = P[ix[n]]; p.yaw = dead ? 0 : (i ? 1 : -1) * (q + fl * .5 - .1); }); if (b.head >= 0) { P[b.head].pitch += -up * .28 + gore * .34 * (a < hit ? -1 : .4); P[b.head].yaw += Math.sin(t * .5 + id) * .05; } const tw = P[ix.tw]; if (tw) { w.twR = damp(w.twR || 0, -(P[b.hull].roll || 0) * .7 - (u.yawV || 0) * .05, 3, w._dt); tw.roll = w.twR; tw.pitch = -(P[b.hull].pitch || 0) * .6; }
    },
  };
  return {
    pose(w, dt, dead, P, b) { w._dt = dt; POSE[w.u.def.id]?.(w, P, b, war.time, dead); },
    frame(w, dt, D) {
      const u = w.u, sp = u.speed; if (D > 260 || !u.alive || sp < 6) return; const p = u.pos; w.du = (w.du || 0) + dt * sp; if (w.du > 3.2) { w.du = 0; const s = world.surface(p.x, p.z, p.y); if (s === 'water') fx.splash?.({ x: p.x, y: 0, z: p.z }, .8); else { fx.dust?.({ x: p.x - Math.sin(u.yaw) * .8, y: p.y + .1, z: p.z - Math.cos(u.yaw) * .8 }, { x: 0, y: .8, z: 0 }, .7, s); if (Math.random() < .5) fx.debris?.({ x: p.x, y: p.y + .1, z: p.z }, 2, .3, { x: -Math.sin(u.yaw) * 3, y: 2.6, z: -Math.cos(u.yaw) * 3 }, 'dirt'); } }
    },
    /** the men up there: s.q says who he is, `bow` which of the archers in the brain he plays */
    crew(w, s, dt) {
      const u = w.u, i = s.anim.in, q = s.q; s.short = q.short || 0; if (q.bow === undefined) { if (q.pose) i.seat = q.pose; return; } const B = u.crew?.[q.bow]; if (!B) return; const act = B.pull > 0, up = B.up > .35 || act; i.up = up ? 1 : 0; i.seat = up ? q.aim : q.pose; if (q.turn) { q._y = undefined; s.ty = (s.ty || 0) + clamp(wrap((up ? B.yaw : 0) - (s.ty || 0)) * 6 * dt, -3.5 * dt, 3.5 * dt); s.q = q.own ? q : (s.q = { ...q, own: 1 }); s.q.yaw = s.ty; i.aimYaw = clamp(wrap(B.yaw - s.ty), -.8, .8); } else i.aimYaw = B.yaw; i.aimPitch = B.pit; i.lookYaw = up ? 0 : i.lookYaw; i.action = act ? 'm_loose' : null; i.t = act ? war.time - B.t0 : 0; i.dur = B.D;
    },
  };
}
