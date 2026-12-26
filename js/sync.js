// sync.js: one battle on several screens. The host fights it and writes down what happens (record), everybody else only plays it back (replay).
import { Out, In, Words, Diff, Merge, put, get, dice, isUnit, Q } from './codec.js';
const VIEW = ['shot', 'wreck', 'kick', 'smoke', 'tube', 'ragdoll', 'tracks', 'rocket', 'weapon', 'unshield', 'shock', 'mark', 'lit', 'let_go', 'hit', 'expire', 'door', 'vanish'], SMALL = new Set(['footprint', 'casing', 'dust', 'steam', 'powder', 'burnSpot', 'hoverPad']), EV = { fx: 1, hand: 2, snd: 3, map: 4, shake: 5, emit: 6, view: 7, shot: 8, shotEnd: 9, mine: 10, mineEnd: 11, bridge: 12, arrow: 13, arrowEnd: 14, stone: 15, wash: 16 }, MUTE = new Set(['heat']);
const lists = world => [world.trees, world.props, world.buildings, world.bridges, world.rocks, world.layout?.bushes || [], world.outposts];
const near = (P, p, r) => { for (const c of P) if (Math.abs(c.x - p.x) < r && Math.abs(c.z - p.z) < r) return true; return false; };

// ================================================================== the host
export function record({ war, world, extra, send, mine }) {
  const fx = war.fx, audio = war.audio, cam = war.cam, view = war.view, W0 = {}; let words = new Words(), diff = new Diff(), E = new Out(), bufs = [], seq = 0, key = true, mute = 0, hid = 0, deep = 0, G0 = Diff.shadow(); const known = new Map(), shots = new Map(), trails = new WeakMap(), arrows = new Map(); let shotN = 0, mineN = 0, arrowN = 0, away = [];
  const no = new Map(); lists(world).forEach((L, k) => (L || []).forEach((o, i) => { if (o && typeof o === 'object') no.set(o, [k, i]); })); const ref = o => no.get(o), eyes = []; // where the others look from
  const ev = (k, ...a) => { E.u8(k); for (const v of a) put(E, words, v, ref); }, args = a => { let n = a.length; while (n && (a[n - 1] === undefined || typeof a[n - 1] === 'function')) n--; return a.slice(0, n); };
  // ---- effects, sounds and shaking. What the pictures of the units draw themselves is not written down: the others have the same pictures
  const made = new Map(); war.fx = new Proxy(fx, { get(t, k) { let f = made.get(k); if (f) return f; const g = t[k]; if (typeof g !== 'function') return g; f = (...a) => { const r = g(...a); if (mute || typeof k !== 'string') return r; if (k === 'trail') { if (r) trails.set(r, a[0]); return r; } if (!eyes.length) return r; if (SMALL.has(k)) { const p = a[0]; if (p && typeof p.x === 'number' && !near(eyes, p, 170)) return r; } const h = r && typeof r === 'object' && typeof r.stop === 'function' ? ++hid : 0; ev(EV.fx, k, h, args(a)); return h ? handle(r, h) : r; }; made.set(k, f); return f; } });
  const handle = (r, h) => new Proxy(r, { get(t, k) { const g = t[k]; return typeof g === 'function' ? (...a) => { if (!mute && eyes.length) ev(EV.hand, h, k, args(a)); return g.apply(t, a); } : g; }, set(t, k, v) { t[k] = v; return true; } });
  war.audio = Object.create(audio, { play: { value: (n, p, o) => { if (!mute && eyes.length) { const m = o && o.own ? { ...o, own: undefined } : o; ev(EV.snd, n, p || null, m || null); if (m !== o && mine && mine()?.id !== o.id) o = m; } return audio.play(n, p, o); } }, loop: { value: (...a) => audio.loop(...a) } });
  if (cam) war.cam = Object.create(cam, { shake: { value: (p, k) => { if (!mute && eyes.length) ev(EV.shake, p, k); return cam.shake?.(p, k); } } });
  const say = war.emit; war.emit = (t, e) => { if (!mute && eyes.length && !MUTE.has(t)) ev(EV.emit, t, e); say(t, e); };
  // ---- what changes the map: the others do the same with the same dice
  for (const k of ['blast', 'crush', 'bulletHit', 'structureLost']) { const f = W0[k] = world[k]; world[k] = (...a) => { if (deep || mute) return f(...a); deep = 1; const s = 1 + (Math.random() * 1e9 | 0); try { const r = dice(s, () => f(...a)); if (k !== 'crush' || r) ev(EV.map, k, s, args(a)); return r; } finally { deep = 0; } }; }
  const washT = new Map(); W0.wash = world.wash; world.wash = (id, x, y, z, r, s) => { W0.wash(id, x, y, z, r, s); const t = washT.get(id); if (mute || !eyes.length || t && war.time - t < .13 && war.time >= t) return; washT.set(id, war.time); ev(EV.wash, String(id), { x, y, z }, r, s); };
  for (const b of world.bridges) { const f = b.repair; if (f) { b.net0 = f; b.repair = n => { if (!mute) ev(EV.bridge, b, n); return f.call(b, n); }; } }
  // for those who come later: everything that happened to the ground
  const M = world.map, log = [], keep = (n, f, cap) => (...a) => { if (log.length < cap) log.push([n, a.map(v => typeof v === 'number' ? +v.toFixed(2) : v)]); return f.apply(M, a); }; W0.crater = M.crater; W0.burn = M.burn; M.crater = keep('crater', M.crater, 900); M.burn = keep('burn', M.burn, 600);
  const F = world.vis.props?.frac, holes = []; if (F?.hit) { W0.hit = F.hit; F.hit = (b, h) => { if (holes.length < 900 && no.has(b)) holes.push([no.get(b)[1], JSON.parse(JSON.stringify(h, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v))]); return W0.hit.call(F, b, h); }; }
  const broken = () => lists(world).map((L, k) => k === 0 || k === 1 || k === 2 || k === 5 ? (L || []).reduce((a, o, i) => { if (!o.alive) a.push(i); return a; }, []) : []); let told = broken().map(L => new Set(L)), fixT = 0;
  // ---- pictures of the units, shots, mines, arrows
  const wrap = u => { const v = u.view; if (!v || v.net_) return; v.net_ = 1; for (const k of VIEW) { const f = v[k]; if (typeof f !== 'function') continue; v[k] = (...a) => { if (!mute && !deep && eyes.length) { ev(EV.view, u, k, args(a)); deep = 1; try { return f.apply(v, a); } finally { deep = 0; } } return f.apply(v, a); }; } };
  const A = war.arsenal, add = A.add; A.add = p => { add.call(A, p); const id = p.net = ++shotN; shots.set(p, id); ev(EV.shot, id, p.type, p.view || null, p.scale || 1, (p.trail && trails.get(p.trail)) || null, p.d, p.d.cal || 0, p.p, p.v, p.team); return p; };
  if (view) { W0.drop = view.dropShot; view.dropShot = p => { if (shots.delete(p)) ev(EV.shotEnd, p.net); W0.drop.call(view, p); }; W0.am = view.addMine; W0.dm = view.dropMine; view.addMine = m => { m.net = ++mineN; ev(EV.mine, m.net, { x: m.x, y: m.y, z: m.z }); W0.am.call(view, m); }; view.dropMine = m => { ev(EV.mineEnd, m.net); W0.dm.call(view, m); }; }
  W0.rest = war.restStone; if (W0.rest) war.restStone = q => { ev(EV.stone, { x: q.x, y: q.y, z: q.z, stone: q.stone, t: q.t, id: q.id }); W0.rest(q); };

  function state() {
    const o = new Out(4096); // units: new ones first with their name, then every change
    const L = []; for (const u of war.units) L.push(u); for (const u of war.dead) L.push(u); const seen = new Set(), gone = [];
    for (const u of L) { seen.add(u.id); wrap(u); } for (const [id] of known) if (!seen.has(id)) { gone.push(id); known.delete(id); } o.vu(gone.length); for (const id of gone) o.vu(id);
    for (const u of L) {
      let k = known.get(u.id), fresh = !k; if (fresh) known.set(u.id, k = { s: Diff.shadow(), t: 0 }); u.ord_ = !!(u.squad?.force && !u.squad.force.bot || u.order || u.task) || undefined;
      const far = !fresh && u.alive && !near(eyes, u.pos, 420), rest = !fresh && !u.alive && !u.dying && war.time - (u.deadT || 0) > 3; if (far && (seq + u.id) % 3 || rest && (seq + u.id) % 12) continue;
      const n0 = o.n; o.vu(u.id); o.u8((fresh ? 1 : 0) + (far ? 2 : 0)); if (fresh) { words.put(o, u.def.id); words.put(o, u.team); } const n1 = o.n; diff.run(o, words, u, k.s, ref); if (o.n === n1 && !fresh) { o.n = n0; continue; } o.vu(0);
    } o.vu(0);
    diff.run(o, words, extra(), G0, ref); o.vu(0);
    { const S = [...shots]; o.vu(S.length); for (const [p, id] of S) { o.vu(id); o.u8(p.trail ? 1 : 0); o.vi(Math.round(p.p.x * 16)); o.vi(Math.round(p.p.y * 16)); o.vi(Math.round(p.p.z * 16)); o.vi(Math.round(p.v.x * 4)); o.vi(Math.round(p.v.y * 4)); o.vi(Math.round(p.v.z * 4)); } }
    return o.take();
  }
  function flying() { if (!war.arrows.length && !arrows.size) return; const on = new Set(war.arrows); for (const a of war.arrows) if (!arrows.has(a)) { arrows.set(a, ++arrowN); ev(EV.arrow, arrowN, { x: a.x, y: a.y, z: a.z }, { x: a.vx, y: a.vy, z: a.vz }, a.kind, a.fire, a.big, a.stone || 0, a.id); } for (const [a, id] of arrows) if (!on.has(a)) { arrows.delete(a); ev(EV.arrowEnd, id, a.x, a.y, a.z); } }
  return {
    eyes, get bytes() { return this.sum; }, sum: 0, quiet(f) { mute++; try { return f(); } finally { mute--; } },
    /** somebody new: the next packet holds everything */
    fresh() { key = true; }, world() { return { log, holes, broken: broken() }; },
    after() { // one step is over
      flying(); if (!eyes.length) { E.n = 0; bufs.length = 0; return; } bufs.push(E.take()); if (bufs.length < 2) return; if (key) { key = false; words = new Words(); diff = new Diff(); G0 = Diff.shadow(); known.clear(); bufs = [new Uint8Array(0), new Uint8Array(0)]; seq = 0; this.first = true; }
      const h = new Out(1024), s = state(); h.u8(1); h.u8(this.first ? 1 : 0); this.first = false; h.f64(war.time); for (const b of bufs) { h.vu(b.length); h.raw(b); } h.raw(s); bufs.length = 0; seq++; const b = h.take(); this.sum += b.length; send(b);
      if (war.time > fixT || war.time < fixT - 9) { fixT = war.time + 2; const N = broken(), add = N.map((L, k) => L.filter(i => !told[k].has(i))); told = N.map(L => new Set(L)); if (add.some(L => L.length)) send(JSON.stringify({ t: 'broken', broken: add })); }
    },
    clear() { log.length = holes.length = 0; told = broken().map(L => new Set(L)); known.clear(); shots.clear(); arrows.clear(); key = true; E.n = 0; bufs.length = 0; },
    stop() { war.fx = fx; war.audio = audio; war.cam = cam; war.emit = say; for (const k of ['blast', 'crush', 'bulletHit', 'structureLost', 'wash']) world[k] = W0[k]; for (const b of world.bridges) if (b.net0) b.repair = b.net0; M.crater = W0.crater; M.burn = W0.burn; if (F?.hit && W0.hit) F.hit = W0.hit; A.add = add; if (view) { view.dropShot = W0.drop; view.addMine = W0.am; view.dropMine = W0.dm; } if (W0.rest) war.restStone = W0.rest; },
  };
}

