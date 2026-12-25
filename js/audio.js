// All sounds are recordings (CC0, see CREDITS). One packed file; every sound is decoded once. Web Audio graph:
// source -> air low-pass -> distance gain -> panner -> bus (guns / world / engines / ambience) -> compressor -> out
import { getBin } from './bin.js';
import * as THREE from 'three';
import { MAP } from './maps.js';
const base = new URL('../assets/snd/', import.meta.url).href;
// hold = a gun too fast for single shots: [steady part from, to, where it dies away] of the recorded burst, laid end to end while the trigger is held
//          ref = distance (m) of full loudness, roll = fall-off power, max = audible range, far = name of the distant layer, lim = simultaneous voices, gap = min seconds between two starts
const D = {
  rifle: { ref: 7, max: 900, far: 'rifle_far', fd: 170, lim: 14, gap: .02, g: .62 }, mg: { ref: 9, max: 1100, far: 'mg_far', fd: 190, lim: 14, gap: .02, g: .62 }, sniper: { ref: 13, max: 1400, far: 'rifle_far', fd: 260, lim: 4, gap: .05, g: .85 }, pistol: { ref: 6, max: 500, far: 'rifle_far', fd: 160, lim: 4, gap: .05, g: .5 }, autocannon: { ref: 15, max: 1500, far: 'mg_far', fd: 300, lim: 12, gap: .02, g: 0.72 }, gatling: { ref: 27, max: 2200, lim: 6, gap: 0, g: 0.6, hold: [.3, .9, 1.5] }, ciws: { ref: 20, max: 1600, lim: 6, gap: 0, g: 0.55, hold: [.3, .75, 1.38] },
  cannon: { ref: 24, max: 2400, far: 'cannon_far', fd: 380, lim: 5, gap: .05, g: 0.64 }, howitzer: { ref: 20, max: 2200, far: 'cannon_far', fd: 420, lim: 3, gap: .06, g: 0.3 }, naval: { ref: 30, max: 2800, far: 'cannon_far', fd: 520, lim: 4, gap: .06, g: 0.6 }, mortar_fire: { ref: 14, max: 800, lim: 4, gap: .05, g: .75 }, rocket_launch: { ref: 16, max: 1300, lim: 5, gap: .06, g: 0.6 }, missile_launch: { ref: 17, max: 1400, lim: 4, gap: .08, g: 0.58 }, torpedo_launch: { ref: 14, max: 600, lim: 2, gap: .2, g: 0.55 },
  expl_small: { ref: 13, max: 1100, far: 'expl_far', fd: 260, lim: 5, gap: .05, g: 0.68 }, expl_med: { ref: 20, max: 1800, far: 'expl_far', fd: 380, lim: 5, gap: .05, g: 0.64 }, expl_big: { ref: 30, max: 2800, far: 'expl_far', fd: 520, lim: 5, gap: .06, g: 0.6 }, expl_water: { ref: 19, max: 1500, far: 'expl_far', fd: 420, lim: 4, gap: .06, g: 0.62 }, expl_air: { ref: 18, max: 1800, far: 'expl_far', fd: 480, lim: 4, gap: .06, g: 0.56 }, incoming_shell: { ref: 17, max: 260, lim: 3, gap: .25, g: 0.4 },
  bullet_crack: { ref: 3.5, max: 45, lim: 4, gap: .05, g: .40 }, ricochet: { ref: 7, max: 160, lim: 3, gap: .16, g: .42 }, impact_dirt: { ref: 5, max: 120, lim: 5, gap: .03, g: .5 }, impact_metal: { ref: 7, max: 200, lim: 5, gap: .04, g: .5 }, impact_wood: { ref: 5, max: 120, lim: 4, gap: .04, g: .5 }, impact_water: { ref: 6, max: 150, lim: 4, gap: .05, g: .5 }, casing: { ref: 1.6, max: 18, lim: 3, gap: .08, g: .3 }, grenade_bounce: { ref: 4, max: 60, lim: 3, gap: .05, g: .5 }, pin: { ref: 2.5, max: 30, lim: 2, gap: .1, g: .5 },
  reload_rifle: { ref: 3, max: 45, lim: 3, gap: .15, g: .5 }, reload_mg: { ref: 3, max: 50, lim: 2, gap: .2, g: .55 }, reload_cannon: { ref: 5, max: 80, lim: 2, gap: .2, g: .5 }, bodyfall: { ref: 4, max: 60, lim: 3, gap: .08, g: .6 }, hit_flesh: { ref: 4, max: 70, lim: 3, gap: .06, g: .5 }, pain: { ref: 10, max: 230, lim: 2, gap: .5, g: .55 }, death: { ref: 7, max: 150, lim: 2, gap: .8, g: .55 }, shout_contact: { ref: 12, max: 240, lim: 1, gap: 5, g: .55 }, shout_medic: { ref: 12, max: 240, lim: 1, gap: 4, g: .55 }, shout_reload: { ref: 12, max: 240, lim: 1, gap: 4, g: .55 }, shout_grenade: { ref: 12, max: 240, lim: 1, gap: 2.5, g: .55 }, shout_fire: { ref: 12, max: 240, lim: 1, gap: 3, g: .55 }, shout_move: { ref: 12, max: 240, lim: 1, gap: 6, g: .55 }, shout_suppress: { ref: 12, max: 240, lim: 1, gap: 16, g: .55 }, shout_sniper: { ref: 12, max: 240, lim: 1, gap: 6, g: .55 }, shout_rpg: { ref: 12, max: 240, lim: 1, gap: 5, g: .55 }, shout_destroyed: { ref: 12, max: 240, lim: 1, gap: 4, g: .55 }, shout_help: { ref: 12, max: 240, lim: 1, gap: 12, g: .55 }, shout_engage: { ref: 12, max: 240, lim: 1, gap: 8, g: .55 }, radio: { ref: 3, max: 40, lim: 1, gap: 6, g: .3 },
  hit_armor: { ref: 15, max: 900, lim: 4, gap: .07, g: 0.58 }, hit_bounce: { ref: 13, max: 650, lim: 3, gap: .1, g: 0.6 }, hit_body: { ref: 9, max: 260, lim: 4, gap: .05, g: .85 }, boom_deep: { ref: 30, max: 3200, lim: 4, gap: .09, g: 0.34 },
  tree_fall: { ref: 13, max: 400, lim: 3, gap: .3, g: 0.6 }, building_collapse: { ref: 24, max: 1200, lim: 2, gap: .5, g: 0.58 }, metal_creak: { ref: 9, max: 260, lim: 2, gap: .6, g: .5 }, splash: { ref: 9, max: 220, lim: 4, gap: .06, g: .6 }, flare_pop: { ref: 12, max: 400, lim: 3, gap: .06, g: .6 }, sonar: { ref: 9, max: 160, lim: 1, gap: 2.5, g: .4 }, jet_pass: { ref: 26, max: 900, lim: 2, gap: 2, g: .5 }, thunder: { ref: 900, max: 9000, lim: 2, gap: 2, g: 0.5 },
};
// near future: ice, arcs, steel and motors (tools/build/build_snd_future.py), packed on their own in fut.bin
Object.assign(D, {
  beam_charge: { ref: 6, max: 160, lim: 4, gap: .05, g: .34 }, beam_fire: { ref: 11, max: 1000, far: 'rifle_far', fd: 260, lim: 8, gap: .03, g: .66 }, carb: { ref: 4.5, max: 320, lim: 10, gap: .02, g: .5 }, rail_charge: { ref: 12, max: 340, lim: 3, gap: .1, g: .42 }, rail: { ref: 24, max: 2400, far: 'cannon_far', fd: 380, lim: 5, gap: .05, g: .66 }, beam_start: { ref: 12, max: 700, lim: 4, gap: .08, g: .55 }, pd_zap: { ref: 10, max: 520, lim: 4, gap: .05, g: .5 }, pulse: { ref: 12, max: 1000, far: 'mg_far', fd: 280, lim: 10, gap: .02, g: .56 }, lance_charge: { ref: 26, max: 900, lim: 2, gap: .3, g: .5 }, lance_fire: { ref: 30, max: 2600, far: 'cannon_far', fd: 460, lim: 3, gap: .1, g: .7 },
  shield_hit: { ref: 8, max: 260, lim: 5, gap: .045, g: .46 }, shield_fall: { ref: 14, max: 600, lim: 3, gap: .1, g: .62 }, shield_up: { ref: 7, max: 160, lim: 3, gap: .15, g: .4 }, jet_hop: { ref: 9, max: 340, lim: 4, gap: .06, g: .5 }, servo_land: { ref: 6, max: 160, lim: 4, gap: .06, g: .5 }, servo_leap: { ref: 7, max: 200, lim: 3, gap: .06, g: .42 }, servo_step: { ref: 4.5, max: 110, lim: 5, gap: .05, g: .36 }, servo_stomp: { ref: 11, max: 260, lim: 4, gap: .08, g: .55 }, vent: { ref: 7, max: 180, lim: 3, gap: .1, g: .36 }, cloak: { ref: 4, max: 60, lim: 2, gap: .15, g: .34 }, charge_tick: { ref: 4, max: 70, lim: 3, gap: .05, g: .5 }, manta_snap: { ref: 14, max: 420, lim: 3, gap: .08, g: .5 }, pod_drop: { ref: 12, max: 320, lim: 2, gap: .2, g: .5 }, wasp_dive: { ref: 7, max: 240, lim: 3, gap: .08, g: .42 }, wasp_shot: { ref: 9, max: 420, lim: 5, gap: .04, g: .5 }
});
// the Wasteland (tools/build/build_snd_waste.py), packed in waste.bin
Object.assign(D, { acid_rifle: { ref: 8, max: 700, far: 'rifle_far', fd: 220, lim: 14, gap: .02, g: .5 }, acid_launch: { ref: 12, max: 900, lim: 6, gap: .04, g: .62 }, acid_auto: { ref: 14, max: 1300, far: 'mg_far', fd: 300, lim: 12, gap: .02, g: .56 }, acid_cannon: { ref: 24, max: 2400, far: 'cannon_far', fd: 380, lim: 5, gap: .05, g: .66 }, doom_fire: { ref: 60, max: 4200, lim: 2, gap: .3, g: .95 }, doom_charge: { ref: 26, max: 1000, lim: 2, gap: 1, g: .7 }, acid_hit: { ref: 7, max: 240, lim: 8, gap: .03, g: .5 }, acid_burst: { ref: 17, max: 1300, far: 'expl_far', fd: 380, lim: 6, gap: .05, g: .64 }, acid_big: { ref: 34, max: 3000, far: 'expl_far', fd: 520, lim: 2, gap: .2, g: .8 } });
// living things (tools/build/build_snd_beast.py), packed in beast.bin
Object.assign(D, {
  roar_big: { ref: 34, max: 1500, lim: 2, gap: .8, g: .62 }, roar_wet: { ref: 17, max: 700, lim: 2, gap: .4, g: .55 }, screech: { ref: 14, max: 600, lim: 3, gap: .3, g: .36 }, growl_low: { ref: 8, max: 240, lim: 2, gap: .5, g: .42 }, growl_wet: { ref: 8, max: 240, lim: 2, gap: .6, g: .42 }, beast_hiss: { ref: 8, max: 220, lim: 3, gap: .3, g: .32 }, hollow_scream: { ref: 15, max: 650, lim: 3, gap: .5, g: .36 }, shrill_dive: { ref: 14, max: 500, lim: 3, gap: .3, g: .32 }, brood_moan: { ref: 14, max: 500, lim: 2, gap: 1, g: .5 }, bug_voice: { ref: 7, max: 180, lim: 3, gap: .4, g: .3 }, beast_click: { ref: 11, max: 320, lim: 2, gap: .4, g: .5 },
  al_lash: { ref: 9, max: 520, lim: 14, gap: 0.03, g: 0.42 },
  al_dart: { ref: 12, max: 700, lim: 10, gap: 0.03, g: 0.4 },
  al_plasma: { ref: 16, max: 1100, lim: 8, gap: 0.05, g: 0.72 },
  al_needle: { ref: 14, max: 1300, lim: 4, gap: 0.08, g: 0.66 },
  al_ray: { ref: 26, max: 1500, lim: 3, gap: 0.3, g: 0.8 },
  al_charge: { ref: 16, max: 600, lim: 4, gap: 0.15, g: 0.42 },
  al_zap: { ref: 18, max: 900, lim: 4, gap: 0.1, g: 0.75 },
  al_burst: { ref: 16, max: 900, lim: 10, gap: 0.04, g: 0.62 },
  al_horn: { ref: 60, max: 2600, lim: 2, gap: 3, g: 0.85 },
  al_roar: { ref: 24, max: 1000, lim: 3, gap: 0.5, g: 0.65 },
  al_scream: { ref: 14, max: 600, lim: 4, gap: 0.2, g: 0.5 },
  al_voice: { ref: 8, max: 200, lim: 4, gap: 0.4, g: 0.32 },
  al_low: { ref: 18, max: 500, lim: 3, gap: 0.8, g: 0.42 },
  al_whisper: { ref: 7, max: 160, lim: 3, gap: 0.8, g: 0.3 },
  al_lift: { ref: 16, max: 500, lim: 3, gap: 0.4, g: 0.5 },
  al_throw: { ref: 12, max: 500, lim: 5, gap: 0.1, g: 0.55 },
  al_mend: { ref: 9, max: 220, lim: 2, gap: 0.6, g: 0.3 },
  al_plates: { ref: 11, max: 300, lim: 3, gap: 0.2, g: 0.45 },
  al_crush: { ref: 14, max: 500, lim: 4, gap: 0.12, g: 0.6 },
  al_crash: { ref: 20, max: 900, lim: 4, gap: 0.1, g: 0.8 },
  al_beam: { ref: 22, max: 700, lim: 2, gap: 1, g: 0.5 },
  al_gulp: { ref: 12, max: 300, lim: 3, gap: 0.3, g: 0.55 },
  al_egg: { ref: 10, max: 300, lim: 4, gap: 0.1, g: 0.4 },
  al_fall: { ref: 50, max: 2000, lim: 2, gap: 0.5, g: 0.8 },
  hooves: { ref: 9, max: 320, lim: 10, gap: 0.05, g: 0.5 },
  beast_bite: { ref: 9, max: 280, lim: 5, gap: .05, g: .6 }, beast_gulp: { ref: 8, max: 200, lim: 3, gap: .15, g: .55 }, beast_splat: { ref: 9, max: 260, lim: 4, gap: .08, g: .5 }, beast_pop: { ref: 16, max: 600, lim: 2, gap: .2, g: .6 }, beast_birth: { ref: 9, max: 220, lim: 2, gap: .3, g: .45 }, beast_spit: { ref: 12, max: 420, lim: 4, gap: .08, g: .5 }, beast_acid: { ref: 7, max: 170, lim: 4, gap: .3, g: .4 }, beast_whip: { ref: 9, max: 260, lim: 4, gap: .08, g: .45 }, beast_die: { ref: 16, max: 600, lim: 3, gap: .2, g: .55 }, bug_die: { ref: 12, max: 420, lim: 3, gap: .15, g: .48 },
  beast_step: { ref: 8, max: 200, lim: 5, gap: .07, g: .42 }, beast_step_huge: { ref: 30, max: 900, lim: 4, gap: .15, g: .6 }, beast_slam: { ref: 16, max: 700, lim: 4, gap: .08, g: .6 }, beast_fall: { ref: 15, max: 600, lim: 3, gap: .15, g: .6 }, beast_burst: { ref: 22, max: 900, lim: 3, gap: .2, g: .66 }, beast_dig: { ref: 10, max: 220, lim: 3, gap: .25, g: .42 }, beast_shell: { ref: 9, max: 240, lim: 3, gap: .2, g: .5 }, beast_roll: { ref: 10, max: 240, lim: 4, gap: .1, g: .42 }, beast_skitter: { ref: 4, max: 90, lim: 5, gap: .06, g: .4 }, beast_pad: { ref: 5, max: 110, lim: 5, gap: .06, g: .42 }
});
// swords, shields, bows, horns, horses and siege engines (tools/build/build_snd_med.py), packed in med.bin
Object.assign(D, {
  m_swing: { ref: 4, max: 70, lim: 6, gap: 0.06, g: 0.34 },
  m_yell: { ref: 9, max: 300, lim: 5, gap: 0.18, g: 0.42 },
  m_clang: { ref: 9, max: 360, lim: 8, gap: 0.05, g: 0.5 },
  m_steel: { ref: 11, max: 420, lim: 5, gap: 0.06, g: 0.55 },
  m_cut: { ref: 6, max: 150, lim: 5, gap: 0.05, g: 0.48 },
  m_block: { ref: 8, max: 300, lim: 6, gap: 0.05, g: 0.52 },
  m_shield: { ref: 8, max: 240, lim: 7, gap: 0.04, g: 0.46 },
  m_stick: { ref: 6, max: 150, lim: 7, gap: 0.04, g: 0.4 },
  m_break: { ref: 13, max: 460, lim: 3, gap: 0.12, g: 0.62 },
  m_plant: { ref: 6, max: 150, lim: 4, gap: 0.1, g: 0.45 },
  m_mail: { ref: 3, max: 45, lim: 5, gap: 0.08, g: 0.3 },
  m_bow: { ref: 7, max: 240, lim: 8, gap: 0.035, g: 0.46 },
  m_draw: { ref: 3, max: 50, lim: 4, gap: 0.1, g: 0.32 },
  m_xbow: { ref: 9, max: 360, lim: 5, gap: 0.05, g: 0.55 },
  m_ballista: { ref: 17, max: 800, lim: 3, gap: 0.1, g: 0.74 },
  m_charge: { ref: 26, max: 900, lim: 2, gap: 1.5, g: 0.62 },
  m_horn: { ref: 38, max: 1600, lim: 2, gap: 2, g: 0.62 },
  m_reform: { ref: 30, max: 1100, lim: 2, gap: 2, g: 0.46 },
  m_neigh: { ref: 14, max: 520, lim: 3, gap: 0.35, g: 0.5 },
  m_snort: { ref: 5, max: 90, lim: 3, gap: 0.5, g: 0.4 },
  m_trumpet: { ref: 26, max: 1200, lim: 3, gap: 0.5, g: 0.66 },
  m_rumble: { ref: 12, max: 260, lim: 2, gap: 1, g: 0.42 },
  m_winch: { ref: 8, max: 220, lim: 4, gap: 0.2, g: 0.4 },
  m_treb: { ref: 22, max: 900, lim: 3, gap: 0.2, g: 0.74 },
  m_cannon: { ref: 34, max: 2600, lim: 3, gap: 0.08, g: 0.86, far: 'cannon_far', fd: 420 },
  m_ram: { ref: 6, max: 140, lim: 3, gap: 0.3, g: 0.4 },
  m_stone: { ref: 19, max: 900, lim: 5, gap: 0.06, g: 0.72 },
});
for (const k of ['mud', 'grass', 'hard', 'water']) D['step_' + k] = { ref: 2.2, max: 38, lim: 5, gap: .05, g: k === 'water' ? .42 : .34 };
const LOOPS = { tank_engine: [10, 420, .8], tank_tracks: [8, 260, .55], truck_engine: [7, 260, .6], heli_main: [19, 1000, .85], heli_small: [15, 800, .75], jet_loop: [20, 900, .62], prop_drone: [9, 450, .5], fpv_buzz: [5, 200, .5], boat_engine: [9, 420, .7], ship_engine: [20, 700, .75], turret_whine: [3.5, 60, .35], fire_loop: [6, 130, .7],
  walker_hum: [5, 150, .4], servo_run: [4, 120, .4], hover_hum: [7, 240, .45], manta_hum: [10, 360, .45], halo_hum: [15, 420, .5], wasp_swarm: [6, 220, .42], beam_loop: [9, 420, 1.5], mend_loop: [7, 160, 1.1], jet_small: [6, 220, .9], acid_eat: [4, 90, .5], heavy_tracks: [14, 420, .7], wings_loop: [7, 240, .55], al_hover: [11, 380, .42], al_jet: [16, 700, .5], m_cart: [6, 160, .6] };

