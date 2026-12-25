// daynight.js: the sun really travels. Four looks (golden hour, midday, night, storm) are mixed by the height of the sun; the two strongest skies cross-fade,
// sky light and reflections turn with the sun, the shadows follow, the moon takes over when the sun is gone, and by day a shower may pass.
import * as THREE from 'three';
import { U, W } from './atmo.js';
import { LOOKS } from './sky.js';
const S = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, D = Math.PI / 180, PI = Math.PI, DAY = .6; // share of the cycle with the sun up
const START = { golden: .055, day: .24, storm: .3, night: .74 }, NUM = ['env', 'sky', 'haze', 'hazeH', 'mist', 'mistH', 'wet', 'wind'], LOGN = { env: 1, haze: 1, mist: 1, hazeH: 1, sky: 1 }, V3 = ['sun', 'near', 'away'];

export function createDayNight(R) {
  const sky = R.sky, u = sky.mat.uniforms, look = { ...LOOKS.golden, grade: { lift: [0, 0, 0], gain: [1, 1, 1], sat: 1, con: 1 }, sun: [0, 0, 0], near: [0, 0, 0], away: [0, 0, 0] }, K = ['golden', 'day', 'night', 'storm'], w = { golden: 1, day: 0, night: 0, storm: 0 };
  let on = false, len = 720, t = START.golden, sets = null, busy = false, storm = 0, rain = 0, rainEnd = 0, nextRain = 1e9, envT = 0, envKey = '', envAz = 0, shT = 0, name = '', px = null, tex = null, rts = [null, null], ri = 0;
  // sky light turned round the vertical axis: sample it in 16 directions, fit the 9 numbers again
  const dirs = [], B = n => [1, n[1], n[2], n[0], n[0] * n[1], n[1] * n[2], 3 * n[2] * n[2] - 1, n[0] * n[2], n[0] * n[0] - n[1] * n[1]]; for (let i = 0; i < 24; i++) { const y = 1 - (i + .5) / 12, r = Math.sqrt(1 - y * y), a = i * 2.39996; dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  const fit = (() => { const M = dirs.map(B), A = Array.from({ length: 9 }, (_, i) => Array.from({ length: 18 }, (_, j) => j < 9 ? M.reduce((s, m) => s + m[i] * m[j], 0) : j - 9 === i ? 1 : 0)); for (let i = 0; i < 9; i++) { let p = i; for (let k = i; k < 9; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k; [A[i], A[p]] = [A[p], A[i]]; const q = A[i][i]; for (let j = 0; j < 18; j++) A[i][j] /= q; for (let k = 0; k < 9; k++) if (k !== i) { const f = A[k][i]; if (f) for (let j = 0; j < 18; j++) A[k][j] -= f * A[i][j]; } } return Array.from({ length: 9 }, (_, i) => M.map(m => m.reduce((s, v, j) => s + A[i][9 + j] * v, 0))); })();
  const sun = new THREE.Vector3(), moon = new THREE.Vector3(), dir = new THREE.Vector3();
  function place() { // where sun and moon stand
    const s = t < DAY ? t / DAY : t - 1 > -.05 ? (t - 1) / DAY : t / DAY, el = 60 * Math.sin(PI * s) * (s < 0 || s > 1 ? 1.35 : 1), az = -1.75 + 3.2 * s, m = Math.min(1, Math.max(0, (t - DAY) / (1 - DAY))), mel = 14 + 34 * Math.sin(PI * m), maz = -2.9 + 1.9 * m; return { el, az, mel, maz };
  }
  const lerp = (a, b, k) => a + (b - a) * k;
  function mixLook(P) {
    const wn = 1 - S(-9, 4, P.el), wd = S(9, 30, P.el), st = storm * (1 - wn); w.night = wn; w.day = (1 - wn) * wd * (1 - st); w.golden = (1 - wn) * (1 - wd) * (1 - st); w.storm = st;
    for (const k of NUM) { let s = 0; for (const q of K) if (w[q] > 0) s += w[q] * (LOGN[k] ? Math.log(LOOKS[q][k]) : LOOKS[q][k]); look[k] = LOGN[k] ? Math.exp(s) : s; } { let s = 0; for (const q of K) if (w[q] > 0) s += w[q] * Math.log(LOOKS[q].exp); look.exp = Math.exp(s) * (1 + 2.6 * wn * (1 - wn)); }
    for (const k of V3) for (let i = 0; i < 3; i++) { let s = 0; for (const q of K) if (w[q] > 0) s += w[q] * LOOKS[q][k][i]; look[k][i] = s; } for (const g of ['lift', 'gain']) for (let i = 0; i < 3; i++) { let s = 0; for (const q of K) s += w[q] * LOOKS[q].grade[g][i]; look.grade[g][i] = s; } look.grade.sat = K.reduce((s, q) => s + w[q] * LOOKS[q].grade.sat, 0); look.grade.con = K.reduce((s, q) => s + w[q] * LOOKS[q].grade.con, 0);
    // the light itself: warm and weak at the horizon, gone below it; then the moon
    const day = S(-.5, 7, P.el), low = 1 - S(4, 22, P.el), Ld = LOOKS.day.sun, Lg = LOOKS.golden.sun, Ls = LOOKS.storm.sun, hi = S(12, 34, P.el), mk = 1 - S(-11, -5, P.el), sunUp = P.el > -.6; for (let i = 0; i < 3; i++) { let c = lerp(Lg[i], Ld[i], hi) * lerp(1, [1.02, .74, .5][i], low * low); c = lerp(c, Ls[i], st) * day; look.sun[i] = sunUp ? c : LOOKS.night.sun[i] * mk; } look.rain = st > .35 ? st * LOOKS.storm.rain : 0; look.sand = LOOKS.storm.sand ? st : 0; look.night = wn; return { sunUp, mk, st };
  }
  const setV = (v, az, el) => v.set(Math.sin(az) * Math.cos(el * D), Math.sin(el * D), Math.cos(az) * Math.cos(el * D));
  function apply(dt, hard) {
    const P = place(), M = mixLook(P); setV(sun, P.az, Math.max(P.el, -4)); setV(moon, P.maz, P.mel); if (M.sunUp) setV(dir, P.az, Math.max(P.el, 3)); else dir.copy(moon);
    // the two skies that count
    const L = K.filter(k => w[k] > .001).sort((a, b) => w[b] - w[a]), pair = [L[0], L[1] || L[0]].sort((a, b) => K.indexOf(a) - K.indexOf(b)), a = sets[pair[0]], b = sets[pair[1]], mx = pair[0] === pair[1] ? 0 : w[pair[1]] / (w[pair[0]] + w[pair[1]]), azOf = k => k === 'night' ? P.maz : P.az;
    u.map.value = a.tex; u.map2.value = b.tex; u.mx.value = mx; u.p.value.set(azOf(pair[0]), a.info.range, LOOKS[pair[0]].sky, 1); u.p2.value.set(azOf(pair[1]), b.info.range, LOOKS[pair[1]].sky, 1); u.orb.value.set(sun.x, sun.y, sun.z, M.sunUp ? S(-1, 1.5, P.el) * (1 - M.st) * lerp(1, 1.6, 1 - S(3, 20, P.el)) : 0); u.moon.value.set(moon.x, moon.y, moon.z, 0); u.night.value = M.mk;
    W[0].x = dir.x; W[0].y = dir.y; W[0].z = dir.z; W[1].set(...look.sun, look.wet); W[2].set(...look.away, look.haze); W[3].set(...look.near, look.hazeH); W[4].x = look.mist; W[4].y = look.mistH; W[7].set(look.env * .9, look.env * .95, look.env, look.env); W[8].set(M.st * LOOKS.storm.rain, w.night, look.exp, 0); W[9].set(.8, .6, look.wind, 0);
    R.sun.position.copy(dir).multiplyScalar(500); R.sun.color.setRGB(...look.sun); R.sun.updateMatrixWorld(); R.scene.environmentIntensity = look.env; R.look = look; R.nightK = w.night;
    shT -= dt; if (hard || shT < 0) { shT = .2; const cs = {}, sn = {}, V = dirs.map(() => [0, 0, 0]); for (const k of K) if (w[k] > .001) { const d = azOf(k) - sets[k].az; cs[k] = Math.cos(d); sn[k] = Math.sin(d); } dirs.forEach((n, i) => { for (const k in cs) { const x = n[0] * cs[k] - n[2] * sn[k], z = n[2] * cs[k] + n[0] * sn[k], bb = B([x, n[1], z]), h = sets[k].sh; for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < 9; j++) s += bb[j] * h[j][c]; V[i][c] += s * w[k]; } } }); for (let j = 0; j < 9; j++) { const o = [0, 0, 0]; for (let i = 0; i < dirs.length; i++) for (let c = 0; c < 3; c++) o[c] += fit[j][i] * V[i][c]; U.sh.value[j].set(o[0], o[1], o[2], 0); } }
    env(pair, mx, azOf, dt, hard);
    const top = K.reduce((m, k) => w[k] > w[m] ? k : m, 'golden'); if (top !== name) { name = top; R.time = top; R.onTime?.(top, look); } else R.time = top;
    R.staticShadowDirty = true; // the far shadow map is redrawn all the time, an eighth per frame
  }
  /** reflections: one sky as it is, or a small mixed one every couple of seconds */
  function env(pair, mx, azOf, dt, hard) {
    envT -= dt; if (mx < .02 || mx > .98) { const k = mx < .5 ? pair[0] : pair[1]; if (envKey !== k) { envKey = k; R.scene.environment = sets[k].env; } R.scene.environmentRotation.y = azOf(k) - sets[k].az; return; }
    const key = pair.join(); if (!hard && envT > 0 && envKey === key) return; envT = 1.6; envKey = key; if (!px) { px = new Uint16Array(256 * 128 * 4); tex = new THREE.DataTexture(px, 256, 128, /* as large as the skies themselves: another size would need other shaders */ THREE.RGBAFormat, THREE.HalfFloatType); tex.mapping = THREE.EquirectangularReflectionMapping; tex.magFilter = tex.minFilter = THREE.LinearFilter; }
    const A = sets[pair[0]], Q = sets[pair[1]], sa = Math.round((azOf(pair[0]) - A.az) / (2 * PI) * 128), sb = Math.round((azOf(pair[1]) - Q.az) / (2 * PI) * 128), h = THREE.DataUtils.toHalfFloat, one = h(1); for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) { const o = (y * 512 + x * 2) * 4, i = (y * 128 + ((x + sa + 256) & 127)) * 3, j = (y * 128 + ((x + sb + 256) & 127)) * 3; for (let c = 0; c < 3; c++) px[o + c] = h(A.hd[i + c] * (1 - mx) + Q.hd[j + c] * mx); px[o + 3] = one; for (const q of [o + 4, o + 1024, o + 1028]) { px[q] = px[o]; px[q + 1] = px[o + 1]; px[q + 2] = px[o + 2]; px[q + 3] = one; } } tex.needsUpdate = true;
    ri = 1 - ri; const rt = rts[ri] = sky.pm.fromEquirectangular(tex, rts[ri]); R.scene.environment = rt.texture; R.scene.environmentRotation.y = 0;
  }
  const api = {
    get on() { return on; }, get len() { return on ? len : 0; }, get t() { return t; }, get weights() { return w; }, get storm() { return storm; },
    /** seconds for a whole day, 0 = off */
    async set(seconds) { if (!seconds) { if (on) { on = false; R.nightK = 0; await R.setTime(name || 'golden', true); } return; } len = seconds; if (on || busy) return; busy = true; sets = Object.fromEntries(await Promise.all(K.map(async k => [k, await sky.load(k)]))); busy = false; const from = R.time; on = true; name = ''; t = START[from] ?? START.golden; storm = rain = from === 'storm' ? 1 : 0; rainEnd = 60; nextRain = len * (.2 + Math.random() * .8); envKey = ''; apply(0, true); R.cut = true; },
    /** jump to a time of day (the button and the menu) */
    jump(k) { if (!on) return false; if (k === 'storm') { t = START.storm; rain = 1; rainEnd = Math.max(50, len * .1); } else { t = START[k]; rain = 0; storm = 0; } apply(0, true); R.cut = true; return true; },
    seek(v) { t = v; apply(0, true); R.cut = true; }, rain(v) { storm = rain = v; rainEnd = 60; },
    update(dt) { if (!on || !(dt > 0)) return; t = (t + dt / len) % 1; const P = place(); nextRain -= dt; if (nextRain < 0 && P.el > 22 && t < DAY * .7 && !rain) { rain = 1; rainEnd = Math.min(90, Math.max(35, len * .1)); nextRain = len * (1.1 + Math.random() * 1.6); } if (rain) { rainEnd -= dt; if (rainEnd < 0 || P.el < 12) rain = 0; } storm += Math.max(-dt / 14, Math.min(dt / 14, rain - storm)); apply(dt); },
  };
  return api;
}
