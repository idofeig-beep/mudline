// The Great Swamp: the swamp islands with nine more of them all around, 2.6 km from shore to shore. Baked by tools/build/gen_big.py. One of four.
import { SWAMP } from './map-swamp.js';
const PI = Math.PI;
export const BIGSWAMP = {
  ...SWAMP, hidden: false, id: 'bigswamp', name: 'Great Swamp', dir: 'bigswamp', size: 3072, packed: true, own: ['height.pack', 'map.json', 'mask_a.png', 'mask_b.png'],
  text: 'The swamp, almost three times as large: 15 islands and 15 flags. For long wars.', load: 'Loading the great swamp',
  outposts: [...SWAMP.outposts, ['eagle', 'Eagle Rock', -1000, -890, 28], ['mill', 'Old Mill', 300, -960, 28], ['timber', 'Timber Camp', 1020, -770, 28], ['depot', 'Fuel Depot', 1040, 220, 30], ['eel', 'Eel Harbour', 820, 950, 30], ['battery', 'South Battery', 330, 1120, 28], ['reed', 'Sunken Village', -205, 1000, 26], ['field', 'Marsh Airfield', -900, 860, 32], ['abbey', 'Abbey Hill', -1060, -30, 28]],
  homes: { 1: ['field', 'mill'], 2: ['field', 'mill', 'eel'], 3: ['field', 'mill', 'eel', 'eagle'] },
  shore: [...SWAMP.shore, 'eel', 'depot', 'field'],
  level: [[-1000, -890, 56], [300, -960, 60], [1020, -770, 60], [1040, 220, 74], [820, 950, 74], [330, 1120, 60], [-205, 1000, 50, 0], [-900, 860, 80], [-1060, -30, 58], [-1060, 930, 80], [-980, 895, 80], [-820, 826, 70]],
  piers: [[462, 505, 1, 1], [-20, 96, 1, 0], [-420, 520, 1, 0], [860, 1000, 1, 1], [790, 1010, 1, 0], [1000, 1040, 1, 1], [1090, 540, 1, 0]],
  houses: [
    // Eagle Rock: the big listening post on the mountain
    ['radar', -1012, -912, .3], ['radar', -976, -916, -.5], ['office', -1034, -884, 1.5], ['bunker', -968, -874, -.9], ['bunker', -1010, -858, .1], ['tower', -958, -896, 0], ['cabin', -1030, -856, 2.4],
    // Old Mill
    ['barn', 284, -986, 1.2], ['house2', 326, -978, -.5], ['house', 330, -944, -1.4], ['ruin', 274, -944, 1.7], ['cabin', 302, -926, 3], ['cabin', 268, -968, 1.5], ['house', 296, -1010, .1],
    // Timber Camp
    ['barn', 1046, -790, .4], ['warehouse', 1000, -802, 1.3], ['cabin', 1052, -756, -1.7], ['cabin', 1044, -738, -2.3], ['cabin', 990, -752, 1.6], ['tower', 984, -776, 0], ['house', 1020, -728, 3.1],
    // Fuel Depot
    ['warehouse', 1012, 250, 0], ['warehouse', 1076, 196, PI / 2], ['office', 1038, 180, 0], ['bunker', 1000, 206, 1.4], ['tower', 1082, 244, 0], ['house2', 1006, 180, .4],
    // Eel Harbour
    ['house2', 800, 922, .5], ['house', 836, 918, -.3], ['house', 862, 940, -1.5], ['ruin', 786, 950, 1.6], ['house', 798, 980, 2.6], ['cabin', 830, 990, 3.1], ['cabin', 858, 978, -2.5], ['chapel', 850, 896, .1], ['warehouse', 760, 916, 1.1], ['ruin', 876, 910, -.8], ['house2', 772, 976, 1.9],
    // South Battery: bunkers that look out to sea
    ['bunker', 312, 1146, 0], ['bunker', 340, 1150, 0], ['bunker', 366, 1140, .4], ['bunker', 300, 1104, -1.4], ['office', 338, 1090, 0], ['tower', 362, 1106, 0], ['cabin', 310, 1086, .4],
    // Sunken Village
    ['house', -224, 984, .6], ['ruin', -186, 980, -.7], ['cabin', -230, 1012, 1.8], ['ruin', -196, 1024, 2.9], ['cabin', -176, 1004, -1.6],
    // Marsh Airfield
    ['warehouse', -884, 896, 2.76], ['warehouse', -852, 882, 2.76], ['warehouse', -916, 910, 2.76], ['office', -880, 820, .4], ['tower', -900, 826, .4], ['radar', -848, 802, .4], ['bunker', -932, 846, -1.2], ['bunker', -760, 780, .8], ['bunker', -1130, 936, -1.9], ['house2', -826, 906, 2.8],
    // Abbey Hill
    ['chapel', -1076, -48, 1.2], ['house2', -1040, -56, -.4], ['ruin', -1084, -12, 1.8], ['house', -1044, -4, 3], ['ruin', -1032, -28, -1.5],
  ],
  /** everything small around the new camps, placed with the helpers of layout.js */
  more({ map, r, R, P, line, ring, clear, roadNear, stumps, logs, put }) {
    const nests = L => { for (const [x, z, a] of L) ring('sandbag', x, z, 2.2, a - 1.45, a + 1.45, 1.35, .05); }, heap = (x, z, n, k = .6) => { for (let i = 0; i < n; i++) P(r() < k ? 'crate' : 'barrel', x + R(-2.2, 2.2), z + R(-2.2, 2.2), R(0, 6), { q: .7, c: r() < .5 ? 0 : 1 }); }, box = (x, z, yaw, n = 1) => { for (let i = 0; i < n; i++) P('container', x, z, yaw + (i ? R(-.05, .05) : 0), { q: 3.7, c: r() * 4 | 0, lift: i * 2.6 }); };
    // Eagle Rock
    P('mast', -990, -922, .4, { q: 3 }); P('mast', -1024, -900, 1.4, { q: 3 }); P('dish', -996, -900, .8, { q: 2.6 }); P('dish', -960, -912, 2.1, { q: 2.6 }); nests([[-984, -866, .3], [-1026, -872, -.7], [-972, -890, 1.5], [-1004, -876, 0]]); heap(-1020, -884, 6); box(-988, -882, .5); line('hesco', -1040, -866, -1040, -840, 1.25, .04); line('hesco', -962, -862, -946, -876, 1.25, .04);
    // Old Mill
    line('stonewall', 262, -1000, 262, -930, 2, .15, .1); line('stonewall', 340, -1000, 346, -950, 2, .2, .1); line('fence', 280, -920, 318, -912, 2.4, .1); nests([[290, -950, -.9], [318, -960, 1.4], [306, -978, 3]]); heap(312, -992, 6); for (let i = 0; i < 6; i++) P('hay', 270 + R(-5, 5), -990 + R(-5, 5), R(0, 6), { q: 1.4 });
    // Timber Camp: a clearing full of stumps
    for (let i = 0; i < 90; i++) { const a = r() * 6.28, d = R(24, 84), x = 1020 + Math.sin(a) * d, z = -770 + Math.cos(a) * d; if (!roadNear(x, z, 3) && clear(x, z, 1.4) && map.height(x, z) > .8) { stumps.push({ x, z, s: R(.7, 1.3), yaw: R(0, 6.28) }); put(x, z, 2.6); } }
    for (const [x, z, a] of [[1034, -806, .5], [1036, -802.5, .52], [1004, -734, 1.6], [1000.5, -734, 1.62], [976, -792, .1]]) { logs.push({ x, z, s: 1.1, yaw: a, t: 0 }); put(x, z, 2.4); } nests([[1008, -760, -1.2], [1034, -766, 1.4], [1016, -786, 3]]); heap(1040, -774, 7); box(984, -760, .2); line('fence', 972, -740, 1004, -716, 2.4, .1);
    // Fuel Depot: tanks in two rows, drums, containers
    for (const [x, z] of [[1050, 262], [1064, 262], [1050, 276], [1064, 276], [1078, 269], [1020, 292], [1034, 292]]) P('tank_fuel', x, z, R(0, 3), { q: 6 }); for (const [x, z, n] of [[1030, 236, 8], [1062, 226, 7], [1020, 214, 6]]) for (let i = 0; i < n; i++) P('barrel', x + (i % 3) * .72, z + (i / 3 | 0) * .72, R(0, 6), { q: .5, c: r() < .6 ? 0 : 1 });
    box(1056, 206, .1, 2); box(1056, 210, .1); box(996, 226, 1.5, 2); box(1090, 222, .8); line('hesco', 990, 172, 1050, 164, 1.25, .04); line('hesco', 1098, 190, 1102, 240, 1.25, .04); line('hesco', 986, 190, 986, 262, 1.25, .05); nests([[1026, 204, -2.4], [1058, 232, 1.2], [1040, 244, 0], [1002, 222, -1.5]]); line('barrier', 1046, 192, 1064, 214, 3.6, .1, .15);
    // Eel Harbour
    line('fence', 806, 936, 826, 930, 2.4, .12); line('fence', 850, 954, 872, 958, 2.4, .12); line('stonewall', 832, 884, 872, 882, 2, .15, .1); line('stonewall', 768, 938, 776, 960, 2, .15, .1); for (let i = 0; i < 9; i++) P('grave', 862 + (i % 3) * 2.6 + R(-.3, .3), 890 + (i / 3 | 0) * 2.8, .1 + R(-.15, .15), { q: .6 });
    for (const [x, z, a] of [[812, 1000, .5], [846, 1006, 2.2], [874, 990, 1.1], [790, 996, .2]]) P('rowboat', x, z, a, { q: 1.8 }); nests([[806, 950, -1.5], [836, 956, 1.6], [820, 934, 3], [822, 970, 0]]); heap(764, 934, 8); heap(842, 970, 6); box(748, 934, .6, 2); box(744, 908, 2.2);
    // South Battery
    line('hesco', 292, 1158, 384, 1160, 1.25, .05); line('hesco', 388, 1150, 390, 1112, 1.25, .05); line('sandbag', 316, 1134, 356, 1136, 1.35, .15); nests([[322, 1108, -2.6], [346, 1116, 1.3], [326, 1132, 0]]); heap(350, 1104, 8, .8); box(300, 1122, .2); P('mast', 326, 1080, .2, { q: 3 });
    // Sunken Village
    line('fence', -236, 996, -216, 1022, 2.4, .2); line('fence', -196, 976, -176, 990, 2.4, .2); for (const [x, z, a] of [[-214, 1022, .7], [-180, 1018, 2.4], [-238, 990, 1.2]]) P('rowboat', x, z, a, { q: 1.8 }); nests([[-216, 996, -1.4], [-192, 994, 1.4], [-206, 1012, .1]]); heap(-198, 986, 5);
    // Marsh Airfield: hangars, fuel, and oil drums along both edges of the grass runway
    { const ax = -1130, az = 960, bx = -760, bz = 800, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L; for (let d = 6; d < L; d += 33) for (const s of [-19, 19]) P('barrel', ax + ux * d - uz * s, az + uz * d + ux * s, R(0, 6), { q: .5, c: 0 }); }
    P('tank_fuel', -836, 866, 0, { q: 6 }); P('tank_fuel', -824, 872, 1, { q: 6 }); box(-934, 900, .4, 2); box(-938, 896, .4); box(-824, 890, 1.1); P('dish', -830, 794, .9, { q: 2.6 }); P('mast', -858, 818, .9, { q: 3 }); heap(-900, 884, 8); heap(-868, 868, 7); nests([[-914, 850, -1.8], [-880, 872, 1], [-1118, 926, -2.4], [-776, 786, 1.4]]);
    line('hesco', -948, 838, -920, 822, 1.25, .04); line('hesco', -872, 796, -838, 782, 1.25, .04); for (let i = 0; i < 16; i++) { const x = R(-1200, -640), z = R(700, 1060); if (!roadNear(x, z, 5) && map.height(x, z) > 1.4 && clear(x, z, 2)) P('hay', x, z, R(0, 6), { q: 1.4 }); }
    // Abbey Hill
    line('stonewall', -1096, -66, -1050, -76, 2, .12, .1); line('stonewall', -1098, -60, -1102, 0, 2, .16, .1); line('stonewall', -1096, 8, -1052, 16, 2, .14, .1); line('stonewall', -1024, -50, -1018, -40, 2, .2, .1); for (let i = 0; i < 15; i++) P('grave', -1090 + (i % 5) * 2.7 + R(-.3, .3), -34 + (i / 5 | 0) * 2.9 + R(-.3, .3), 1.2 + R(-.15, .15), { q: .6 }); nests([[-1062, -10, .1], [-1040, -40, 1.8], [-1072, -26, -1.5]]); heap(-1050, -14, 5);
    // guard posts at the new bridges, burnt-out wrecks along the roads
    for (const b of map.info.bridges.slice(5)) { const L = Math.hypot(b.bx - b.ax, b.bz - b.az), ux = (b.bx - b.ax) / L, uz = (b.bz - b.az) / L; for (const [x, z, s] of [[b.ax, b.az, -1], [b.bx, b.bz, 1]]) { const px = x + ux * s * 12 - uz * 9, pz = z + uz * s * 12 + ux * 9; if (map.height(px, pz) > .7) ring('sandbag', px, pz, 2.1, Math.atan2(-ux * s, -uz * s) - 1.2, Math.atan2(-ux * s, -uz * s) + 1.2, 1.35, .1); const qx = x + ux * s * 17 + uz * 8, qz = z + uz * s * 17 - ux * 8; if (map.height(qx, qz) > .7) { P('barrier', qx, qz, R(0, 3), { q: 2 }); P('barrier', qx + 2.6, qz - 2.2, R(0, 3), { q: 2 }); } } }
    for (const [x, z] of [[-930, -790], [420, -870], [880, -680], [960, 160], [720, 860], [560, 1090], [-790, 760], [-680, 900], [-340, 850], [-960, -6], [1020, 420]]) if (clear(x + 9, z + 7, 4)) P('wreck', x + 9, z + 7, R(0, 6), { q: 4 });
  },
  /** hedges on the new farmland */
  hedges: [[-1220, 760, -1080, 740], [-1080, 740, -960, 760], [-1180, 1040, -1000, 1060], [-960, 1020, -820, 1000], [-780, 940, -660, 960], [-1020, 680, -860, 690], [700, 800, 800, 780], [900, 860, 1040, 840], [900, 1060, 1060, 1080], [960, 980, 1120, 960], [700, 980, 760, 1010], [-1140, 110, -1000, 90], [980, 480, 1060, 470]],
};