// everything a unit does except shooting is held back a little, so the guns stand out
const ENG = .42; for (const k in D) if (/^(step|reload|casing|bodyfall|pin|grenade|shout|radio|metal_creak|sonar|pain|death|splash)/.test(k)) D[k].g *= .75;

export function createAudio({ R, world } = {}) {
  let sea = null, seaG = null, deep = false, ctx = null, man = null, bin = null, master, comp, bus = {}, vol = .8, ts = 1, open = false; const buf = {}, last = {}, live = {}, loops = new Set(), last2 = {}, L = { x: 0, y: 0, z: 0 }, right = new THREE.Vector3(1, 0, 0), noop = { move() {}, set() {}, stop() {} };
  const load = (async () => { try { [man, bin] = await Promise.all([fetch(base + 'snd.json').then(r => r.json()), getBin(base + 'snd.bin')]); for (const pack of ['fut', 'beast', 'alien', 'med', 'waste']) try { const [m, b] = await Promise.all([fetch(base + pack + '.json').then(r => r.json()), getBin(base + pack + '.bin')]); for (const k of ['one', 'loop']) for (const n in m[k]) { man[k][n] = m[k][n]; (Array.isArray(m[k][n][0]) ? m[k][n] : [m[k][n]]).forEach(v => { v.b = b; }); } } catch (e) { console.warn('audio', e); } } catch (e) { console.warn('audio', e); } })();
  const decode = async (key, v) => { try { buf[key] = await ctx.decodeAudioData((v.b || bin).slice(v[0], v[0] + v[1])); } catch { } };
  async function start() {
    if (ctx) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC({ latencyHint: 'interactive' }); master = ctx.createGain(); master.gain.value = vol; comp = ctx.createDynamicsCompressor(); comp.threshold.value = -13; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = .006; comp.release.value = .16; const up = ctx.createGain(), lim = ctx.createDynamicsCompressor(); up.gain.value = 2.3; lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .001; lim.release.value = .05; sea = ctx.createBiquadFilter(); sea.type = 'lowpass'; sea.frequency.value = deep ? 420 : 20000; sea.Q.value = .4; seaG = ctx.createGain(); seaG.gain.value = deep ? .62 : 1; master.connect(sea).connect(seaG).connect(comp).connect(up).connect(lim).connect(ctx.destination); /* lift the whole mix to a normal game level, never clipping */ for (const [k, g] of [['gun', .95], ['world', .9], ['eng', ENG], ['amb', .24]]) { bus[k] = ctx.createGain(); bus[k].gain.value = g; bus[k].connect(master); }
    await load; if (!man) return; const jobs = []; for (const k in man.one) man.one[k].forEach((v, i) => jobs.push([k + i, v])); for (const k in man.loop) jobs.push([k, man.loop[k]]); const first = /^(rifle|mg|cannon|expl|boom|hit|auto|amb|tank|heli)/; jobs.sort((a, b) => first.test(b[0]) - first.test(a[0])); let i = 0; await Promise.all(Array.from({ length: 6 }, async () => { while (i < jobs.length) { const j = jobs[i++]; await decode(...j); } })); open = true;
  }
  const dist = p => Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z), pan = p => { const dx = p.x - L.x, dz = p.z - L.z, d = Math.hypot(dx, dz) || 1; return Math.max(-.85, Math.min(.85, (dx * right.x + dz * right.z) / d * Math.min(1, d / 12))); };
  const rate = () => ts >= 1 ? 1 : .42 + .58 * ts; // slow motion: deeper, not silly
  // every gun shot gets a voice: when all are taken, the one that is hardest to hear makes room
  const pool = {}, shooter = new Map(), holds = new Map(), hush = (v, tc, at) => { if (!v || v.off) return; v.off = true; try { v.g.gain.cancelScheduledValues(at); v.g.gain.setTargetAtTime(0, at, tc); v.s.stop(at + tc * 7); } catch { } }, worth = (v, t) => v.a * Math.exp(-Math.max(0, t - v.t) / .35);
  const room = (name, lim, a, now) => { const P = pool[name] ||= []; let n = 0, w = null, wv = 1e9; for (const v of P) { if (v.off) continue; n++; const k = worth(v, now); if (k < wv) { wv = k; w = v; } } if (n < lim) return true; if (a < wv) return false; hush(w, .015, now); return true; };
  /** guns that roar: overlapping pieces of the steady part while rounds keep coming, then the end of the recording */
  function roar(name, c, p, a, pitch, bs, d, delay, id, every) { const now = ctx.currentTime, key = name + id; let h = holds.get(key); if (h && now - h.seen > h.wait / Math.max(.25, ts)) { release(key, h); h = null; } if (!h) { if (!room(name, c.lim, a, now)) return; h = { name, c, bs, next: 0, wait: every < .1 ? .1 : .26 }; holds.set(key, h); h.v = emit(name, p, a, pitch, bs, d, delay, false, { i: 0 }); h.next = now + c.hold[1] / rate(); } else if (now >= h.next) { const v = emit(name, p, a, pitch, bs, d, delay, false, { i: 0, at: c.hold[0] + Math.random() * .15, fade: .05 }); hush(h.v, .025, now + delay + .02); h.v = v; h.next = now + (c.hold[1] - c.hold[0]) / rate(); } h.seen = now; h.p = p ? { x: p.x, y: p.y, z: p.z } : null; h.a = a; h.d = d; h.delay = delay; h.pitch = pitch; }
  function release(key, h) { holds.delete(key); if (!h.v) return; const t = ctx.currentTime; hush(h.v, .03, t + h.delay); emit(h.name, h.p, h.a, h.pitch, h.bs, h.d, h.delay, false, { i: 0, at: h.c.hold[2], fade: .02 }); }
  function emit(name, p, v, pitch, bs, d, delay, far, o) {
    const n = man.one[name]?.length; if (!n) return; let i = o?.i ?? (Math.random() * n | 0); if (n > 1 && i === last2[name] && !o) i = (i + 1) % n; last2[name] = i; const b = buf[name + i]; if (!b) return; const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), pn = ctx.createStereoPanner(); s.buffer = b; s.playbackRate.value = pitch * (.955 + Math.random() * .09) * rate(); f.type = 'lowpass'; f.frequency.value = Math.max(320, 19000 * Math.exp(-d / (far ? 900 : 330))); f.Q.value = .3; g.gain.value = v; pn.pan.value = p ? pan(p) : 0; s.connect(f).connect(g).connect(pn).connect(bus[bs]); const t = ctx.currentTime + delay; if (o?.fade) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + o.fade); } s.start(t, o?.at || 0); live[name] = (live[name] || 0) + 1; const P = pool[name] ||= [], V = { s, g, t, a: v, off: false }; P.push(V); s.onended = () => { live[name]--; const k = P.indexOf(V); if (k >= 0) P.splice(k, 1); pn.disconnect(); }; return V; }
  let uiT = -1, uiN = 0; const api = {
    get ready() { return open; }, get ctx() { return ctx; },
    unlock() { start().catch(() => {}); if (ctx?.state === 'suspended') ctx.resume(); },
    /** the ears are under water: everything sounds dull and further away */
    under(on) { deep = !!on; if (!sea) return; const t = ctx.currentTime; sea.frequency.cancelScheduledValues(t); sea.frequency.setTargetAtTime(on ? 420 : 20000, t, on ? .045 : .09); seaG.gain.setTargetAtTime(on ? .62 : 1, t, .08); },
    setVolume(v) { vol = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, .05); },
    setTimeScale(s) { ts = s; for (const l of loops) l.apply(true); if (ctx) { bus.eng.gain.setTargetAtTime(s === 0 ? 0 : ENG, ctx.currentTime, .12); bus.amb.gain.setTargetAtTime(s === 0 ? .12 : s < 1 ? .17 : .24, ctx.currentTime, .2); } },
    /** menu sounds: tiny slices of the recorded rifle handling (a latch, a magazine catch), soft and close. kind 'hover' | 'press' */
    ui(kind) { if (!open || !ctx) return; const t = ctx.currentTime, h = kind === 'hover'; if (t - uiT < (h ? .045 : .02)) return; uiT = t; const [k, at, len, v, f] = h ? [['reload_rifle0', .285, .05, .11, 2600], ['reload_rifle1', .065, .05, .11, 2600], ['reload_rifle2', .045, .055, .10, 2400]][uiN++ % 3] : [['reload_rifle1', .662, .11, .30, 5200], ['reload_rifle0', .935, .12, .34, 5200]][uiN++ % 2]; const b = buf[k]; if (!b) return; const s = ctx.createBufferSource(), g = ctx.createGain(), lp = ctx.createBiquadFilter(); s.buffer = b; s.playbackRate.value = (h ? 1.12 : .94) * (.97 + Math.random() * .06); lp.type = 'lowpass'; lp.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .003); g.gain.setTargetAtTime(0, t + len * .35, len * .28); s.connect(lp).connect(g).connect(master); s.start(t, at, len * 2.4); s.onended = () => g.disconnect(); },
    /** p may be null for a sound without a place */
    play(name, p = null, { vol: v = 1, pitch = 1, id, own, rate: every = 1 } = {}) {
      if (!open || !ctx || ts === 0) return; const c = D[name]; if (!c) return; const now = ctx.currentTime, d = p ? dist(p) : 0; const bs = /^(rifle|mg|sniper|pistol|auto|gat|ciws|cannon|how|naval|mortar|rocket|missile|beam_fire|carb|rail$|pulse|lance_fire)/.test(name) ? 'gun' : 'world', gun = bs === 'gun', lk = own ? name + '*' : name; if (d > c.max || now - (last[lk] || -9) < c.gap) return; if (!gun && (live[name] || 0) >= c.lim) return; last[lk] = now;
      const delay = Math.min(2.8, d / 343) / Math.max(.25, ts), edge = 1 - Math.max(0, d / c.max - .75) * 4, G = v * c.g * edge; let near = 1, far = 0; if (c.far) { far = Math.max(0, Math.min(1, (d - c.fd * .55) / (c.fd * .9))); near = Math.sqrt(1 - far); far = Math.sqrt(far); }
      const a = G * Math.pow(c.ref / Math.max(c.ref, d), .92); if (c.hold) return a > .003 && roar(name, c, p, a, pitch, bs, d, delay, id ?? 0, every);
      if (near > .04 && a * near > .003 && (!gun || own || room(name, c.lim, a * near, now))) { if (own) room(name, c.lim + 6, 1e9, now); const V = emit(name, p, a * near, pitch, bs, d, delay); if (V && id !== undefined && every < .35) { const k = name + id; const m = name === 'mg'; hush(shooter.get(k), m ? .016 : .045, V.t); { const q = V.t + Math.min(.03, every * .28) / rate(); V.g.gain.setValueAtTime(a * near, q); V.g.gain.setTargetAtTime(a * near * (m ? .15 : .42), q, (m ? every * .24 : .012 + every * .34) / rate()); } /* the echo of the last round gives way to the next one, so a long burst stays crisp */ shooter.set(k, V); if (shooter.size > 300) shooter.clear(); } } if (far > .04 && room(c.far, 10, 1e9, now)) emit(c.far, p, G * far * .85 * Math.pow(c.ref * 1.7 / Math.max(c.ref * 1.7, d), .7), pitch, bs, d, delay, true); },
    loop(name, { pos = null, vol: v = 1, pitch = 1 } = {}) {
      const c = LOOPS[name]; if (!c) return noop; const l = { p: pos ? { x: pos.x, y: pos.y, z: pos.z } : { x: 0, y: 0, z: 0 }, v, pitch, s: null, d: 1e9, dead: false }; const [ref, max, g0] = c; let lg, lf, lpn;
      const kill = () => { if (l.s) { try { l.s.stop(); } catch { } lpn.disconnect(); l.s = null; } };
      l.apply = () => { if (!open || l.dead) return; l.d = dist(l.p); const want = l.v > .001 && l.d < max && l.allowed !== false; if (!want) { if (l.s) { lg.gain.setTargetAtTime(0, ctx.currentTime, .12); if (!l.kt) l.kt = setTimeout(() => { l.kt = 0; if (l.d >= max || l.v <= .001 || l.allowed === false) kill(); }, 700); } return; } if (!l.s) { const b = buf[name]; if (!b) return; l.s = ctx.createBufferSource(); l.s.buffer = b; l.s.loop = true; const len = man.loop[name][2], o = .045; l.s.loopStart = o; l.s.loopEnd = Math.min(b.duration, o + len); lg = ctx.createGain(); lg.gain.value = 0; lf = ctx.createBiquadFilter(); lf.type = 'lowpass'; lpn = ctx.createStereoPanner(); l.s.connect(lf).connect(lg).connect(lpn).connect(bus.eng); l.s.start(0, Math.random() * len); } const t = ctx.currentTime, a = l.v * g0 * Math.pow(ref / Math.max(ref, l.d), 1.05) * (1 - Math.max(0, l.d / max - .7) / .3); lg.gain.setTargetAtTime(Math.max(0, a), t, .09); lf.frequency.setTargetAtTime(Math.max(260, 16000 * Math.exp(-l.d / 260)), t, .1); lpn.pan.setTargetAtTime(pan(l.p), t, .08); const vr = l.vr || 0; l.s.playbackRate.setTargetAtTime(Math.max(.2, l.pitch * rate() * (343 / (343 + Math.max(-120, Math.min(120, vr))))), t, .1); };
      loops.add(l); return { move(p) { l.p.x = p.x; l.p.y = p.y; l.p.z = p.z; }, set(v, pitch) { if (v !== undefined) l.v = v; if (pitch !== undefined) l.pitch = pitch; }, stop(fade = .3) { if (l.dead) return; l.dead = true; loops.delete(l); if (l.s) { lg.gain.setTargetAtTime(0, ctx.currentTime, fade / 3 + .01); setTimeout(kill, fade * 1000 + 150); } } }; },
    thunder(d) { setTimeout(() => { if (!open || ts === 0) return; emit('thunder', null, .75 * Math.max(.25, 1 - d / 3600), 1, 'amb', d * .35, 0, true); }, d / 343 * 1000); },
    update(dt, camera) {
      if (!open) return; if (holds.size) { const t = ctx.currentTime; for (const [k, h] of holds) if (t - h.seen > h.wait / Math.max(.25, ts)) release(k, h); } const c = camera || R.camera, p = c.position; ears(c, p); right.setFromMatrixColumn(c.matrixWorld, 0); tick += dt; if (tick < .06) return; const el = tick; tick = 0;
      let n = 0; const act = []; for (const l of loops) { const d = dist(l.p); l.vr = l.pd !== undefined && el > 0 ? (l.vr || 0) * .7 + .3 * (Math.abs((d - l.pd) / el) < 160 ? (d - l.pd) / el : 0) : 0; l.pd = d; l.q = l.v / (20 + d); act.push(l); } act.sort((a, b) => b.q - a.q); for (const l of act) { l.allowed = n++ < 22; l.apply(); }
      ambience(p); },
  };
  // From high up the ears move down towards the place you are looking at, so a battle seen from above can still be heard
  const fw = new THREE.Vector3(); function ears(c, p) { const h = Math.max(0, p.y - Math.max(0, world.map.height(p.x, p.z))); fw.setFromMatrixColumn(c.matrixWorld, 2); const t = Math.min(h * 2.6, h / Math.max(.05, fw.y)), k = t * .68 * Math.min(1, Math.max(0, (h - 6) / 40)); L.x = p.x - fw.x * k; L.y = p.y - fw.y * k; L.z = p.z - fw.z * k; }
  let tick = 0; const amb = {}; function ambience(p) { // beds follow where the camera is and which look is on
    const t = ctx.currentTime, w = world, night = R.time === 'night', storm = R.time === 'storm', h = Math.max(0, p.y - Math.max(0, w.map.height(p.x, p.z))), low = Math.exp(-h / 105), sw = w.map.mask(5, p.x, p.z), fo = w.map.mask(1, p.x, p.z), ex = w.vis.water.expo(p.x, p.z), land = w.map.height(p.x, p.z) > 0 ? 1 : .4; let near = 0, dw = 0; if (w.map.height(p.x, p.z) > -.15) { dw = 140; for (const q of [7, 15, 26, 42, 65, 95]) { let hit = 0; for (let i = 0; i < 10; i++) { const a = i * .628 + q; if (w.map.height(p.x + Math.cos(a) * q, p.z + Math.sin(a) * q) < -.15) hit++; } if (hit) { dw = q; near = hit / 10; break; } } } else near = 1; /* metres to the nearest water: its sounds fade out as you walk away */ const wet = Math.exp(-dw / 13), surf = Math.exp(-dw / 30) * (dw > 100 ? 0 : 1);
    const m = { amb_swamp: storm ? .05 : low * (.25 + .75 * sw) * (night ? .5 : .8) * land, amb_frogs: night ? low * (.2 + .8 * sw) * .8 : R.time === 'golden' ? low * sw * .22 : 0, amb_birds: night || storm ? 0 : low * land * (.35 + .65 * fo) * .75, amb_wind: storm ? .2 : .14 /* the same at every height: it used to roar when the camera was high */, amb_lap: low * wet * Math.min(1, near * 1.6) * (1 - ex) * .5, amb_sea: Math.min(1, low * 1.2) * surf * Math.min(1, ex * 1.4 + near * .15) * (storm ? 1.3 : .8), amb_rain: storm ? .85 : 0 }; MAP.ambience?.(m, { night, storm, low, land, ex, near, wet, x: p.x, z: p.z, h, R });
    for (const k in m) { let a = amb[k]; const v = Math.min(1.4, m[k]) * .9; if (!a) { if (v < .01 || !buf[k]) continue; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[k]; s.loop = true; s.loopStart = .045; s.loopEnd = Math.min(buf[k].duration, .045 + man.loop[k][2]); g.gain.value = 0; s.connect(g).connect(bus.amb); s.start(0, Math.random() * man.loop[k][2]); a = amb[k] = { s, g }; } a.g.gain.setTargetAtTime(v, t, .7); } }
  world?.link?.({ audio: api }); return api;
}
