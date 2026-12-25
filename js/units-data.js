// units-data.js: what the player can place. Text here is shown in the interface.
import { CARDS as ALN } from './data-aliens.js';
import { CARDS as MED } from './data-medieval.js';
import { CARDS as WST } from './data-wasteland.js';
export const TEAMS = [
  { id: 'blue', name: 'Blue', color: '#2f69b8' },
  { id: 'red', name: 'Red', color: '#b3281f' },
  { id: 'green', name: 'Green', color: '#3f9a3c' },
  { id: 'yellow', name: 'Yellow', color: '#c79a1c' },
  { id: 'purple', name: 'Purple', color: '#7d45b0' },
  { id: 'orange', name: 'Orange', color: '#c4571a' },
];
// domain: foot | wheel | track | amphib | heli | jet | drone | ship | boat | sub  ·  radius: footprint in metres
export const UNITS = [
  // ---- infantry
  { id: 'rifleman', name: 'Rifleman', cat: 'infantry', domain: 'foot', radius: .5, blurb: 'Moves from cover to cover, throws grenades and captures outposts.', good: ['Infantry', 'Outposts'], bad: ['Tanks', 'Helicopters'] },
  { id: 'gunner', name: 'Machine Gunner', cat: 'infantry', domain: 'foot', radius: .5, blurb: 'Lies down and pins enemies with long bursts so others can flank.', good: ['Infantry', 'Open ground'], bad: ['Snipers', 'Tanks'] },
  { id: 'sniper', name: 'Sniper', cat: 'infantry', domain: 'foot', radius: .5, blurb: 'Hides in a ghillie suit, kills from very far away, then changes position.', good: ['Infantry', 'Vehicle crews'], bad: ['Close combat', 'Artillery'] },
  { id: 'antitank', name: 'RPG Soldier', cat: 'infantry', domain: 'foot', radius: .5, blurb: 'Stalks armour and fires rockets into its weak side or rear.', good: ['Tanks', 'Trucks', 'Boats'], bad: ['Infantry', 'Aircraft'] },
  { id: 'antiair', name: 'Anti-Air Soldier', cat: 'infantry', domain: 'foot', radius: .5, blurb: 'Locks on to aircraft and fires a heat-seeking missile from the shoulder.', good: ['Helicopters', 'Jets', 'Drones'], bad: ['Infantry', 'Tanks'] },
  { id: 'medic', name: 'Medic', cat: 'infantry', domain: 'foot', radius: .5, blurb: 'Heals everyone around him and quickly gets the wounded back on their feet, behind smoke if he has to.', good: ['Keeping squads alive'], bad: ['Everything alone'] },
  { id: 'engineer', name: 'Combat Engineer', cat: 'infantry', domain: 'foot', radius: .5, blurb: 'Rebuilds broken bridges, repairs vehicles, takes flags three times as fast, lays mines and throws satchel charges at tanks.', good: ['Flags', 'Bridges', 'Tanks up close'], bad: ['Machine guns'] },
  { id: 'mortar', name: 'Mortar', cat: 'infantry', domain: 'foot', radius: .8, blurb: 'Sets up a mortar and drops bombs behind hills and walls where friends see enemies.', good: ['Hidden infantry', 'Groups'], bad: ['Close combat', 'Fast vehicles'] },
  // ---- armour
  { id: 'abrams', name: 'Abrams Tank', cat: 'armor', domain: 'track', radius: 4.2, blurb: 'Main battle tank: fires on the move and keeps its thick front to the enemy.', good: ['Tanks', 'Vehicles', 'Buildings'], bad: ['RPG ambush', 'Attack helicopters', 'A-10'] },
  { id: 'merkava', name: 'Merkava Heavy Tank', cat: 'armor', domain: 'track', radius: 4.6, blurb: 'Slow heavy tank whose active defence shoots down incoming rockets and missiles.', good: ['Rockets', 'Missiles', 'Tanks'], bad: ['Bombs', 'Mines', 'Artillery'] },
  { id: 't90', name: 'T-90 Tank', cat: 'armor', domain: 'track', radius: 4.1, blurb: 'Low, fast tank that crosses deep water and can fire a guided missile through its gun.', good: ['Tanks', 'Low helicopters'], bad: ['Side hits', 'A-10'] },
  { id: 'btr', name: 'BTR Troop Carrier', cat: 'armor', domain: 'amphib', radius: 4, blurb: 'Swims across water, brings four riflemen and covers them with an autocannon.', good: ['Infantry', 'Light vehicles'], bad: ['Tanks', 'RPGs'] },
  { id: 'cv90', name: 'CV90 Fighting Vehicle', cat: 'armor', domain: 'track', radius: 3.6, blurb: 'Tracked carrier that swims, with a hard-hitting 40 mm gun and four riflemen inside.', good: ['Infantry', 'Light vehicles', 'Helicopters'], bad: ['Tanks', 'RPGs'] },
  { id: 'matv', name: 'Scout M-ATV', cat: 'armor', domain: 'wheel', radius: 3.2, blurb: 'Fast scout truck: finds enemies, reports them to everyone, shoots and drives off.', good: ['Scouting', 'Infantry'], bad: ['Tanks', 'RPGs', 'Mines'] },
  // ---- support
  { id: 'gepard', name: 'Gepard Flak Tank', cat: 'support', domain: 'track', radius: 3.9, blurb: 'Radar and twin 35 mm guns shred anything that flies low.', good: ['Helicopters', 'Drones', 'Infantry'], bad: ['Tanks', 'High jets'] },
  { id: 'sam', name: 'SAM Launcher', cat: 'support', domain: 'wheel', radius: 3.4, blurb: 'Fires fast radar-guided missiles at aircraft far away.', good: ['Jets', 'Bombers', 'Helicopters'], bad: ['Any ground attack'] },
  { id: 'howitzer', name: 'M109 Howitzer', cat: 'support', domain: 'track', radius: 3.8, blurb: 'Lobs heavy 155 mm shells over the whole map when someone spots a target.', good: ['Static groups', 'Buildings', 'Ships'], bad: ['Close combat', 'Aircraft'] },
  { id: 'himars', name: 'HIMARS Rockets', cat: 'support', domain: 'wheel', radius: 4, blurb: 'Empties six guided rockets in seconds, then moves before anyone answers.', good: ['Groups', 'Artillery', 'Air defence'], bad: ['Close combat', 'Long reload'] },
  // ---- air
  { id: 'apache', name: 'Apache', cat: 'air', domain: 'heli', radius: 7.5, blurb: 'Pops up from behind the trees, fires guided missiles, and ducks away again.', good: ['Tanks', 'Vehicles', 'Boats'], bad: ['Flak', 'Shoulder missiles', 'Fighters'] },
  { id: 'hind', name: 'Mi-24 Hind', cat: 'air', domain: 'heli', radius: 9, blurb: 'Flying tank: rocket runs with a heavy gun, and it lands four soldiers.', good: ['Infantry', 'Light vehicles'], bad: ['Fighters', 'SAM', 'Flak'] },
  { id: 'blackhawk', name: 'Black Hawk', cat: 'air', domain: 'heli', radius: 8.5, blurb: 'Flies a squad in, lands it near the fight, and covers it with door guns.', good: ['Fast landings', 'Outposts'], bad: ['Flak', 'Shoulder missiles'] },
  { id: 'chinook', name: 'Chinook', cat: 'air', domain: 'heli', radius: 12, blurb: 'Huge transport that lands eight soldiers with a machine gunner, medic and RPG.', good: ['Big landings'], bad: ['Everything that hits aircraft'] },
  { id: 'f22', name: 'F-22 Fighter', cat: 'air', domain: 'jet', radius: 9, blurb: 'Hunts aircraft: turns hard, dodges missiles with flares and wins dogfights.', good: ['Jets', 'Helicopters', 'Drones'], bad: ['SAM', 'Destroyer'] },
  { id: 'su35', name: 'Su-35 Strike Jet', cat: 'air', domain: 'jet', radius: 10, blurb: 'Fast bomber that drops heavy bombs and can still defend itself in the air.', good: ['Buildings', 'Groups', 'Ships'], bad: ['F-22', 'SAM'] },
  { id: 'a10', name: 'A-10 Warthog', cat: 'air', domain: 'jet', radius: 9, blurb: 'Dives low and saws through tanks with its giant 30 mm gun.', good: ['Tanks', 'Vehicles', 'Boats'], bad: ['Fighters', 'SAM', 'Flak'] },
  { id: 'reaper', name: 'MQ-9 Reaper', cat: 'air', domain: 'jet', radius: 10, blurb: 'Quiet drone that circles high, spots for the artillery and drops missiles.', good: ['Vehicles', 'Spotting'], bad: ['Fighters', 'SAM'] },
  { id: 'fpv', name: 'FPV Drone', cat: 'air', domain: 'drone', radius: .5, blurb: 'Small racing drone with a warhead that dives into the weak spot of a vehicle.', good: ['Vehicles', 'Artillery'], bad: ['Flak', 'Rifle fire'] },
  // ---- near future (cat 'future' is only the card section; what a unit is comes from defs.js)
  { id: 'lancer', name: 'Lancer', cat: 'future', domain: 'foot', radius: .6, blurb: 'Heavy infantry in powered armour. Carries a machine rifle no ordinary soldier could lift and walks on where others take cover.', good: ['Infantry', 'Light vehicles', 'Holding ground'], bad: ['Tanks', 'Artillery', 'Snipers'] },
  { id: 'aegis', name: 'Aegis', cat: 'future', domain: 'foot', radius: .7, blurb: 'Carries an energy wall. On the march he walks in front with it; under fire he kneels and opens it wide enough for the whole squad to fight behind.', good: ['Leading an attack', 'Holding open ground', 'Snipers'], bad: ['Flanks', 'Tank guns', 'Grenades'] },
  { id: 'phantom', name: 'Phantom', cat: 'future', domain: 'foot', radius: .5, blurb: 'Nearly invisible until close. Sneaks up from behind, plants charges on vehicles and marks targets for everyone.', good: ['Parked tanks', 'Artillery', 'Scouting'], bad: ['Fast vehicles', 'Open fights'] },
  { id: 'hound', name: 'Hound', cat: 'future', domain: 'foot', radius: 1.6, air: 0, blurb: 'Four-legged gun robot. Trots ahead of the infantry, checks the corners, then crouches and fires its machine gun and small rockets.', good: ['Infantry', 'Trucks', 'Scouting'], bad: ['Tanks', 'Autocannons'] },
  { id: 'glider', name: 'Glider Tank', cat: 'future', domain: 'amphib', radius: 4.2, blurb: 'Floats over land and water and slides sideways while its laser cuts. The laser runs hot and must cool down.', good: ['Vehicles', 'Boats', 'Helicopters'], bad: ['Tank guns', 'Smoke and rain'] },
  { id: 'strider', name: 'Strider', cat: 'future', domain: 'foot', radius: 4.4, blurb: 'Walks over walls and through rivers on four legs, looks over the roofs and fires twin rail guns.', good: ['Tanks', 'Vehicles', 'Rough ground'], bad: ['Attack helicopters', 'A-10', 'Soldiers up close'] },
  { id: 'juggernaut', name: 'Juggernaut', cat: 'future', domain: 'foot', radius: 3, blurb: 'War machine on two legs. The heavy guns on its arms fight one enemy while the four on its shoulders deal with another. Never falls back.', good: ['Infantry', 'Vehicles', 'Taking flags'], bad: ['Tanks', 'Strider', 'Missiles'] },
  { id: 'sentinel', name: 'Sentinel', cat: 'future', domain: 'foot', radius: 2.6, blurb: 'Walks ahead of the troops, burns rockets and shells out of the air and throws up a very strong wall of hexagon panels that turns towards the enemy. It takes a lot of fire before it breaks, piece by piece.', good: ['Missiles', 'Artillery', 'Drones'], bad: ['Attacks from behind', 'Many tanks at once'] },
  { id: 'manta', name: 'Manta', cat: 'future', domain: 'jet', radius: 8, air: 1, blurb: 'Heavy stealth strike craft with lift fans. Comes in high and quiet, is spotted late, puts guided bombs on one target and is gone.', good: ['Tanks', 'Artillery', 'Ships'], bad: ['Fighters', 'SAM'] },
  { id: 'halo', name: 'Halo Carrier', cat: 'future', domain: 'heli', radius: 10, air: 1, blurb: 'Great slow ring that hangs over the troops, repairs them with beams and fires a lance from above. It keeps sending out drones: some repair the ring and other aircraft, some carry a rifle, some blow themselves up.', good: ['Long battles', 'Groups', 'Repairs'], bad: ['SAM', 'Fighters', 'Destroyer'] },
  { id: 'citadel', name: 'Citadel', cat: 'future', domain: 'foot', radius: 15, blurb: 'A walking fortress. It crushes whatever it steps on, never stops shooting, burns with four lasers and fires two orbs that blow up everything around them. It can fold into a tank or fly. Legs, arms and lasers can be shot off.', good: ['Everything on the ground', 'Taking flags', 'Sieges'], bad: ['Bombs', 'A-10', 'Many tanks at once'] },
  // ---- naval
  { id: 'destroyer', name: 'Destroyer', cat: 'naval', domain: 'ship', radius: 26, blurb: 'Big gun for the shore, missiles for aircraft and a rapid gun that stops rockets.', good: ['Aircraft', 'Boats', 'Coast'], bad: ['Submarine', 'Bombs'] },
  { id: 'submarine', name: 'Submarine', cat: 'naval', domain: 'sub', radius: 15, blurb: 'Dives, sneaks up with only the periscope showing, and fires torpedoes.', good: ['Destroyer', 'Ships'], bad: ['Gunboats', 'Helicopters'] },
  { id: 'gunboat', name: 'Gunboat', cat: 'naval', domain: 'boat', radius: 9, blurb: 'Quick boat with a 76 mm gun and depth charges for hunting submarines.', good: ['Submarine', 'Boats', 'Shore'], bad: ['Destroyer', 'Attack helicopters'] },
  { id: 'rhib', name: 'Assault Boat', cat: 'naval', domain: 'boat', radius: 3.4, blurb: 'Rubber speedboat that rushes four soldiers onto an enemy beach.', good: ['Landings', 'Speed'], bad: ['Any heavy gun'] },
];
UNITS.push(...ALN, ...WST, ...MED);
/** the card sections that are not part of a present-day army */
export const GROUPS = ['future', 'aliens', 'wasteland', 'medieval'];
export const UNIT = Object.fromEntries(UNITS.map(u => [u.id, u]));
