// modes.js: Conquest and Last Stand on top of the free battle. Money, prices, upgrades, support strikes, the enemy's buyer, waves
// and the end of the game. Knows nothing about the screen (tools/match.mjs plays whole matches without one).
import { TEAMS, UNIT } from './units-data.js';
import { WPN } from './defs.js';
import { Machine } from './machines.js';
import { newPilot } from './pilot.js';
import { clamp } from './rigmath.js';
import { MAP } from './maps.js';
import * as MON from './data-monsters.js';
import * as ALN from './data-aliens.js';
import * as MED from './data-medieval.js';

// ------------------------------------------------------------------ prices, set by letting equal money fight equal money (tools/fair.mjs)
export const COST = { rifleman: 100, gunner: 150, sniper: 190, antitank: 225, antiair: 150, medic: 110, engineer: 120, mortar: 340, abrams: 1050, merkava: 1480, t90: 980, btr: 660, cv90: 840, matv: 330, gepard: 620, sam: 430, howitzer: 930, himars: 840, apache: 1000, hind: 900, blackhawk: 780, chinook: 960, f22: 800, su35: 950, a10: 1300, reaper: 900, fpv: 150, lancer: 240, aegis: 230, phantom: 230, hound: 290, glider: 920, strider: 1220, sentinel: 980, juggernaut: 900, manta: 740, halo: 2600, destroyer: 2300, submarine: 1400, gunboat: 1250, rhib: 540 };
Object.assign(COST, MON.COST, ALN.COST, MED.COST);
const KINDS = { monsters: { sets: MON.SETS, boss: MON.BOSS }, aliens: { sets: ALN.SETS, boss: ALN.BOSS }, medieval: { sets: MED.SETS, boss: MED.BOSS } };
export const ARMIES = [['auto', 'Same as you'], ['now', 'Present day'], ['future', 'Future'], ['monsters', 'Monsters'], ['aliens', 'Aliens'], ['medieval', 'Medieval'], ['all', 'Everything']];
const CARGO = {}; // what a transport is worth without the soldiers inside: they are paid for when they fall themselves
export const START = 2500, BASE = 14, FLAG = 8, CAP = 120;
/** upgrades: price of the first level, how much dearer every next one is, what it does (n = level it will have) */
export const UPS = [
  { id: 'supply', group: 'Money', name: 'Supply line', max: 6, cost: 350, k: 1.38, text: n => `Brings $${4 * n} more every second.` },
  { id: 'bounty', group: 'Money', name: 'Bounties', max: 4, cost: 300, k: 1.5, text: n => `Kills pay ${20 * n}% more.` },
  { id: 'cheap', group: 'Money', name: 'Bulk orders', max: 4, cost: 500, k: 1.6, text: n => `All units cost ${6 * n}% less.` },
  { id: 'armor', group: 'Units', name: 'Body armour', max: 5, cost: 300, k: 1.55, text: n => `Soldiers take ${Math.round((1 - .9 ** n) * 100)}% less damage.` },
  { id: 'plate', group: 'Units', name: 'Plating', max: 5, cost: 420, k: 1.55, text: n => `Vehicles, aircraft and boats take ${Math.round((1 - .91 ** n) * 100)}% less damage.` },
  { id: 'ammo', group: 'Units', name: 'Better ammo', max: 5, cost: 400, k: 1.55, text: n => `Everything you own does ${9 * n}% more damage.` },
  { id: 'medic', group: 'Units', name: 'Medicine', max: 3, cost: 350, k: 1.6, text: n => `Units out of the fight recover ${n}% health every second.` },
  { id: 'dig', group: 'Flags', name: 'Dug-in flags', max: 3, cost: 350, k: 1.6, only: 'conquest', text: n => `The enemy needs ${25 * n}% longer to take a flag from you.` },
  { id: 'walls', group: 'Base', name: 'Thicker walls', max: 5, cost: 400, k: 1.5, only: 'last', text: n => `The headquarters gets ${25 * n}% more health, and the new part is filled at once.` },
  { id: 'repair', group: 'Base', name: 'Repair crew', max: 4, cost: 350, k: 1.55, only: 'last', text: n => `Repairs ${8 * n} health of the headquarters every second.` },
  { id: 'airdef', group: 'Base', name: 'Air defence', max: 2, cost: 700, k: 1.3, only: 'last', text: n => n < 2 ? 'A free Gepard guards the base. If it is lost, a new one comes after the wave.' : 'Adds a free SAM launcher, replaced after every wave.' },
  { id: 'reserve', group: 'Base', name: 'Reserves', max: 3, cost: 450, k: 1.5, only: 'last', text: n => `${2 * n} riflemen${n > 1 ? ' and a machine gunner' : ''} join you for free before every wave.` },
];
/** paid help from outside: choose it, then click where it should come down */
export const CALLS = [
  { id: 'barrage', name: 'Artillery barrage', cost: 650, wait: 25, r: 26, text: 'Fourteen heavy shells land here a few seconds later. They hit your own men too.' },
  { id: 'strike', name: 'Air strike', cost: 950, wait: 35, r: 34, text: 'A jet flies over and drops a line of six bombs.' },
  { id: 'smoke', name: 'Smoke wall', cost: 100, wait: 6, r: 22, text: 'Thick smoke for a while. Nobody can see or aim through it.' },
  { id: 'recon', name: 'Recon sweep', cost: 180, wait: 20, r: 170, text: 'Your whole team sees every enemy in a wide circle for 25 seconds.' },
  { id: 'mines', name: 'Minefield', cost: 220, wait: 10, r: 20, text: 'Twelve anti-tank mines, spread over the ground here.' },
];
const CALL = Object.fromEntries(CALLS.map(c => [c.id, c])), UP = Object.fromEntries(UPS.map(u => [u.id, u]));
export const LEVELS = [{ id: 'easy', name: 'Easy', pay: .65, slow: 1.7, wave: .72 }, { id: 'normal', name: 'Normal', pay: 1, slow: 1, wave: 1 }, { id: 'hard', name: 'Hard', pay: 1.4, slow: .7, wave: 1.32 }];
const HOMES = MAP.homes, HQ = MAP.hq;