// ================================================================== everybody else
export function replay({ war, world, onExtra, mine, still }) { // still: only the picture and the sound, no messages
  const fx = war.fx, audio = war.audio, cam = war.cam, A = war.arsenal, units = new Map(), Z = new Map(), queue = [], T = [], hands = new Map(), shots = new Map(), mines = new Map(), arrows = new Map(), late = new Map(), root = {}; let words = new Words(), merge = new Merge(), cur = null, phase = 0, ready = false, GZ = [], pad = 2, dry = 2;
  const LS = lists(world), haz = world.onHazard; world.onHazard = null;
  const un = { unit: id => units.get(id) || { late: late.get(id) || late.set(id, []).get(id) }, ref: (k, i) => LS[k]?.[i] || null }, evs = { unit: id => ({ $u: id }), ref: (k, i) => ({ $r: LS[k]?.[i] || null }) }, own = v => v && typeof v === 'object' ? '$u' in v ? units.get(v.$u) || null : '$r' in v ? v.$r : Array.isArray(v) ? v.map(own) : (() => { for (const k in v) if (v[k] && typeof v[k] === 'object') v[k] = own(v[k]); return v; })() : v, N = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 2, 6: 2, 7: 3, 8: 10, 9: 1, 10: 2, 11: 1, 12: 2, 13: 8, 14: 4, 15: 1, 16: 4 };
  function events(b) { const i = new In(b), L = []; while (i.n < b.length) { const k = i.u8(), a = []; for (let j = 0; j < N[k]; j++) a.push(get(i, words, evs)); L.push([k, a]); } return L; }
  /** a packet is taken apart as soon as it is here, and carried out when its time has come */
  function read(b) {
    const i = new In(b); i.u8(); const first = i.u8(); if (first) { words = new Words(); merge = new Merge(); Z.clear(); GZ = []; queue.length = 0; ready = true; } if (!ready) return; const q = { first, t: i.f64(), ev: [], gone: [], u: [], shots: [] };
    for (let k = 0; k < 2; k++) { const n = i.vu(); q.ev.push(events(b.subarray(i.n, i.n + n))); i.n += n; } for (let n = i.vu(); n > 0; n--) { const id = i.vu(); q.gone.push(id); Z.delete(id); }
    const lazy = { unit: id => ({ $u: id }), ref: un.ref }; for (let id; (id = i.vu());) { const f = i.u8(), e = { id, far: f & 2 }; if (f & 1) { e.type = words.get(i); e.team = words.get(i); Z.set(id, []); } e.L = merge.read(i, words, lazy, Z.get(id) || Z.set(id, []).get(id)); q.u.push(e); } q.x = merge.read(i, words, lazy, GZ);
    for (let n = i.vu(); n > 0; n--) q.shots.push([i.vu(), i.u8(), i.vi() / 16, i.vi() / 16, i.vi() / 16, i.vi() / 4, i.vi() / 4, i.vi() / 4]); q.m = merge; queue.push(q);
  }
  const born = (id, u) => { units.set(id, u); const L = late.get(id); if (L) { for (const f of L) f(u); late.delete(id); } };
  const refs = L => { for (let j = 2; j < L.length; j += 3) if (L[j]?.$u !== undefined) L[j] = un.unit(L[j].$u); return L; };
  function begin(q) {
    if (q.first) { const on = new Set(q.u.map(e => e.id)); for (const [id, u] of units) if (!on.has(id)) { war.remove(u); units.delete(id); } for (const s of shots.values()) { s.trail?.stop(); war.view?.dropShot(s); } shots.clear(); A.shots.length = 0; }
    for (const id of q.gone) { const u = units.get(id); if (u) { war.remove(u); units.delete(id); } }
    for (const e of q.u) if (e.type && !units.has(e.id)) { const at = {}; for (let j = 0; j < e.L.length; j += 3) { const p = q.m.P[e.L[j]], up = q.m.P[p.up]; if (up.key === 'pos' && !up.up) at[p.key] = e.L[j + 2]; } war.ids = e.id - 1; const u = war.puppet(e.type, e.team, at.x || 0, at.y || 0, at.z || 0); u.id = e.id; born(e.id, u); e.fresh = 1; }
    play(q.ev[0]); for (const e of q.u) { const u = units.get(e.id); if (!u) continue; if (e.fresh) { const P = u.pilot; q.m.write(u, refs(e.L), 1, null); u.snapshot(); const v = u.view; if (v && 'ry' in v) { v.ry = u.yaw; v.x = u.pos.x; v.y = u.pos.y; v.z = u.pos.z; } } else q.m.write(u, refs(e.L), e.far ? 6 : 2, T); }
    q.m.write(root, refs(q.x), 1, null); onExtra(root, q.first);
    for (const s of q.shots) { const p = shots.get(s[0]); if (!p) continue; p.to = s; p.k = 2; if (!s[1] && p.trail) { p.trail.stop(); p.trail = null; } }
  }
  function tween() { let w = 0; for (let j = 0; j < T.length; j += 5) { const o = T[j], k = T[j + 1], n = T[j + 4]; if (n <= 1) o[k] = T[j + 2]; else { o[k] += (T[j + 3] - o[k]) / n; T[w] = o; T[w + 1] = k; T[w + 2] = T[j + 2]; T[w + 3] = T[j + 3]; T[w + 4] = n - 1; w += 5; } } T.length = w; }
  function fly(dt) {
    for (const p of A.shots) { const a = p.p; p.o = { x: a.x, y: a.y, z: a.z }; p.t += dt; if (p.k > 0) { const s = p.to; a.x += (s[2] - a.x) / p.k; a.y += (s[3] - a.y) / p.k; a.z += (s[4] - a.z) / p.k; p.v.x = s[5]; p.v.y = s[6]; p.v.z = s[7]; p.k--; } else { a.x += p.v.x * dt; a.y += p.v.y * dt; a.z += p.v.z * dt; } p.trail?.move(a, dt); }
    for (const a of war.arrows) { a.t += dt; a.vy -= 9.8 * dt; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; }
  }
  function play(L) {
    for (const [k, a] of L) try { const v = own(a); switch (k) {
      case EV.fx: { if (quick) break; const r = fx[v[0]]?.(...v[2]); if (v[1] && r) hands.set(v[1], r); break; } case EV.hand: { const h = hands.get(v[0]); h?.[v[1]]?.(...v[2]); if (v[1] === 'stop') hands.delete(v[0]); break; }
      case EV.snd: if (!quick) { const o = v[2] || undefined, m = mine(); if (o && m && o.id === m.id) o.own = true; audio.play(v[0], v[1], o); } break; case EV.map: dice(v[1], () => world[v[0]](...v[2])); break; case EV.shake: if (!quick) cam?.shake?.(v[0], v[1]); break;
      case EV.emit: if (still) break; if (!quick || v[0] === 'over') war.emit(v[0], v[1]); break; case EV.view: { const w = v[0]?.view; w?.[v[1]]?.(...v[2]); break; }
      case EV.shot: { const p = { id: v[0], net: v[0], type: v[1], view: v[2], scale: v[3], d: v[5] || { cal: v[6] }, p: v[7], v: v[8], team: v[9], t: 0, k: 0 }; if (v[4]) p.trail = fx.trail(v[4]); shots.set(v[0], p); A.shots.push(p); war.view?.addShot(p); break; } case EV.shotEnd: { const p = shots.get(v[0]); if (!p) break; shots.delete(v[0]); p.trail?.stop(); war.view?.dropShot(p); const i = A.shots.indexOf(p); if (i >= 0) A.shots.splice(i, 1); break; }
      case EV.mine: { const m = { ...v[1] }; mines.set(v[0], m); A.mines.push(m); war.view?.addMine(m); break; } case EV.mineEnd: { const m = mines.get(v[0]); if (!m) break; mines.delete(v[0]); war.view?.dropMine(m); A.mines.splice(A.mines.indexOf(m), 1); break; }
      case EV.bridge: v[0]?.repair?.(v[1]); break; case EV.arrow: { const q = { x: v[1].x, y: v[1].y, z: v[1].z, vx: v[2].x, vy: v[2].y, vz: v[2].z, kind: v[3], fire: v[4], big: v[5], stone: v[6], id: v[7], t: 0 }; arrows.set(v[0], q); war.arrows.push(q); break; }
      case EV.arrowEnd: { const q = arrows.get(v[0]); if (!q) break; arrows.delete(v[0]); war.arrows.splice(war.arrows.indexOf(q), 1); const L = Math.hypot(q.vx, q.vy, q.vz) || 1; if (!q.stone && !quick && world.height(v[1], v[3]) > v[2] - .4) war.stuck?.({ ...q, x: v[1], y: v[2], z: v[3], nx: q.vx / L, ny: q.vy / L, nz: q.vz / L }); break; } case EV.stone: war.restStone?.(v[0]); break; case EV.wash: world.wash(v[0], v[1].x, v[1].y, v[1].z, v[2], v[3]); break;
    } } catch (e) { if (!play.told) { play.told = 1; console.warn('replay', k, a, e); } }
  }
  let quick = false;
  function step(dt) {
    if (!phase) { if (!queue.length) { if (!dry) dry = 1; return false; } dry = 0; cur = queue.shift(); } for (const u of war.units) u.snapshot(); for (const u of war.dead) if (u.alive === false) u.snapshot();
    tween(); if (!phase) { begin(cur); war.time = cur.t - dt; phase = 1; } else { play(cur.ev[1]); war.time = cur.t; phase = 0; } fly(dt);
    const U = war.units; for (let i = U.length - 1; i >= 0; i--) if (!U[i].alive) { const u = U[i]; U.splice(i, 1); u.deadT = war.time; for (const L of [war.big, war.defenders]) { const j = L.indexOf(u); if (j >= 0) L.splice(j, 1); } war.dead.push(u); war.unshield(u); } war.grid.build(U); return true;
  }
  return { read, step, units, get waiting() { return queue.length; }, bytes: 0,
    /** how fast to play so that there is always a little in hand: more when the line is uneven */
    rate() { const n = queue.length + (phase ? .5 : 0); if (n > 45) { quick = true; let k = 0; while (queue.length > 4 && k++ < 400) step(1 / 30); quick = false; } if (dry === 1) { dry = 2; pad = Math.min(6, pad + .7); } else pad = Math.max(1.6, pad - .0006); return Math.max(.8, Math.min(1.5, 1 + (n - pad) * .07)); },
    /** what was already broken when this player came */
    world(w) { const M = world.map, F = world.vis.props?.frac, r = { crater: 0 }; for (const [n, a] of w.log || []) { M[n](...a); if (n === 'crater') { M.craters.push({ x: a[0], z: a[1], r: a[2], id: 1e6 + r.crater++ }); } } for (const [i, h] of w.holes || []) { const b = world.buildings[i]; if (b?.alive) try { F?.prepare?.(b); F?.hit(b, h); } catch { } } const au = world.audio; world.audio = null; this.broken(w.broken); world.audio = au; if (w.log?.length) world.nav.build?.(); },
    broken(B) { B.forEach((L, k) => { for (const i of L) { const o = LS[k][i]; if (!o?.alive) continue; try { if (k === 0) world.fell(o, Math.random() - .5, Math.random() - .5, false); else if (k === 2) world.structureLost(o); else world.breakOne?.(k, o); } catch { } } }); },
    clear() { queue.length = T.length = 0; units.clear(); Z.clear(); shots.clear(); mines.clear(); arrows.clear(); late.clear(); hands.clear(); phase = 0; ready = false; for (const k in root) delete root[k]; }, stop() { this.clear(); world.onHazard = haz; } };
}
export { Q, isUnit };
