// chaos.js: computer players for the sandbox. Each one has a colour and simply does whatever comes to its mind: a horde of knights,
// an air raid, one huge thing, a camp in the woods, shells on somebody. No money and no plan, but never more units than the computer can take.
import { EXTRA } from './maps.js';
import { UNITS, UNIT } from './units-data.js';
import { COST } from './modes.js';

export function createChaos(o) { // o: war, world, place(q), tell(team, text)
  const { war, world } = o, bots = new Map(), r = () => war.rnd(), any = L => L[Math.floor(r() * L.length)], N = world.nav, spec = id => war.spec[id];
  const all = UNITS.map(u => u.id).filter(id => COST[id] && spec(id)), by = f => all.filter(id => f(spec(id), COST[id], UNIT[id])), foot = by((d, c, u) => d.kind === 'man' && !d.med && u.cat !== 'aliens' || u.cat === 'aliens' && c < 260), veh = by((d, c) => d.kind === 'veh' && c < 1500), air = by((d, c) => d.kind === 'air' && c < 1500), huge = by((d, c) => c >= 1300 && d.kind !== 'sea'), sea = by(d => d.kind === 'sea'), guns = by(d => d.arty || d.id === 'mortar');
  const alive = t => war.units.filter(u => u.team === t && u.alive && !u.guest && u.def.id !== 'crew'), room = () => Math.max(16, Math.min(38, Math.floor(118 / Math.max(1, bots.size)))), name = (id, n) => n > 1 ? `${n} × ${UNIT[id].name}` : UNIT[id].name;
  /** somewhere worth going to: a flag, an enemy, an own unit or just any place */
  function spot(t, how = r()) { const E = war.units.filter(u => u.alive && u.team !== t && u.def.kind !== 'air'), M = alive(t).filter(u => u.def.kind !== 'air'); if (how < .3 && E.length) { const e = any(E), a = r() * 6.28, d = 90 + r() * 80; return { x: e.pos.x + Math.sin(a) * d, z: e.pos.z + Math.cos(a) * d }; } if (how < .5 && M.length) { const e = any(M); return { x: e.pos.x, z: e.pos.z }; } if (how < .85 && world.outposts.length) { const f = any(world.outposts), a = r() * 6.28, d = r() * 60; return { x: f.x + Math.sin(a) * d, z: f.z + Math.cos(a) * d }; } return { x: (r() - .5) * (1100 + EXTRA * 2), z: (r() - .5) * (1100 + EXTRA * 2) }; }
  /** puts n of a kind down around a place, as many as fit */
  function drop(t, id, n, p) {
    const d = spec(id), k = d.kind === 'sea' ? d.domain === 'boat' ? 'boat' : 'ship' : d.domain === 'foot' ? 'foot' : d.domain, land = d.kind === 'man' || d.kind === 'veh'; let done = 0; n = Math.min(n, room() - alive(t).length, 134 - war.units.length); const home = land ? N.nearest(k, p.x, p.z, 120) : d.kind === 'sea' ? N.nearest(k, p.x, p.z, 700) : p; if (!home || n < 1) return 0;
    for (let i = 0; i < n * 7 && done < n; i++) { const a = r() * 6.28, R = 3 + Math.sqrt(r()) * (d.radius || 1) * 3.2 * Math.sqrt(n + i * .4), x = home.x + Math.sin(a) * R, z = home.z + Math.cos(a) * R, c = war.canPlace(id, x, z); if (!c.ok) continue; done++; o.place({ id, team: t, x: c.x, z: c.z, yaw: Math.atan2(-c.x, -c.z) + (r() - .5) }); } return done;
  }
  const strikeAt = t => { const E = war.units.filter(u => u.alive && u.team !== t && u.def.kind !== 'air' && u.def.id !== 'hq'); return E.length && r() < .85 ? (e => ({ x: e.pos.x + (r() - .5) * 26, z: e.pos.z + (r() - .5) * 26 }))(any(E)) : spot(t, .7); };
  const send = (t, L, p) => { for (const s of L) if (!s.force || s.force.bot) { s.force = { type: 'order', x: p.x, z: p.z, bot: 1 }; s.doneT = 0; war.minds[t].wake(s); } };
  const free = t => { for (const s of war.minds[t]?.squads || []) if (s.force?.bot) { s.force = null; s.goal = null; s.orderT = 0; } };
  const MOODS = [
    [5, 'mixed', b => { const p = spot(b.t); let n = 0; for (let i = 0; i < 2 + r() * 4; i++) n += drop(b.t, any(r() < .6 ? foot : veh), 1 + Math.floor(r() * 3), p); return n && 'sends a mixed bunch'; }],
    [3, 'horde', b => { const id = any(foot), n = drop(b.t, id, 7 + Math.floor(r() * 8), spot(b.t)); return n && `sends ${name(id, n)}`; }],
    [2.4, 'armor', b => { const id = any(veh), n = drop(b.t, id, 2 + Math.floor(r() * 3), spot(b.t)); return n && `sends ${name(id, n)}`; }],
    [1.7, 'air', b => { const id = any(air), n = drop(b.t, id, 1 + Math.floor(r() * 3), spot(b.t)); return n && `starts ${name(id, n)}`; }],
    [.9, 'huge', b => { const id = any(huge), n = drop(b.t, id, 1, spot(b.t)); return n && `brings out ${name(id, 1)}`; }],
    [.8, 'sea', b => { const id = any(sea), n = drop(b.t, id, 1 + (r() < .4), spot(b.t)); return n && `launches ${name(id, n)}`; }],
    [.9, 'camp', b => { const p = spot(b.t, .95), id = any(guns); let n = drop(b.t, id, 1 + (r() < .5), p); n += drop(b.t, any(foot), 4, p); return n && 'sets up a camp'; }],
    [2.2, 'strike', b => { const p = strikeAt(b.t), id = any(['barrage', 'strike', 'strike', 'smoke', 'mines']); return war.modes.drop(id, p.x, p.z, b.t, r() * 6.28) && { barrage: 'fires a barrage', strike: 'calls an air strike', smoke: 'throws smoke', mines: 'lays mines' }[id]; }],
    [1.6, 'march', b => { const S = war.minds[b.t]?.squads || []; if (S.length < 2) return 0; send(b.t, S, spot(b.t, r() < .5 ? .1 : .8)); return 'marches with everybody'; }],
    [1.4, 'wander', b => { const S = war.minds[b.t]?.squads || []; if (!S.length) return 0; for (const s of S) if (r() < .6) send(b.t, [s], spot(b.t)); return ' '; }],
    [1.5, 'free', b => { free(b.t); return ' '; }],
  ];
  function step() {
    if (war.game) return; const now = war.time; for (const b of bots.values()) { if (now < b.next) continue; const n = alive(b.t).length, full = n > room() - 3; b.next = now + (full ? 9 + r() * 16 : n < 6 ? 3 + r() * 5 : 6 + r() * 13);
      for (let i = 0; i < 5; i++) { const L = MOODS.filter(m => m[1] !== b.last && (!full || /strike|march|wander|free/.test(m[1])) && (n > 5 || !/march|wander|free/.test(m[1]))); let s = r() * L.reduce((a, m) => a + m[0], 0), m = L[0]; for (const q of L) { s -= q[0]; if (s <= 0) { m = q; break; } } const t = m[2](b); if (!t) continue; b.last = m[1]; if (t !== ' ') o.tell(b.t, t); break; } }
  }
  return { step, has: t => bots.has(t), get list() { return [...bots.keys()]; }, clear() { bots.clear(); },
    set(t, on) { if (on && !bots.has(t)) bots.set(t, { t, next: war.time + .6 + r() * 2.5, last: '' }); else if (!on && bots.delete(t)) free(t); } };
}