/** the headquarters of Last Stand: a real house on the map with its own health. Units see it and shoot at it like at any other unit */
export class Bastion extends Machine {
  constructor(...a) { super(...a); this.solo = true; this.status = 'Holding out'; }
  tick() { this.tickWeapons(1 / 30); this.burning = 0; this.supp = 0; this.speed = 0; this.moving = false; } hurt() { } drive() { }
  aimPoint(o = {}) { const r = this.war.rnd; o.x = this.pos.x + (r() - .5) * 9; o.y = this.pos.y + 1.6 + r() * 3.4; o.z = this.pos.z + (r() - .5) * 5; return o; }
  die() { this.gone = true; this.war.game?.lostBase(this); }
}

export function createModes(war) {
  const W = war.world, css = t => TEAMS.find(q => q.id === t)?.color, rnd = () => war.rnd(); for (const id in COST) { const c = war.spec[id].cargo; CARGO[id] = COST[id] - (c ? c.reduce((a, i) => a + COST[i], 0) : 0); }
  let G = null; const gone = [];
  const nameOf = id => TEAMS.find(q => q.id === id)?.name;

  // ================================================================== the game object
  function start(kind, o = {}) {
    stop(); const lv = LEVELS.find(l => l.id === o.level) || LEVELS[1], me = o.team || 'blue', foes = kind === 'conquest' ? clamp(o.foes || 1, 1, 3) : 1, teams = [me, ...TEAMS.map(t => t.id).filter(t => t !== me)].slice(0, foes + 1);
    if (kind !== 'conquest' && teams[1] !== 'red' && me !== 'red') teams[1] = 'red'; if (kind === 'conquest' && foes === 1 && me !== 'red') teams[1] = 'red';
    G = war.game = { kind, level: lv.id, lv, army: o.army || o.saved?.army || 'auto', team: me, teams, foes, t: 0, money: {}, made: {}, kills: {}, ups: {}, out: {}, wait: {}, over: null, buyers: [], homes: {}, noFlags: kind === 'last', price, canDeploy, zones, buy, up, upCost, call, callLeft, income, lostBase, save, count, startWave, focus: null, best: 0, taken: 0 };
    for (const t of teams) { G.money[t] = START; G.made[t] = 0; G.kills[t] = 0; G.ups[t] = {}; G.out[t] = 0; war.mods[t] = {}; if (!war.minds[t]) war.newMind(t); war.score(t); }
    if (kind === 'conquest') { teams.forEach((t, i) => { const h = W.outposts.find(p => p.id === HOMES[foes][i]), L = Math.hypot(h.x, h.z) || 1, land = W.nav.nearest('track', h.x + h.x / L * 120, h.z + h.z / L * 120, 90, W.nav.region('track', h.x, h.z) || 0) || h; G.homes[t] = { flag: h, x: land.x, z: land.z }; if (!o.saved) h.setOwner(t, css(t)); }); }
    else { const b = W.buildings.reduce((a, q) => !a || Math.hypot(q.x - HQ.x, q.z - HQ.z) < Math.hypot(a.x - HQ.x, a.z - HQ.z) ? q : a, null); b.keep = true; G.house = b; const u = G.hq = war.spawn('hq', me, b.x, b.z, b.yaw); u.pos.x = u.prev.x = b.x; u.pos.z = u.prev.z = b.z; u.pos.y = u.prev.y = b.y; u.maxHp = u.hp = HQ.hp; const at = W.nav.nearest('track', b.x - 8, b.z + 26, 40) || b; G.gate = at; G.post = { id: 'hq', name: 'the headquarters', x: b.x, z: b.z, r: 27, y: b.y, owner: me, progress: 1 }; G.wave = { n: 0, on: false, next: 30, left: 0, queue: [], dirs: [], rest: 30 }; G.ways = ways(at); }
    for (const t of teams) if (t !== me && kind === 'conquest' || o.auto && t === me) G.buyers.push(new Buyer(t, o.auto && t === me ? { slow: 1 } : lv));
    if (o.saved) restore(o.saved); return G;
  }
  function stop() { if (G?.house) G.house.keep = false; if (G?.guests) for (const u of G.guests) u.guest = false; G = war.game = null; for (const k in war.mods) delete war.mods[k]; }
  const lvl = (t, id) => G.ups[t]?.[id] || 0, price = (id, t = G.team) => Math.round(COST[id] * (1 - .06 * lvl(t, 'cheap')) / 5) * 5;
  const flags = t => W.outposts.filter(o => o.owner === t).length;
  /** money per second: always something, more for every flag */
  const income = t => { if (G.out[t] < 0) return 0; const f = G.kind === 'conquest' ? BASE + FLAG * flags(t) : BASE + 2; const s = f + 4 * lvl(t, 'supply'); return t === G.team || G.kind !== 'conquest' ? s : s * G.lv.pay; };
  const count = t => { let n = 0; for (const u of war.units) if (u.team === t && u.alive && !u.guest && u.def.id !== 'hq' && u.def.id !== 'crew') n += 1 + (u.cargo?.length || 0); return n; };
  /** how many soldiers and vehicles one side may have at once. With several enemies each of them gets fewer, or the battle would be too much for the computer */
  const cap = (t = G.team) => t === G.team || G.kind === "last" ? CAP : G.foes < 2 ? 100 : G.foes === 2 ? 64 : 48;
  const earn = (t, n, why, pos) => { if (!(t in G.money) || !n) return; G.money[t] += n; G.made[t] += n; war.emit('earn', { team: t, amount: n, why, pos }); };

  // ------------------------------------------------------------------ where new units may arrive
  function zones(id, t = G.team) { const d = war.spec[id], air = d.kind === 'air', sea = d.kind === 'sea'; if (G.kind === 'last') return [{ x: G.gate.x, z: G.gate.z, r: sea ? 420 : air ? 190 : 135 }]; const L = W.outposts.filter(o => o.owner === t).map(o => ({ x: o.x, z: o.z, r: sea ? 330 : air ? 170 : 95, o })); if (!L.length) { const h = G.homes[t]; L.push({ x: h.x, z: h.z, r: sea ? 420 : 75, home: 1 }); } return L; }
  function canDeploy(id, x, z, t = G.team) {
    const c = war.canPlace(id, x, z); if (!c.ok) return c; const no = reason => ({ ...c, ok: false, reason }), d = war.spec[id]; if (count(t) + 1 + (d.cargo?.length || 0) > cap(t)) return no(`Your army is full (${cap(t)})`);
    const zs = zones(id, t), q = zs.find(q => Math.hypot(q.x - c.x, q.z - c.z) < q.r); if (!q) return no(G.kind === 'last' ? 'Too far from the headquarters' : zs[0].home ? 'You have no flag. New units land in the marked circle' : 'Place units near a flag you hold');
    if (d.kind === 'man' || d.kind === 'veh') { let bad = 0; war.grid.each(c.x, c.z, 38, u => { if (u.team !== t && u.alive && !u.down && u.def.kind !== 'air') bad = 1; }); if (bad) return no('Enemies are too close'); } return c;
  }
  /** pay for a unit; the caller places it. false = not enough money */
  function buy(id, t = G.team, n = 1) { const c = price(id, t) * n; if (G.money[t] < c || G.over) return false; G.money[t] -= c; return true; }
  const upCost = (id, t = G.team) => Math.round(UP[id].cost * UP[id].k ** lvl(t, id) / 10) * 10;
  function up(id, t = G.team) { const u = UP[id], c = upCost(id, t); if (lvl(t, id) >= u.max || G.money[t] < c || G.over) return false; G.money[t] -= c; const n = G.ups[t][id] = lvl(t, id) + 1; apply(t); if (id === 'walls') { const h = G.hq, m = HQ.hp * (1 + .25 * n); h.hp += m - h.maxHp; h.maxHp = m; } if (id === 'airdef' || id === 'reserve') guard(id); return n; }
  function apply(t) { const m = war.mods[t]; m.armor = .9 ** lvl(t, 'armor'); m.plate = .91 ** lvl(t, 'plate'); m.dmg = 1 + .09 * lvl(t, 'ammo'); m.heal = .01 * lvl(t, 'medic'); m.dig = 1 + .25 * lvl(t, 'dig'); }

  // ------------------------------------------------------------------ help from outside
  const callLeft = (id, t = G.team) => Math.max(0, (G.wait[t + id] || 0) - war.time);
  function call(id, x, z, t = G.team, yaw = 0) {
    const c = CALL[id]; if (G.over || G.money[t] < c.cost || callLeft(id, t) > 0 || !W.inside(x, z)) return false; G.money[t] -= c.cost; G.wait[t + id] = war.time + c.wait; const A = war.arsenal, g = Math.max(0, W.ground(x, z)), by = { id: ++war.ids, team: t, kills: 0, alive: false, pos: { x, y: 300, z }, vel: { x: 0, y: 0, z: 0 }, def: { id: 'guns', name: c.name, kind: 'arty', cat: 'support', value: 0 } };
    if (id === 'barrage') { war.audio.play('radio', null, { vol: .8 }); for (let i = 0; i < 14; i++) A.after(2.2 + i * .42 + rnd() * .3, () => { const a = rnd() * 6.28, q = Math.sqrt(rnd()) * c.r, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q, T = 2.6, H = 260, Y = Math.max(0, W.ground(X, Z)); A.add({ type: 'arc', d: WPN.howitzer155, u: by, team: t, p: { x: X - 130, y: Y + H, z: Z - 70 }, v: { x: 130 / T, y: -(H - 4.9 * T * T) / T, z: 70 / T }, k: 1, T, life: T + 3, at: { x: X, y: Y, z: Z }, trail: war.fx.trail('lob'), scale: 1 }); }); }
    else if (id === 'strike') { const s = Math.sin(yaw), k = Math.cos(yaw), u = war.spawn('su35', t, clamp(x - s * 620, -1000, 1000), clamp(z - k * 620, -1000, 1000), yaw); if (u) { u.guest = true; u.pos.y = u.prev.y = g + 125; u.v = 135; const y = Math.atan2(x - u.pos.x, z - u.pos.z); u.yaw = u.prev.yaw = y; u.pilot = newPilot({ script: 1, thr: 1.15, yaw: y, dir: { x: Math.sin(y), y: 0, z: Math.cos(y) } }); const sy = Math.sin(y), cy = Math.cos(y); let n = 0; u.strike = { step: () => { const h = Math.max(20, u.pos.y - g), T = Math.sqrt(2 * h / 12.25), ahead = (x - u.pos.x) * sy + (z - u.pos.z) * cy - u.v * T; if (n < 6 && ahead < 44 - n * 16) { const m = u.muzzle('bomb'), q = n * 13 - 32; A.shoot(u, u.w[0], m, m, 0, null); A.shots[A.shots.length - 1].at = { x: x + sy * q + (rnd() - .5) * 6, z: z + cy * q + (rnd() - .5) * 6 }; n++; } if (n >= 6 && (x - u.pos.x) * sy + (z - u.pos.z) * cy < -640 || Math.max(Math.abs(u.pos.x), Math.abs(u.pos.z)) > 1300) war.remove(u); } }; gone.push(u); } }
    else if (id === 'smoke') { for (let i = 0; i < 7; i++) { const q = (i - 3) * 6.5, X = x + Math.cos(yaw) * q, Z = z - Math.sin(yaw) * q; A.after(.4 + Math.abs(q) * .03, () => war.fx.smokescreen?.({ x: X, y: W.ground(X, Z), z: Z }, 8, 22)); } war.audio.play('mortar_fire', { x, y: g, z }, { vol: .7, pitch: 1.3 }); }
    else if (id === 'recon') { G.recon ||= []; G.recon.push({ t, x, z, r: c.r, end: war.time + 25 }); war.audio.play('radio', null, { vol: .8 }); }
    else if (id === 'mines') { let n = 0; for (let i = 0; i < 40 && n < 12; i++) { const a = rnd() * 6.28, q = Math.sqrt(rnd()) * c.r, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; if (W.depth(X, Z) > .1 || !W.nav.ok('track', X, Z)) continue; n++; A.mine({ ...by, war }, X, Z); } }
    return true;
  }

  // ------------------------------------------------------------------ Last Stand
  /** the roads by which attackers come: real walking distance from the gate, all around */
  function ways(at) { const L = [], N = W.nav, reg = N.region('track', at.x, at.z); for (let i = 0; i < 40; i++) for (const R of [190, 250, 320]) { const a = i / 40 * 6.2832, n = N.nearest('track', at.x + Math.sin(a) * R, at.z + Math.cos(a) * R, 18, reg); if (!n || !W.inside(n.x, n.z)) continue; const p = N.path('track', n.x, n.z, at.x, at.z); if (!p) continue; let d = 0, q = n; for (const s of p) { d += Math.hypot(s.x - q.x, s.z - q.z); q = s; } if (d > 185 && d < 420 && !L.some(o => Math.hypot(o.x - n.x, o.z - n.z) < 60)) L.push({ x: n.x, z: n.z, d }); } return L.length ? L : [{ x: at.x - 260, z: at.z, d: 260 }]; }
  const WAVES = [ // from which wave, how likely, what
    [1, 5, ['rifleman', 'rifleman', 'rifleman']], [1, 2, ['rifleman', 'gunner']], [2, 2, ['rifleman', 'antitank']], [2, 1, ['sniper']], [2, 1.6, ['matv']], [3, 1.5, ['antitank', 'antitank']], [3, 1.8, ['btr']], [4, 1.8, ['cv90']], [4, 1, ['mortar']], [5, 2.2, ['t90']], [5, .8, ['fpv', 'fpv']], [6, 1.4, ['blackhawk']], [6, 1.8, ['abrams']], [7, 1.4, ['hind']], [7, .8, ['howitzer']], [8, 1.5, ['merkava']], [8, 1.2, ['apache']], [9, .8, ['himars']], [10, .9, ['a10']], [11, .7, ['su35']], [6, .8, ['antiair', 'antiair']],
    [3, 1.5, ['rhib']], [4, 1.4, ['gunboat']], [7, 1.2, ['rhib', 'gunboat']], [8, .8, ['submarine']], [9, .9, ['destroyer']],
  ];
  const SETS = [['rifleman', 'rifleman', 'rifleman', 'gunner'], ['rifleman', 'rifleman', 'medic', 'rifleman'], ['antitank', 'antitank', 'rifleman'], ['antiair', 'antiair'], ['sniper'], ['engineer', 'rifleman', 'rifleman'], ['mortar'], ['matv'], ['btr'], ['cv90'], ['t90'], ['abrams'], ['merkava'], ['gepard'], ['sam'], ['howitzer'], ['himars'], ['apache'], ['hind'], ['blackhawk'], ['a10'], ['su35'], ['f22'], ['reaper'], ['fpv', 'fpv'], ['gunboat'], ['rhib'], ['destroyer'], ['submarine'],
    ['lancer', 'lancer'], ['aegis', 'rifleman', 'rifleman'], ['phantom'], ['hound'], ['strider'], ['sentinel'], ['glider'], ['juggernaut'], ['manta'], ['halo']];
  /** armies of one kind. The enemy brings one when that was chosen in the menu, or answers with it when somebody else uses it */
  const KIN = { future: { sets: SETS.filter(S => war.spec[S[0]].future).map(S => [S, 1.2]), boss: { 5: ['juggernaut', 'glider'], 10: ['strider', 'sentinel'], 15: ['halo', 'strider'], 20: ['halo', 'strider', 'juggernaut', 'juggernaut'] } }, ...KINDS };
  const armies = t => { const a = t === G.team ? null : G.army; if (a && a !== 'auto' && a !== 'all') return { base: a === 'now', kin: KIN[a] ? [a] : [] }; if (a === 'all') return { base: true, kin: Object.keys(KIN) }; G.kin ||= new Set(); if (war.time > (G.kinT || 0)) { G.kinT = war.time + 3; for (const u of war.units) if (u.def.grp && u.team !== t && KIN[u.def.grp]) G.kin.add(u.def.grp); } return { base: true, kin: [...G.kin] }; };
  const waveOf = id => clamp(Math.round(COST[id] / 210), 1, 12);
  const BOSS = { 5: ['t90', 't90'], 10: ['merkava', 'hind'], 15: ['merkava', 'merkava', 'apache'], 20: ['abrams', 'abrams', 'merkava', 'a10', 'apache'] };
  function startWave(early) {
    const w = G.wave; if (w.on || G.over) return; if (early && w.next > 3) earn(G.team, Math.round(w.next * 5), 'early'); const n = ++w.n; w.on = true; w.t = war.time; const foe = G.teams[1], v = Math.max(0, n - 4); Object.assign(war.mods[foe], { armor: .945 ** v, plate: .945 ** v, dmg: 1 + .07 * v }); /* later waves bring veterans */ let B = (420 + 360 * n + 125 * n * n) * G.lv.wave; const list = []; const wk = armies(foe), bk = wk.base ? BOSS : KIN[wk.kin[0]]?.boss || BOSS, boss = bk[n] || (n > 20 && n % 5 === 0 ? bk[20] : null); if (boss) for (const id of boss) { list.push(id); B -= COST[id] * .6; }
    const who = armies(foe), P = who.base ? WAVES.filter(q => q[0] <= n && !q[3]) : []; for (const k of who.kin) for (const [S, w8] of KIN[k].sets) { const f = Math.max(1, waveOf(S[0]) - 1); if (f <= n) P.push([f, w8 * (who.base ? .8 : 1.6), S]); } if (!P.length) P.push(WAVES[0]); let air = 0; for (let i = 0; i < 90 && B > 60 && list.length < 76; i++) { let s = 0; for (const q of P) s += q[1] * (q[0] === n ? 2 : 1); let r = rnd() * s, p = P[0]; for (const q of P) { r -= q[1] * (q[0] === n ? 2 : 1); if (r <= 0) { p = q; break; } } const c = p[2].reduce((a, id) => a + COST[id], 0); if (c > B * 1.15 && c > 330 || c < B * .035 && rnd() < .75) continue; const fl = war.spec[p[2][0]].kind === 'air'; if (fl && ++air > 1 + n / 4) continue; for (const id of p[2]) list.push(id); B -= c; }
    const k = Math.min(3, 1 + (n > 2) + (n > 6)), D = w.dirs = []; for (let i = 0; i < 30 && D.length < k; i++) { const q = G.ways[Math.floor(rnd() * G.ways.length)]; if (!D.some(o => Math.hypot(o.x - q.x, o.z - q.z) < 150)) D.push(q); } if (!D.length) D.push(G.ways[0]); list.sort((a, b) => (war.spec[b].spd > 10) - (war.spec[a].spd > 10)); w.queue = list.map((id, i) => ({ id, d: D[i % D.length], t: war.time + 1 + Math.floor(i / (4 + n * .5)) * 5 })); w.size = list.length; war.emit('wave', { n, dirs: D, boss: !!boss, size: list.length, foe });
  }
  /** where ships of the enemy appear: open water the ships of the base can reach, 330 to 480 m out */
  function seaway(k, i) { const N = W.nav, home = N.nearest(k, G.gate.x, G.gate.z, 260); if (!home) return null; const reg = N.region(k, home.x, home.z); for (let j = 0; j < 40; j++) { const a = (G.seaA ??= rnd() * 6.28) + (j % 2 ? 1 : -1) * j * .16 + i * .05, R = 330 + (j * 37) % 150, n = N.nearest(k, clamp(G.gate.x + Math.sin(a) * R, -780, 780), clamp(G.gate.z + Math.cos(a) * R, -780, 780), 40, reg); if (n && Math.hypot(n.x - G.gate.x, n.z - G.gate.z) > 300) return n; } return null; }
  function arrive(q) { const s = war.spec[q.id], foe = G.teams[1]; if (s.kind === 'sea') { const n = seaway(s.domain === 'boat' ? 'boat' : 'ship', Math.floor(rnd() * 8)), u = n && war.place(q.id, foe, n.x, n.z, Math.atan2(G.gate.x - n.x, G.gate.z - n.z)); if (u) { u.wave = 1; if (!G.seaT || war.time - G.seaT > 60) war.emit('note', { text: 'Enemy ships are coming', pos: { x: n.x, z: n.z } }); G.seaT = war.time; } return u; } const k = s.kind === 'air' ? null : s.domain === 'foot' ? 'foot' : s.domain; for (let i = 0; i < 14; i++) { const a = rnd() * 6.28, r = 4 + i * 3.5; let x = q.d.x + Math.cos(a) * r, z = q.d.z + Math.sin(a) * r; if (!k) { const L = Math.hypot(q.d.x - G.gate.x, q.d.z - G.gate.z) || 1, f = 480 / L; x = clamp(G.gate.x + (q.d.x - G.gate.x) * f + r * Math.cos(a) * 3, -780, 780); z = clamp(G.gate.z + (q.d.z - G.gate.z) * f + r * Math.sin(a) * 3, -780, 780); } else { const n = W.nav.nearest(k, x, z, 25); if (!n) continue; x = n.x; z = n.z; } const u = war.place(q.id, foe, x, z, Math.atan2(G.gate.x - x, G.gate.z - z)); if (u) { u.wave = 1; return u; } } return null; }
  function guard(id) { const m = G.team, free = (k, n) => { for (let j = 0; j < n; j++) for (let i = 0; i < 12; i++) { const a = rnd() * 6.28, r = 14 + rnd() * 34, p = W.nav.nearest(war.spec[k].domain === 'foot' ? 'foot' : war.spec[k].domain, G.gate.x + Math.cos(a) * r, G.gate.z + Math.sin(a) * r, 14), u = p && war.place(k, m, p.x, p.z, rnd() * 6.28); if (u) { u.free = k; break; } } }, has = k => war.units.some(u => u.team === m && u.alive && u.free === k), L = lvl(m, 'airdef'), R = lvl(m, 'reserve'); if (id !== 'reserve') { if (L > 0 && !has('gepard')) free('gepard', 1); if (L > 1 && !has('sam')) free('sam', 1); } if (id !== 'airdef' && R) { const n = Math.min(2 * R, cap(m) - count(m)); if (n > 0) free('rifleman', n); if (R > 1 && n > 0) free('gunner', 1); } }
  function siege(dt) { // attackers who reach the walls throw charges at them
    const h = G.hq; if (!h?.alive) return; const w = G.wave, foe = G.teams[1]; for (const u of war.units) { if (u.team !== foe || u.def.kind !== 'man' || u.down || u.pilot || u.fall > 0) continue; const dx = u.pos.x - h.pos.x, dz = u.pos.z - h.pos.z, c = Math.cos(h.yaw), s = Math.sin(h.yaw), lx = Math.max(-7, Math.min(7, dx * c - dz * s)), lz = Math.max(-5, Math.min(5, dx * s + dz * c)), wx = h.pos.x + lx * c + lz * s, wz = h.pos.z - lx * s + lz * c, d = Math.hypot(u.pos.x - wx, u.pos.z - wz); if (d > 24 || war.time < (u.satchel || 0)) continue; u.satchel = war.time + 5 + rnd() * 4; if (!u.busy()) { u.act('throw', 1.4); u.face = Math.atan2(wx - u.pos.x, wz - u.pos.z); u.status = 'Throwing a charge at the walls'; } war.arsenal.after(.8, () => { if (!u.alive || u.down) return; war.arsenal.throwGrenade(u, { x: u.pos.x, y: u.pos.y + 1.8, z: u.pos.z }, { x: wx, y: h.pos.y + .4, z: wz }); }); war.arsenal.after(2.8, () => { if (h.alive) war.arsenal.damage(h, { dmg: 70, pen: 99, by: u, w: { cal: 40 }, at: { x: wx, y: h.pos.y + 1, z: wz }, dir: { x: 0, y: 0, z: 0 }, splash: true }); }); }
    const n = lvl(G.team, 'repair'); if (n && war.time - h.lastHit > 5) h.hp = Math.min(h.maxHp, h.hp + 8 * n * dt);
    if (!w.on) { w.next -= dt; if (w.next <= 0) startWave(); return; }
    for (let i = w.queue.length - 1; i >= 0; i--) if (w.queue[i].t < war.time) { arrive(w.queue[i]); w.queue.splice(i, 1); break; }
    let left = w.queue.length, last = null; for (const u of war.units) if (u.team === foe && u.alive && !u.guest && u.def.id !== 'crew') { if (!u.down) { left++; last = u; } } w.left = left; if (left <= 2 && !w.queue.length && last && war.time - w.t > 200 && war.time - (w.nag || 0) > 20) { w.nag = war.time; G.recon ||= []; G.recon.push({ t: G.team, x: last.pos.x, z: last.pos.z, r: 60, end: war.time + 18 }); } // stragglers are found
    const late = !w.queue.length && war.time - w.t > 95 + 5 * Math.min(12, w.n); if (!left || late) { w.on = false; w.next = w.rest = late ? 12 : 26; if (!left) for (const u of [...war.units]) if (u.team === foe && !u.guest) war.arsenal.kill(u, { by: null, w: null, bled: 1, dir: { x: 0, y: 0, z: 0 } }); earn(G.team, 220 + 60 * w.n, 'wave'); guard(); war.emit('cleared', { n: w.n, late, pay: 220 + 60 * w.n }); }
  }
  function lostBase(u) { const b = G.house; b.keep = false; war.fx.explosion('ammo', { x: u.pos.x, y: u.pos.y + 3, z: u.pos.z }, 3); war.fx.explosion('bomb', { x: u.pos.x, y: u.pos.y + 1, z: u.pos.z }, 1.6); war.audio.play('expl_big', u.pos, { vol: 1.4 }); war.cam?.shake?.(u.pos, 3); W.structureLost?.(b); end(G.teams[1]); }

  // ------------------------------------------------------------------ the end
  function end(winner) { if (G.over) return; G.over = { winner, won: winner === G.team, t: G.t, wave: G.wave ? G.wave.n - (G.wave.on ? 1 : 0) : 0 }; war.emit('over', G.over); }
  war.on('kill', e => { if (!G || G.over) return; const v = e.victim; let k = e.killer; if (!v || v.guest || v.def.id === 'hq') return; if (!k && v.lastHitBy && war.time - v.lastHit < 25) k = v.lastHitBy; if (!k || k.team === v.team || !(k.team in G.money)) return; G.kills[k.team]++; const c = v.def.id === 'crew' ? 20 : CARGO[v.def.id] || 0; earn(k.team, Math.round(c * (G.kind === 'last' ? .24 : .4) * (1 + .2 * lvl(k.team, 'bounty')) / 5) * 5, 'kill', { x: v.pos.x, y: v.pos.y + 1.5, z: v.pos.z, by: k }); });
  war.on('capture', e => { if (!G || G.over || G.kind !== 'conquest') return; if (e.team === G.team) G.taken++; earn(e.team, 150, 'flag', { x: e.outpost.x, y: e.outpost.y + 6, z: e.outpost.z }); });

  let acc = 0; war.rules = dt => {
    for (let i = gone.length - 1; i >= 0; i--) { const u = gone[i]; if (!war.units.includes(u)) { gone.splice(i, 1); continue; } u.strike.step(); }
    if (!G) return; if ((acc += dt) < .2) return; const d = acc; acc = 0; G.t += d; if (G.over) return; for (const t of G.teams) { const n = income(t) * d; G.money[t] += n; G.made[t] += n; const h = war.mods[t].heal; if (h) for (const u of war.units) if (u.team === t && u.alive && !u.down && u.def.id !== 'hq' && war.time - u.lastHit > 7 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * h * d); }
    if (G.recon?.length) { G.recon = G.recon.filter(r => r.end > war.time); for (const r of G.recon) { const M = war.minds[r.t], by = { pos: { x: r.x, z: r.z } }; if (M) for (const u of war.units) if (u.team !== r.t && u.alive && !u.inside && Math.hypot(u.pos.x - r.x, u.pos.z - r.z) < r.r) { M.see(by, u); const c = M.contacts.get(u); c.share = 0; } } }
    for (const b of W.bridges || []) { if (b.told === undefined) b.told = b.alive; if (b.told !== b.alive) { b.told = b.alive; war.emit('note', { text: b.alive ? 'A bridge is open again' : 'A bridge is down', sub: b.alive ? '' : 'Soldiers swim across. Engineers can rebuild it', team: G.team }); } }
    if (G.kind === 'conquest') { for (const t of G.teams) if (G.out[t] >= 0) { if (!flags(t) && !count(t)) { G.out[t] += d; if (G.out[t] > 50 && G.teams.length > 2 || G.out[t] > 90) { G.out[t] = -1; war.emit('note', { text: `${nameOf(t)} is out of the war`, team: t }); } } else G.out[t] = 0; if (flags(t) === W.outposts.length) end(t); } } else siege(d);
    for (const b of G.buyers) b.step();
  };

  // ================================================================== the enemy's purse
  class Buyer {
    constructor(t, lv) { this.t = t; this.slow = lv.slow; this.next = 2 + rnd() * 3; this.set = null; }
    step() {
      const now = war.time, t = this.t; if (now < this.next || G.out[t] < 0) return; this.next = now + (1.4 + rnd() * 1.8) * this.slow; const m = G.money[t]; if (count(t) > cap(t) - 3) { if (m > 1500) this.improve(); if (m > 2200 && rnd() < .3) this.bomb(); return; }
      if (!this.set) this.choose(); if (rnd() < .05 && m > 350) this.improve(); if (m > 1400 && rnd() < .12) this.bomb(); const c = this.set.reduce((a, id) => a + price(id, t), 0); if (G.money[t] < c) { const f = W.outposts.find(o => o.owner === t && (o.contest > now - 5 || o.progress < .9)); if (f && G.money[t] >= price('rifleman', t) * 2) if (armies(t).base) this.set = ['rifleman', 'rifleman']; return; } this.land(this.set); this.set = null;
    }
    choose() {
      const t = this.t; let ar = 0, ai = 0, sea = 0, mysea = 0, me = 0, foe = 1, inf = 0, mi = 0, ma = 0, aa = 0, n = {}; for (const u of war.units) { if (!u.alive || u.def.id === 'hq') continue; const c = COST[u.def.id] || 0, k = u.def.kind; if (u.team === t) { me += c; n[u.def.id] = (n[u.def.id] || 0) + 1; if (k === 'man') mi++; if (k === 'veh') ma += c; if (u.def.aa || u.def.id === 'antiair' || u.def.role === 'fighter') aa += c; } else { foe += c; if (k === 'veh') ar += c; else if (k === 'air') ai += c; else if (k === 'sea') sea += c; else inf += c; } if (k === 'sea' && u.team === t) mysea += c; } const shore = W.outposts.filter(o => (MAP.shore || []).includes(o.id) && (o.owner === t || o === war.minds[t]?.main?.())).length;
      const who = armies(t), save = G.money[t] + income(t) * 45, kin = who.kin.flatMap(k => KIN[k].sets), w = SETS.map(S => { if (!who.base || war.spec[S[0]].grp) return 0; const c = S.reduce((a, id) => a + price(id, t), 0), id = S[0], d = war.spec[id]; if (c > save) return 0; let k = { rifleman: mi < 10 ? 5 : 2.2, antitank: .5 + 4 * ar / foe, antiair: ai > 0 ? .4 + 5 * ai / foe : .05, sniper: .5, engineer: (W.bridges || []).some(b => !b.alive) && !(n.engineer > 1) ? 5 : .7, mortar: .5, matv: .8, btr: 1.2, cv90: 1.3, t90: 1.6, abrams: 1.5, merkava: 1, gepard: .1 + 5 * ai / foe, sam: .05 + 3.5 * ai / foe, howitzer: .5, himars: .4, apache: .4 + 1.6 * ar / foe, hind: .7, blackhawk: .8, a10: .15 + 1.4 * ar / foe, su35: .4, f22: .05 + 4 * ai / foe, reaper: .35, fpv: .2 + .8 * ar / foe, gunboat: (.35 + .35 * shore + 4 * sea / foe), rhib: .3 + .3 * shore, destroyer: .12 + .16 * shore + 2 * sea / foe, submarine: .15 + 3 * sea / foe, lancer: 1.5, aegis: .8, phantom: .3 + 1.2 * ar / foe, hound: 1, strider: .5 + 1.6 * ar / foe, sentinel: .5, glider: .8, juggernaut: .8 + .5 * ai / foe, manta: .6, halo: .25 }[id] ?? .3; if (d.kind === 'sea' && mysea > me * .3) k *= .1; if (/antiair|gepard|sam|f22/.test(id) && aa > ai * 1.1) k *= .15; if (d.kind !== 'man' && mi < 6) k *= .35; return k / (1 + (n[id] || 0) * (d.kind === 'man' ? .12 : .8)); });
      for (const [S, w8] of kin) { const c = S.reduce((a, id) => a + price(id, t), 0), d = war.spec[S[0]]; w.push(c > save || d.kind === 'sea' && !(MAP.shore || []).length ? 0 : w8 * (who.base ? .9 : 1.5) * (d.kind === 'air' && n[S[0]] > 3 ? .3 : 1)); } let s = w.reduce((a, b) => a + b, 0) * rnd(), i = 0; for (; i < w.length - 1; i++) { s -= w[i]; if (s <= 0) break; } this.set = i >= SETS.length ? kin[i - SETS.length][0] : w[i] ? SETS[i] : who.base ? SETS[0] : kin[0][0];
    }
    /** at the flag nearest to the next goal, or at the one under attack */
    land(S) {
      const t = this.t, own = G.kind === 'last' ? [{ x: G.gate.x, z: G.gate.z }] : W.outposts.filter(o => o.owner === t); let p = own.find(o => o.contest > war.time - 6 || o.progress < .95); if (!p) { const want = W.outposts.filter(o => o.owner !== t); let b = 1e9; for (const o of own) for (const q of want) { const d = Math.hypot(o.x - q.x, o.z - q.z) * (.75 + rnd() * .5); if (d < b) { b = d; p = o; } } } if (!p) p = own[0] || G.homes[t];
      const e = G.kind === 'last' ? null : W.outposts.filter(o => o.owner !== t).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0], a0 = e ? Math.atan2(e.x - p.x, e.z - p.z) : rnd() * 6.28; for (const id of S) { const d = war.spec[id]; if (d.kind === 'sea') { this.launch(id, p, own); continue; } for (let i = 0; i < 16; i++) { const a = a0 + (rnd() - .5) * (1.2 + i * .35), r = 16 + rnd() * 50; let x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (d.kind !== 'air') { const q = W.nav.nearest(d.domain === 'foot' ? 'foot' : d.domain, x, z, 14); if (!q) continue; x = q.x; z = q.z; } const c = canDeploy(id, x, z, t); if (!c.ok) continue; if (!buy(id, t)) return; const u = war.place(id, t, c.x, c.z, a0); if (!u) G.money[t] += price(id, t); break; } }
    }
    /** ships start in the water nearest to a flag of this side */
    launch(id, p, own) { const t = this.t, k = war.spec[id].domain === 'boat' ? 'boat' : 'ship'; for (const o of [p, ...own]) for (let i = 0; i < 6; i++) { const q = W.nav.nearest(k, o.x + (rnd() - .5) * 60 * i, o.z + (rnd() - .5) * 60 * i, 330); if (!q) continue; const c = canDeploy(id, q.x, q.z, t); if (!c.ok) continue; if (!buy(id, t)) return; if (!war.place(id, t, c.x, c.z, rnd() * 6.28)) G.money[t] += price(id, t); return; } this.next = war.time + 1; }
    improve() { const t = this.t, L = UPS.filter(u => (!u.only || u.only === G.kind) && lvl(t, u.id) < u.max && upCost(u.id, t) < G.money[t]); if (L.length) up(L[Math.floor(rnd() * L.length)].id, t); }
    bomb() { const t = this.t, goal = war.minds[t].main?.(); let b = null, bn = 3; for (const c of war.minds[t].contacts.values()) { if (!c.u.alive || c.u.def.kind === 'air' || war.time - c.tr > 9 || c.u.speed > 3) continue; let n = 0, own = 0; war.grid.each(c.x, c.z, 24, u => { if (!u.alive || u.def.kind === 'air') return; if (u.team === t) own++; else n += u.def.kind === 'veh' ? 2 : 1; }); if (goal && Math.hypot(c.x - goal.x, c.z - goal.z) < goal.r + 45) n *= 1.8; if (!own && n > bn) { bn = n; b = c; } } if (b) call(rnd() < .6 ? 'barrage' : 'strike', b.x, b.z, t, rnd() * 6.28); }
  }

  // ------------------------------------------------------------------ saving
  function save() { if (!G || G.over) return null; const w = G.wave; return { kind: G.kind, level: G.level, army: G.army, team: G.team, foes: G.foes, t: Math.round(G.t), money: Object.fromEntries(G.teams.map(t => [t, Math.round(G.money[t])])), made: Object.fromEntries(G.teams.map(t => [t, Math.round(G.made[t])])), kills: G.kills, ups: G.ups, taken: G.taken, wave: w && (w.on ? w.n - 1 : w.n), hp: G.hq && +(G.hq.hp / G.hq.maxHp).toFixed(3) }; }
  function restore(s) { G.t = s.t || 0; G.taken = s.taken || 0; for (const t of G.teams) { G.money[t] = +s.money?.[t] || 0; G.made[t] = +s.made?.[t] || 0; G.kills[t] = +s.kills?.[t] || 0; G.ups[t] = { ...(s.ups?.[t] || {}) }; apply(t); } if (G.hq) { G.hq.maxHp = HQ.hp * (1 + .25 * lvl(G.team, 'walls')); G.hq.hp = Math.max(1, G.hq.maxHp * (s.hp || 1)); G.wave.n = s.wave || 0; G.wave.next = 25; } }
  return { start, stop, get game() { return G; }, lvl: (id, t) => G ? lvl(t || G.team, id) : 0, cap };
}
