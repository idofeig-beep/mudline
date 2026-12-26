// The first map: misty swamp islands. Its land is shaped in map.js, its houses and plants are placed in layout.js.
export const SWAMP = {
  id: 'swamp', hidden: true, name: 'Swamp Islands', dir: 'world', text: 'Misty islands, deep channels and long bridges. Room for ships.', load: 'Loading the swamp',
  outposts: [['port', 'Port Veld', 206, 446, 30], ['ridge', 'Signal Ridge', -484, -438, 26], ['meadow', 'Long Meadow', -452, 304, 28], ['chapel', 'Drowned Chapel', 20, 26, 24], ['harrow', 'Harrow Wood', 345, -490, 26], ['kilo', 'Firebase Kilo', 572, -92, 30]],
  homes: { 1: ['meadow', 'harrow'], 2: ['meadow', 'harrow', 'port'], 3: ['meadow', 'harrow', 'port', 'kilo'] },
  hq: { x: 590, z: -128, hp: 9000 }, shore: ['port', 'chapel', 'harrow', 'kilo'],
  quays: [{ x0: 122, x1: 191, z0: 388, z1: 524, y: 2.2, wall: 'x0' }],
};
