// acid.js: what acid does after the hit: it goes on eating for some seconds and leaves the armour thinner.
import { clamp } from './rigmath.js';
const V = (x, y, z) => ({ x, y, z });
/** what sticks to somebody after a hit. u.acid: how much is still burning, u.corr: how thin the armour has become (0..1) */
export function soak(war, u, h) {
  const w = h.w, man = u.def.kind === 'man'; if (u.def.id === 'hq') return; let D = w.acid * (h.splash ? clamp((h.dmg || 0) / ((w.blast?.[1] || 40) * 1.2), 0, 1) * .75 : 1); if (h.by && h.by.team === u.team) D *= .3; if (D < .4) return;
  if (!u.acid && !u.corr && !u.rot) war.acids.push(u); if (w.rot && !(h.by && h.by.team === u.team)) u.rot = Math.min(u.maxHp * 1.2, (u.rot || 0) + w.rot * (h.splash ? .5 : 1)); /* a wound that does not close: it takes this much health, however long it lasts */ u.acid = Math.min(u.acid + D * (man ? 2 : 1), man ? 65 : 40 + u.maxHp * .16); if (h.by) u.acidBy = h.by; if (!man) u.corr = Math.min(1, u.corr + D * 1.9 / (u.maxHp + 200)); u.acidT = war.time;
}
const EAT = { cal: 14, id: 'acid' };
export function stepAcid(war, dt) {
  const L = war.acids; for (let i = L.length - 1; i >= 0; i--) {
    const u = L[i]; if (!u.alive || u.inside) { if (!u.alive) { u.acid = 0; L.splice(i, 1); } continue; }
    if (u.rot > 0) { const q = Math.min(u.rot, (u.def.kind === 'man' ? 9 : 7 + u.maxHp * .016) * dt); u.rot -= q; if (u.rot < .05) u.rot = 0; u.hp -= q * (u.def.kind === 'man' ? u.def.tough || 1 : 1); u.lastHit = war.time; if (war.time > (u.rotN || 0)) { u.rotN = war.time + .5; war.emit('hit', { unit: u, by: u.acidBy, amount: 2 }); } if (u.hp <= 0) { L.splice(i, 1); u.rot = u.acid = 0; war.arsenal.kill(u, { by: u.acidBy, w: EAT, dir: { x: 0, y: 0, z: 0 }, at: { ...u.pos } }); continue; } if (!(u.acid > 0)) { if (u.corr > 0) u.corr = Math.max(0, u.corr - dt * .014); continue; } }
    if (u.acid > 0) { const q = Math.min(u.acid, Math.max(5, u.acid * .36) * dt), d = u.def; u.acid -= q; if (u.acid < .05) u.acid = 0; u.hp -= q * (d.kind === 'man' ? (d.tough || 1) * (d.grp === 'wasteland' ? .35 : 1) : d.grp === 'wasteland' ? .4 : 1); if (u.acidN === undefined || war.time > u.acidN) { u.acidN = war.time + .5; war.emit('hit', { unit: u, by: u.acidBy, amount: u.acid > 0 ? 3 : 1 }); if (d.kind === 'man' && !u.down) u.supp = Math.min(1.2, (u.supp || 0) + .16); } if (u.hp <= 0) { L.splice(i, 1); u.acid = 0; war.arsenal.kill(u, { by: u.acidBy, w: EAT, dir: { x: 0, y: 0, z: 0 }, at: { ...u.pos } }); } }
    else if (u.corr > 0) { u.corr = Math.max(0, u.corr - dt * .014); } else L.splice(i, 1);
  }
}


/** poison that lies over the ground after a rocket has burst. Soldiers die in it, machines only suffer a little; the suits of the Wasteland keep most of it out */
const GAS = { cal: 5, id: 'gas' };
export function gas(war, x, z, R, T, by) {
  const y = Math.max(war.world.ground(x, z), 0); for (const q of war.gases) if (Math.hypot(q.x - x, q.z - z) < q.R * .5) { q.t = Math.max(q.t, war.time + T); q.R = Math.min(R * 1.35, q.R + 1.2); return; }
  if (war.gases.length > 21) { war.gases[0].t = 0; } war.gases.push({ x, y, z, R, t: war.time + T, t0: war.time, n: 0, by, fx: war.fx.toxic?.(V(x, y, z), R, T) });
}
export function stepGas(war) {
  const now = war.time; for (let i = war.gases.length - 1; i >= 0; i--) { const q = war.gases[i]; if (now > q.t) { q.fx?.stop?.(); war.gases.splice(i, 1); continue; } if (now < q.n) continue; q.n = now + .5; const R = q.R * clamp((now - q.t0) / 1.8, .35, 1);
    war.grid.each(q.x, q.z, R + 2, u => { if (!u.alive || u.inside || u.def.kind === 'air' || u.def.kind === 'sea' || u.def.id === 'hq' || Math.abs(u.pos.y - q.y) > 6) return; const d = Math.hypot(u.pos.x - q.x, u.pos.z - q.z); if (d > R) return; const man = u.def.kind === 'man', k = 1.15 - .6 * d / R; war.arsenal.damage(u, { dmg: (man ? 13 : u.def.flesh ? 20 : 5) * k * (u.def.grp === 'wasteland' ? .12 : 1), pen: 40, by: q.by, w: GAS, dir: V(0, 1, 0), at: V(u.pos.x, u.pos.y + 1, u.pos.z), face: 'side', splash: true, dot: 1 }); if (man && u.def.grp !== 'wasteland') u.supp = Math.min(1.4, u.supp + .35); }); }
}
