// acid.js: what acid does after the hit: it goes on eating for some seconds and leaves the armour thinner.
import { clamp } from './rigmath.js';
/** what sticks to somebody after a hit. u.acid: how much is still burning, u.corr: how thin the armour has become (0..1) */
export function soak(war, u, h) {
  const w = h.w, man = u.def.kind === 'man'; if (u.def.id === 'hq') return; let D = w.acid * (h.splash ? clamp((h.dmg || 0) / ((w.blast?.[1] || 40) * 1.2), 0, 1) * .75 : 1); if (h.by && h.by.team === u.team) D *= .3; if (D < .4) return;
  if (!u.acid && !u.corr) war.acids.push(u); u.acid = Math.min(u.acid + D * (man ? 2 : 1), man ? 65 : 40 + u.maxHp * .16); if (h.by) u.acidBy = h.by; if (!man) u.corr = Math.min(1, u.corr + D * 1.9 / (u.maxHp + 200)); u.acidT = war.time;
}
const EAT = { cal: 14, id: 'acid' };
export function stepAcid(war, dt) {
  const L = war.acids; for (let i = L.length - 1; i >= 0; i--) {
    const u = L[i]; if (!u.alive || u.inside) { if (!u.alive) { u.acid = 0; L.splice(i, 1); } continue; }
    if (u.acid > 0) { const q = Math.min(u.acid, Math.max(5, u.acid * .36) * dt), d = u.def; u.acid -= q; if (u.acid < .05) u.acid = 0; u.hp -= q * (d.kind === 'man' ? (d.tough || 1) * (d.grp === 'wasteland' ? .35 : 1) : d.grp === 'wasteland' ? .4 : 1); if (u.acidN === undefined || war.time > u.acidN) { u.acidN = war.time + .5; war.emit('hit', { unit: u, by: u.acidBy, amount: u.acid > 0 ? 3 : 1 }); if (d.kind === 'man' && !u.down) u.supp = Math.min(1.2, (u.supp || 0) + .16); } if (u.hp <= 0) { L.splice(i, 1); u.acid = 0; war.arsenal.kill(u, { by: u.acidBy, w: EAT, dir: { x: 0, y: 0, z: 0 }, at: { ...u.pos } }); } }
    else if (u.corr > 0) { u.corr = Math.max(0, u.corr - dt * .014); } else L.splice(i, 1);
  }
}

