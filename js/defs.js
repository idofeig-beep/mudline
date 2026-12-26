// defs.js: every number that balances the battle. Penetration/armour share one scale (rifle 1 ... tank gun 68).
// ---- weapons. type: bullet (instant ray + visible tracer), shell (flat, fast), arc (indirect), rocket (unguided), missile (guided), bomb, torp
// rate: seconds between shots in a burst, burst: shots per burst, pause: seconds between bursts, err: aiming error in radians
import { DEF as ALN, WEAP } from './data-aliens.js';
import { DEF as MED, WEAP as MEDW } from './data-medieval.js';
import { DEF as WST, WEAP as WSTW } from './data-wasteland.js';
export const WPN = {
  rifle: { type: 'bullet', dmg: 31, pen: 1, rate: .11, burst: [2, 5], pause: [.45, 1.5], mag: 30, reload: 2.9, range: 230, best: 110, err: .0115, speed: 820, snd: 'rifle', fx: 'rifle', cal: 5, tracer: .34, noise: 260 },
  ak: { type: 'bullet', dmg: 33, pen: 1.2, rate: .12, burst: [2, 4], pause: [.5, 1.6], mag: 30, reload: 2.9, range: 200, best: 90, err: .0135, speed: 740, snd: 'rifle', fx: 'rifle', cal: 5, tracer: .34, noise: 260 },
  mg: { type: 'bullet', dmg: 32, pen: 1.4, rate: .078, burst: [6, 16], pause: [.6, 1.7], mag: 120, reload: 5.2, range: 300, best: 170, err: .0125, speed: 850, snd: 'mg', fx: 'mg', cal: 6, tracer: .3, noise: 330, sup: 1.7 },
  sniper: { type: 'bullet', dmg: 170, pen: 5, rate: 1, burst: [1, 1], pause: [2.6, 4.2], mag: 5, reload: 3.6, range: 520, best: 420, err: .0021, speed: 850, snd: 'sniper', fx: 'sniper', cal: 12, tracer: .15, noise: 420, sup: 2.5 },
  pistol: { type: 'bullet', dmg: 26, pen: .6, rate: .28, burst: [1, 3], pause: [.7, 1.6], mag: 12, reload: 2.2, range: 60, best: 25, err: .03, speed: 370, snd: 'pistol', fx: 'rifle', cal: 5, tracer: 0, noise: 150 },
  coax: { type: 'bullet', dmg: 38, pen: 1.6, rate: .085, burst: [6, 14], pause: [.8, 1.8], mag: 400, reload: 6, range: 320, best: 220, err: .0145, speed: 850, snd: 'mg', fx: 'mg', cal: 7, tracer: .3, noise: 330, sup: 1.5 },
  hmg: { type: 'bullet', dmg: 70, pen: 5, rate: .11, burst: [5, 11], pause: [.6, 1.4], mag: 100, reload: 5, range: 420, best: 260, err: .0085, speed: 880, snd: 'mg', fx: 'mg', cal: 12, tracer: .4, noise: 360, sup: 2 },
  minigun: { type: 'bullet', dmg: 32, pen: 1.4, rate: .05, burst: [14, 30], pause: [.4, .9], mag: 600, reload: 5, range: 300, best: 240, err: .009, speed: 850, snd: 'mg', fx: 'mg', cal: 7, tracer: .3, noise: 340, sup: 1.4, air: .5 },
  ac30: { type: 'shell', dmg: 62, pen: 10, blast: [1.6, 34], power: .8, rate: .2, burst: [3, 6], pause: [1, 2], mag: 60, reload: 7, range: 430, best: 280, err: .0065, speed: 620, snd: 'autocannon', fx: 'auto', cal: 30, noise: 420, air: .7 },
  ac40: { type: 'shell', dmg: 92, pen: 14, blast: [2, 42], power: 1, rate: .24, burst: [3, 5], pause: [1.1, 2.1], mag: 40, reload: 7, range: 450, best: 300, err: .005, speed: 640, snd: 'autocannon', fx: 'auto', cal: 40, noise: 420, air: .9 },
  chain30: { type: 'shell', dmg: 52, pen: 9, blast: [1.9, 40], power: .8, rate: .1, burst: [6, 12], pause: [.7, 1.4], mag: 300, reload: 8, range: 420, best: 280, err: .006, speed: 620, snd: 'autocannon', fx: 'auto', cal: 30, noise: 400, air: .5 },
  flak35: { type: 'shell', dmg: 46, pen: 9, blast: [3.2, 26], power: .6, rate: .055, burst: [12, 26], pause: [.5, 1.1], mag: 320, reload: 6, range: 560, best: 420, err: .0095, speed: 900, snd: 'autocannon', fx: 'auto', cal: 35, noise: 460, air: 1, prox: 4, flak: .22 },
  gau8: { type: 'shell', dmg: 80, pen: 17, blast: [1.7, 34], power: .8, rate: .034, burst: [40, 55], pause: [4, 5], mag: 1100, reload: 8, range: 620, best: 520, err: .006, speed: 900, snd: 'gatling', fx: 'auto', cal: 30, noise: 600 },
  vulcan: { type: 'shell', dmg: 40, pen: 7, blast: [1.6, 24], power: .3, rate: .05, burst: [20, 34], pause: [.6, 1.4], mag: 480, reload: 10, range: 480, best: 380, err: .0045, speed: 950, snd: 'autocannon', fx: 'auto', cal: 20, noise: 400, air: 1 },
  apfsds: { type: 'shell', dmg: 430, pen: 68, blast: [3.8, 75], power: 3, rate: 1, burst: [1, 1], pause: [6.2, 7.6], mag: 1, reload: 0, range: 620, best: 480, err: .0032, speed: 780, snd: 'cannon', fx: 'cannon', cal: 120, noise: 700, kinetic: 1 },
  he120: { type: 'shell', dmg: 300, pen: 24, blast: [8, 150], power: 5, rate: 1, burst: [1, 1], pause: [6.2, 7.6], mag: 1, reload: 0, range: 560, best: 420, err: .004, speed: 620, snd: 'cannon', fx: 'cannon', cal: 120, noise: 700 },
  gunMissile: { type: 'missile', dmg: 520, pen: 74, blast: [3.5, 70], power: 3, rate: 1, burst: [1, 1], pause: [11, 14], mag: 1, reload: 0, range: 720, best: 700, min: 140, speed: 300, turn: 1.6, snd: 'cannon', fx: 'cannon', cal: 120, noise: 600, guide: 'laser', air: .8 },
  rpg: { type: 'rocket', dmg: 500, pen: 50, blast: [4, 95], power: 2.6, rate: 1, burst: [1, 1], pause: [1, 2], mag: 1, reload: 5.6, range: 210, best: 130, err: .0085, speed: 175, snd: 'rocket_launch', fx: 'rocket', cal: 85, noise: 420, backblast: 1 },
  stinger: { type: 'missile', dmg: 420, pen: 20, blast: [6, 260], power: 1.5, rate: 1, burst: [1, 1], pause: [1, 2], mag: 1, reload: 7.5, range: 620, best: 560, min: 25, speed: 330, turn: 2.6, snd: 'missile_launch', fx: 'rocket', cal: 70, noise: 420, guide: 'ir', airOnly: 1, air: 1, lock: 1.6, backblast: 1 },
  hellfire: { type: 'missile', dmg: 640, pen: 92, blast: [5, 125], power: 5, rate: 1.4, burst: [1, 2], pause: [4, 6], mag: 8, reload: 15, range: 720, best: 640, min: 80, speed: 250, turn: 1.9, snd: 'missile_launch', fx: 'rocket', cal: 180, noise: 400, guide: 'laser', top: 1 },
  hydra: { type: 'rocket', dmg: 95, pen: 16, blast: [5, 105], power: 2.4, rate: .16, burst: [6, 12], pause: [5, 8], mag: 38, reload: 14, range: 420, best: 320, err: .01, speed: 260, snd: 'rocket_launch', fx: 'rocket', cal: 70, noise: 460 },
  sam: { type: 'missile', dmg: 560, pen: 25, blast: [9, 330], power: 3, rate: 1.8, burst: [1, 2], pause: [6, 9], mag: 4, reload: 20, range: 900, best: 800, min: 60, speed: 430, turn: 2.2, snd: 'missile_launch', fx: 'rocket', cal: 150, noise: 600, guide: 'radar', airOnly: 1, air: 1, lock: 3 },
  aam: { type: 'missile', dmg: 620, pen: 20, blast: [8, 380], power: 2, rate: 1.2, burst: [1, 1], pause: [3, 5], mag: 6, reload: 16, range: 800, best: 650, min: 90, speed: 420, turn: 2.4, snd: 'missile_launch', fx: 'rocket', cal: 130, noise: 500, guide: 'ir', airOnly: 1, air: 1, lock: .9 },
  bomb: { type: 'bomb', dmg: 1500, pen: 100, blast: [18.5, 660], power: 23, rate: .35, burst: [2, 3], pause: [9, 13], mag: 6, reload: 20, range: 900, snd: 'pin', cal: 500, noise: 100 },
  howitzer155: { type: 'arc', dmg: 620, pen: 32, blast: [13, 285], power: 10.5, rate: 1, burst: [1, 1], pause: [6.5, 8], mag: 1, reload: 0, range: 1500, min: 130, err: .012, speed: 150, snd: 'howitzer', fx: 'howitzer', cal: 155, noise: 900 },
  mlrs: { type: 'arc', dmg: 420, pen: 26, blast: [12, 250], power: 9.5, rate: .62, burst: [6, 6], pause: [30, 36], mag: 6, reload: 30, range: 1700, min: 180, err: .016, speed: 190, snd: 'rocket_launch', fx: 'rocket', cal: 227, noise: 900, rocket: 1 },
  mortar: { type: 'arc', dmg: 160, pen: 9, blast: [7, 135], power: 2.8, rate: 1, burst: [1, 1], pause: [4.4, 5.6], mag: 1, reload: 0, range: 480, min: 45, err: .017, speed: 78, snd: 'mortar_fire', fx: 'howitzer', cal: 81, noise: 420 },
  naval130: { type: 'shell', dmg: 380, pen: 34, blast: [10, 230], power: 7, rate: 1, burst: [1, 3], pause: [4, 6], mag: 24, reload: 8, range: 900, best: 700, err: .0055, speed: 520, snd: 'naval', fx: 'naval', cal: 130, noise: 900, arcs: 1 },
  naval76: { type: 'shell', dmg: 190, pen: 24, blast: [5.5, 120], power: 3, rate: .8, burst: [2, 4], pause: [2.6, 4], mag: 40, reload: 8, range: 640, best: 480, err: .006, speed: 560, snd: 'naval', fx: 'naval', cal: 76, noise: 700, air: .5, arcs: 1 },
  ciws: { type: 'shell', dmg: 34, pen: 6, blast: [1.5, 14], power: .2, rate: .04, burst: [16, 34], pause: [.4, .9], mag: 900, reload: 5, range: 330, best: 280, err: .009, speed: 1000, snd: 'ciws', fx: 'auto', cal: 20, noise: 460, air: 1, prox: 2.5 },
  torpedo: { type: 'torp', dmg: 1250, pen: 90, blast: [11, 700], power: 12, rate: 2.5, burst: [1, 2], pause: [19, 26], mag: 4, reload: 30, range: 620, best: 520, min: 60, speed: 24, snd: 'torpedo_launch', cal: 533, noise: 120 },
  cruise: { type: 'missile', dmg: 520, pen: 60, blast: [11, 250], power: 9, rate: 2, burst: [1, 1], pause: [15, 20], mag: 4, reload: 34, range: 1500, best: 1400, min: 150, speed: 140, turn: 1.3, snd: 'missile_launch', fx: 'rocket', cal: 330, noise: 500, guide: 'gps', top: 1 },
  // the Citadel: arm guns, lasers, orbs, rockets, turrets of the tank, belly guns of the flyer
  cita: { type: 'shell', dmg: 38, pen: 14, blast: [1.6, 16], power: .4, rate: .085, burst: [40, 70], pause: [.35, .9], mag: 1200, reload: 3, range: 470, best: 360, err: .0075, speed: 900, snd: 'autocannon', vol: .95, pitch: .82, fx: 'auto', cal: 35, noise: 640, sup: 2.4, air: .6 },
  citl: { type: 'burn', dmg: 290, pen: 62, charge: 1.7, burn: 7.5, cool: 15, rate: 1, burst: [1, 1], pause: [1, 1], mag: 1, reload: 0, range: 520, best: 420, err: 0, speed: 9e3, snd: 'lance_fire', cal: 40, noise: 800, blast: [4, 60] },
  citorb: { type: 'orb', dmg: 1900, pen: 95, blast: [27, 2600], charge: 3.8, cool: 38, rate: 1, burst: [1, 1], pause: [1, 1], mag: 1, reload: 0, range: 520, best: 420, err: 0, speed: 340, snd: 'lance_fire', cal: 600, noise: 900 },
  citr: { type: 'missile', dmg: 260, pen: 44, blast: [5.5, 110], power: 3.4, rate: .15, burst: [12, 16], pause: [15, 20], mag: 24, reload: 0, range: 560, best: 480, min: 30, speed: 100, turn: 1.9, snd: 'missile_launch', fx: 'rocket', cal: 110, noise: 500, guide: 'ir', top: 1, air: .7 },
  citg: { type: 'shell', dmg: 62, pen: 18, blast: [2.4, 28], power: .8, rate: .2, burst: [4, 7], pause: [.9, 1.8], mag: 400, reload: 3, range: 430, best: 330, err: .006, speed: 850, snd: 'autocannon', vol: .8, pitch: .95, fx: 'auto', cal: 40, noise: 560, sup: 1.8, air: .7 },
  citf: { type: 'shell', dmg: 78, pen: 21, blast: [3.4, 48], power: 1.4, rate: .11, burst: [18, 30], pause: [.8, 1.6], mag: 600, reload: 3, range: 470, best: 380, err: .008, speed: 760, snd: 'autocannon', vol: .9, pitch: .68, fx: 'auto', cal: 45, noise: 620, sup: 2.4, air: .6 },
  stomp: { type: 'melee', dmg: 5000, pen: 999, rate: 1, burst: [1, 1], pause: [1, 1], mag: 1, reload: 0, range: 5, err: 0, speed: 1, cal: 300, noise: 300 },
  // near future. ray: light or a rail slug, there at once; burn: a beam that stays on (dmg per second, burn/cool: seconds); charge: seconds of aiming before it fires
  beam: { type: 'bullet', dmg: 88, pen: 13, rate: .17, burst: [3, 4], pause: [1.3, 2], mag: 24, reload: 3.6, range: 360, best: 250, err: .005, speed: 820, snd: 'autocannon', vol: .55, pitch: 1.2, fx: 'mg', cal: 14, tracer: 1, noise: 330, sup: 2.5 },
  carb: { type: 'bullet', dmg: 34, pen: 1.4, rate: .085, burst: [4, 8], pause: [.5, 1.1], mag: 40, reload: 2.4, range: 210, best: 100, err: .01, speed: 460, snd: 'carb', fx: 'rifle', cal: 5, tracer: .08, noise: 60 },
  rail: { type: 'ray', rail: 1, dmg: 330, pen: 54, rate: .3, burst: [2, 2], pause: [4.4, 5.2], mag: 2, reload: 0, range: 640, best: 520, err: .003, speed: 9e3, charge: 1.15, csnd: 'rail_charge', cvol: .8, snd: 'rail', cal: 40, noise: 700, sup: 3, air: .6 },
  hbeam: { type: 'burn', dmg: 330, pen: 23, burn: 2.6, cool: 3.6, rate: 1, burst: [1, 1], pause: [1, 1], mag: 1, reload: 0, range: 330, best: 260, err: 0, speed: 9e3, snd: 'beam_start', cal: 9, noise: 300, air: .7 },
  pdl: { type: 'burn', dmg: 95, pen: 3, burn: 3, cool: 3, rate: 1, burst: [1, 1], pause: [1, 1], mag: 1, reload: 0, range: 190, best: 140, err: 0, speed: 9e3, snd: 'pd_zap', cal: 5, noise: 120, air: 1, sky: 1.7 },
  micro: { type: 'rocket', dmg: 85, pen: 17, blast: [3.4, 70], power: 1.4, rate: .2, burst: [4, 6], pause: [8, 12], mag: 12, reload: 15, range: 230, best: 140, err: .015, speed: 230, snd: 'rocket_launch', fx: 'rocket', cal: 50, noise: 380 },
  slug: { type: 'shell', dmg: 82, pen: 28, blast: [2.6, 42], power: .9, rate: .3, burst: [4, 6], pause: [1.7, 2.7], mag: 48, reload: 6, range: 400, best: 290, err: .0055, speed: 820, snd: 'autocannon', vol: 1.15, pitch: .7, fx: 'auto', cal: 57, noise: 620, sup: 2.4 },
  quad: { type: 'bullet', dmg: 46, pen: 3.6, rate: .075, burst: [9, 18], pause: [.8, 1.7], mag: 300, reload: 6, range: 330, best: 230, err: .013, speed: 880, snd: 'mg', vol: .8, pitch: 1.08, fx: 'mg', cal: 8, tracer: .35, noise: 380, sup: 1.8, air: 1 },
  gbomb: { type: 'bomb', dmg: 1150, pen: 95, blast: [11, 430], power: 12, rate: .5, burst: [2, 2], pause: [7, 10], mag: 4, reload: 17, range: 900, snd: 'pin', cal: 250, noise: 60 },
  lance: { type: 'burn', dmg: 1150, pen: 60, charge: 2.1, burn: 1.5, cool: 27, rate: 1, burst: [1, 1], pause: [1, 1], mag: 1, reload: 0, range: 260, best: 200, err: 0, speed: 9e3, snd: 'lance_fire', cal: 30, noise: 500, blast: [4, 60] },
  depth: { type: 'depth', dmg: 520, pen: 60, blast: [15, 460], power: 8, rate: .6, burst: [3, 4], pause: [7, 10], mag: 12, reload: 16, range: 140, snd: 'rocket_launch', cal: 300, noise: 200 },
  // rockets with depth charges for the destroyer, and the charges helicopters let fall
  asroc: { type: 'depth', dmg: 560, pen: 60, blast: [16, 480], power: 8, rate: .7, burst: [3, 4], pause: [8, 11], mag: 12, reload: 20, range: 540, snd: 'rocket_launch', cal: 300, noise: 260 },
  dipper: { type: 'depth', dmg: 480, pen: 60, blast: [15, 420], power: 7, rate: .8, burst: [2, 2], pause: [6, 8], mag: 2, reload: 7, range: 60, snd: 'rocket_launch', cal: 300, noise: 120 },
};
// ---- fighting value of every unit. arm: armour front/side/rear/top. sight in metres, sig: how easily it is noticed
// spd: top speed on good ground, acc, turn (rad/s), slew: turret rad/s, threat: value for the commander
const inf = (o) => ({ kind: 'man', hp: 100, arm: [0, 0, 0, 0], sight: 190, sig: 1, spd: 5.4, h: 1.75, value: 1, ...o });
const veh = (o) => ({ kind: 'veh', acc: 2.2, turn: .7, sight: 260, sig: 2.6, h: 2.5, ...o });
const air = (o) => ({ kind: 'air', sight: 420, sig: 3.2, h: 3, ...o });
const sea = (o) => ({ kind: 'sea', sight: 420, sig: 4, h: 5, ...o });
export const DEF = {
  rifleman: inf({ w: ['rifle'], nades: 2, value: 1 }),
  gunner: inf({ w: ['mg'], spd: 4.6, value: 1.6 }),
  sniper: inf({ marks: 1, w: ['sniper', 'pistol'], sight: 420, sig: .32, spd: 4.8, value: 2 }),
  antitank: inf({ w: ['rpg', 'ak'], ammo: 5, spd: 4.9, value: 2, sig: .9 }),
  antiair: inf({ w: ['stinger', 'ak'], ammo: 5, spd: 4.8, value: 2, sight: 420 }),
  medic: inf({ w: ['ak'], value: 1.4 }),
  engineer: inf({ w: ['ak'], mines: 6, nades: 3, value: 1.8 }),
  mortar: inf({ w: ['mortar', 'ak'], ammo: 60, spd: 4.4, value: 2.4 }),
  crew: inf({ w: ['pistol'], value: .5 }),
  hq: { kind: 'veh', name: 'Headquarters', cat: 'base', domain: 'track', radius: 8, hp: 9000, arm: [6, 6, 6, 5], sight: 210, sig: 5, h: 7, spd: 0, acc: 0, turn: 0, w: [], crewN: 0, value: 8, size: [7.3, 5.3] },
  abrams: veh({ hp: 1050, arm: [70, 24, 12, 10], spd: 13, w: ['apfsds', 'he120', 'coax'], slew: .62, elev: [-.17, .35], crewN: 4, value: 9, tank: 1, smoke: 2, size: [1.85, 4] }),
  merkava: veh({ hp: 1250, arm: [80, 30, 16, 14], spd: 10.5, acc: 1.7, turn: .55, w: ['apfsds', 'he120', 'coax'], slew: .5, elev: [-.15, .35], crewN: 4, value: 11, tank: 1, smoke: 2, aps: 1, size: [2.2, 4.6] }),
  t90: veh({ hp: 920, arm: [66, 21, 10, 9], spd: 14, acc: 2.6, turn: .8, w: ['apfsds', 'he120', 'coax', 'gunMissile'], slew: .6, elev: [-.1, .3], crewN: 3, value: 8, tank: 1, smoke: 2, cook: .6, swim: 4, sunk: .3, size: [1.8, 3.6] }),
  btr: veh({ hp: 430, arm: [6, 5, 4, 3], spd: 18, acc: 3, turn: .75, w: ['ac30', 'coax'], slew: 1.2, elev: [-.1, .9], crewN: 3, value: 4, cargo: ['rifleman', 'gunner', 'rifleman', 'medic'], smoke: 1, swim: 6, size: [1.5, 3.9] }),
  cv90: veh({ hp: 560, arm: [15, 10, 8, 6], spd: 15, acc: 2.8, turn: .8, w: ['ac40', 'coax'], slew: 1.1, elev: [-.12, .75], crewN: 3, value: 5.5, cargo: ['rifleman', 'antitank', 'rifleman', 'rifleman'], smoke: 2, swim: 4.6, sunk: .1, size: [1.6, 3.3] }),
  matv: veh({ hp: 300, arm: [4, 3.4, 3, 2], spd: 23, acc: 4.2, turn: .85, w: ['hmg'], slew: 1.9, elev: [-.2, .8], crewN: 3, value: 2.8, sight: 380, sig: 2, smoke: 1, size: [1.3, 3.1] }),
  gepard: veh({ hp: 460, arm: [9, 6, 5, 4], spd: 14, acc: 2.4, turn: .75, w: ['flak35'], slew: 1.9, elev: [-.08, 1.4], crewN: 3, value: 5, sight: 560, aa: 1, size: [1.65, 3.5] }),
  sam: veh({ hp: 220, arm: [2, 2, 2, 1.5], spd: 19, acc: 3, turn: .8, w: ['sam'], slew: .9, elev: [0, 1.2], crewN: 2, value: 5, sight: 760, aa: 1, size: [1.2, 2.9] }),
  howitzer: veh({ hp: 480, arm: [6, 5, 4, 3], spd: 10, acc: 1.8, turn: .55, w: ['howitzer155', 'coax'], slew: .3, elev: [-.05, 1.2], crewN: 4, value: 6, arty: 1, size: [1.6, 3.1] }),
  himars: veh({ hp: 230, arm: [2.5, 2, 2, 1.5], spd: 17, acc: 2.4, turn: .6, w: ['mlrs'], slew: .35, elev: [0, 1.05], crewN: 3, value: 6.5, arty: 1, size: [1.25, 3.6] }),
  apache: air({ hp: 820, arm: [5, 4, 3, 3], spd: 38, w: ['hellfire', 'chain30', 'hydra'], heli: 1, alt: 22, flares: 5, crewN: 2, value: 9, size: [2.4, 7.4] }),
  hind: air({ hp: 1300, arm: [7, 6, 5, 4], spd: 40, w: ['hydra', 'chain30'], heli: 1, alt: 26, flares: 5, crewN: 3, value: 8, cargo: ['rifleman', 'gunner', 'rifleman', 'antitank'], size: [2.6, 9] }),
  blackhawk: air({ hp: 900, arm: [3, 3, 2, 2], spd: 40, w: ['minigun'], heli: 1, alt: 26, flares: 4, crewN: 4, value: 5, cargo: ['rifleman', 'rifleman', 'gunner', 'medic', 'antitank', 'rifleman'], size: [2.4, 8] }),
  chinook: air({ hp: 1200, arm: [3, 3, 2, 2], spd: 36, w: ['minigun'], heli: 1, alt: 30, flares: 4, crewN: 4, value: 6.5, cargo: ['rifleman', 'rifleman', 'gunner', 'medic', 'antitank', 'rifleman', 'engineer', 'rifleman'], size: [3.4, 12] }),
  f22: air({ hp: 1000, arm: [2, 2, 2, 2], spd: 112, w: ['aam', 'vulcan'], jet: 1, alt: 125, flares: 8, crewN: 1, value: 10, role: 'fighter', turn: .62, size: [6, 9] }),
  su35: air({ hp: 700, arm: [2, 2, 2, 2], spd: 106, w: ['bomb', 'aam', 'vulcan'], jet: 1, alt: 135, flares: 8, crewN: 1, value: 10, role: 'bomber', turn: .52, size: [7, 10] }),
  a10: air({ hp: 1150, arm: [7, 6, 5, 4], spd: 82, w: ['gau8'], jet: 1, alt: 95, flares: 9, crewN: 1, value: 9, role: 'attack', turn: .5, size: [8, 8] }),
  reaper: air({ hp: 560, arm: [1, 1, 1, 1], spd: 52, w: ['hellfire'], jet: 1, alt: 180, flares: 0, crewN: 0, value: 6, role: 'drone', turn: .3, sig: .9, sight: 620, size: [9, 5] }),
  fpv: air({ hp: 12, arm: [0, 0, 0, 0], spd: 27, w: [], alt: 14, crewN: 0, value: 1.5, role: 'kamikaze', sig: .35, sight: 340, h: .3, size: [.3, .3] }),
  // ---- near future. tough: share of the damage a suit lets through. leg: belly height, body height, how far it can crouch, hip and foot positions, leg radius, stride, what it steps over, how deep it wades
  lancer: inf({ w: ['beam'], nades: 1, spd: 4.7, value: 3, tough: .45, h: 1.9, sight: 260 }),
  aegis: inf({ w: ['carb'], nades: 1, spd: 5, value: 3, tough: .55, h: 1.95, shield: { r: 5, h: 2.75, half: .66, hp: 1450, regen: 80, rest: 4, wait: 9 } }),
  phantom: inf({ w: ['carb'], nades: 1, spd: 5.8, value: 3, tough: .85, sig: .5, sight: 340 }),
  strider: veh({ hp: 2200, arm: [30, 18, 13, 9], spd: 9, acc: 5, turn: .8, slew: .9, elev: [-.45, .9], w: ['rail', 'coax'], crewN: 0, value: 12, sight: 460, sig: 4, h: 7, size: [1.4, 3.3], radius: 4.4, anim: 'walk', stepSnd: 'servo_stomp', stepVol: .9, leg: { y: 4, h: 2.9, sit: 1.9, a: [.82, .82], b: [3.6, 3.6], r: .34, stride: 4.4, step: 3.2, wade: 4.3 } }),
  hound: veh({ hp: 430, arm: [7, 6, 5, 4], spd: 6.6, acc: 4.5, turn: 1.7, slew: 1.7, elev: [-.5, .9], w: ['hmg', 'micro'], crewN: 0, value: 3.4, sight: 300, sig: 1.3, h: 1.75, size: [.45, 1.35], anim: 'walk', stepSnd: 'servo_step', stepVol: .32, leg: { y: .62, h: 1.05, sit: .2, a: [.32, .5], b: [.32, .75], r: .09, stride: 2.7, step: .8, wade: .8 } }),
  sentinel: veh({ hp: 760, arm: [13, 11, 9, 8], spd: 6.8, acc: 5, turn: 1.1, slew: 3, elev: [-.3, 1.45], w: ['pdl'], crewN: 0, value: 7, aa: 1, sight: 420, h: 3.9, size: [.8, 1.9], anim: 'walk', sitSpd: .45, stepSnd: 'servo_step', stepVol: .55, leg: { y: 1.35, h: 2.5, sit: .45, a: [.8, .8], b: [1.8, 1.8], r: .22, stride: 2.4, step: 1.3, wade: 1.3 }, shield: { r: 13, half: 1.28, hp: 7500, regen: 260, rest: 2.5, wait: 9 } }),
  glider: veh({ hp: 800, arm: [18, 12, 10, 8], spd: 18, acc: 6.5, turn: 1.5, slew: 1.25, elev: [-.25, .7], w: ['hbeam', 'coax'], crewN: 0, value: 8, sight: 330, h: 3.4, size: [2.2, 3.4], swim: 18, smoke: 1, anim: 'hover' }),
  // two legs, about six metres tall. The arms carry a 57 mm gun each, the four shoulder guns look for a target of their own. It never falls back
  juggernaut: veh({ hp: 1250, arm: [27, 18, 13, 10], spd: 5, acc: 3.6, turn: .85, slew: .95, elev: [-.42, .75], w: ['slug', 'quad'], crewN: 1, value: 10, sight: 400, sig: 3.4, h: 6, size: [1.35, 1.5], radius: 2.6, anim: 'walk', sitSpd: .5, stepSnd: 'servo_stomp', stepVol: .8, leg: { two: 1, y: 3.3, h: 2.8, sit: .75, a: [.8, .2], b: [1.45, .5], r: .3, stride: 3.5, step: 1.9, wade: 2.9 } }),
  manta: air({ hp: 620, arm: [3, 3, 3, 3], spd: 84, w: ['gbomb', 'vulcan'], jet: 1, alt: 110, flares: 7, crewN: 0, value: 9, role: 'bomber', turn: .55, sig: .3, sight: 620, h: 2, size: [5.6, 5.8] }),
  citadel: veh({ hp: 21000, arm: [34, 27, 22, 20], spd: 3.7, tankSpd: 6.6, flySpd: 17, acc: 2, turn: .34, slew: .6, elev: [-.75, .7], w: ['cita', 'citl', 'citorb', 'citr'], crewN: 0, value: 60, aa: 1, sight: 640, sig: 12, h: 34, size: [7.5, 13], radius: 15, tall: 9, anim: 'citadel', cull: 46, stepSnd: 'servo_stomp', stepVol: 1.4, leg: { y: 12, h: 17, sit: 0, a: [4, 9], b: [7.4, 9.5], r: 1.5, stride: 9.5, step: 9, wade: 9 }, shield: { r: 38, half: 1.75, hp: 9000, regen: 320, rest: 3, wait: 16 }, sub: { leg: 4300, arm: 3500, bat: 3900 } }),
  halo: air({ hp: 2250, arm: [9, 9, 9, 8], spd: 9, acc: 2.2, turn: .22, w: ['lance'], alt: 30, crewN: 0, value: 22, sig: 7, sight: 600, h: 2.6, size: [7.6, 8.4], wide: 1, anim: 'halo', tumble: .5, mend: 21, pod: 24 }),
  // small drones that the Halo sends out. They cannot be bought
  gundrone: air({ name: 'Rifle Drone', cat: 'air', domain: 'drone', radius: .8, model: 'fpv', kit: 'gun', hp: 110, arm: [.6, .6, .6, .6], spd: 19, w: ['rifle'], ammo: 400, alt: 11, crewN: 0, value: 1.6, role: 'kamikaze', sig: .5, sight: 300, h: .5, size: [.5, .5] }),
  mendrone: air({ name: 'Repair Drone', cat: 'air', domain: 'drone', radius: .8, model: 'fpv', kit: 'mend', hp: 90, arm: [.6, .6, .6, .6], spd: 30, w: [], alt: 14, crewN: 0, value: 1.6, role: 'kamikaze', sig: .4, sight: 260, h: .5, size: [.5, .5], fix: 24 }),
  destroyer: sea({ hp: 3200, arm: [14, 12, 12, 8], spd: 13, acc: .5, turn: .085, w: ['naval130', 'sam', 'ciws', 'asroc'], slew: .5, elev: [-.1, 1.1], crewN: 6, value: 24, sight: 760, aa: 1, ship: 'ship', size: [6.5, 52], sig: 7 }),
  submarine: sea({ hp: 950, arm: [10, 9, 9, 8], spd: 9, acc: .4, turn: .15, w: ['torpedo', 'cruise'], crewN: 4, value: 14, sight: 520, ship: 'ship', sub: 1, size: [3.2, 27], sig: 3, h: 3 }),
  gunboat: sea({ hp: 760, arm: [6, 5, 5, 4], spd: 17, acc: 1.4, turn: .3, w: ['naval76', 'hmg', 'depth'], slew: .9, elev: [-.1, 1.2], crewN: 4, value: 8, ship: 'boat', size: [3, 13] }),
  rhib: sea({ hp: 130, arm: [1, 1, 1, 1], spd: 20, acc: 4, turn: .8, w: ['hmg'], slew: 2.5, elev: [-.3, .8], crewN: 1, value: 2.5, ship: 'boat', cargo: ['rifleman', 'gunner', 'rifleman', 'rifleman'], sig: 2, h: 1.6, size: [1.2, 3.6] }),
};

Object.assign(DEF, ALN, MED, WST); Object.assign(WPN, WEAP, MEDW, WSTW);
