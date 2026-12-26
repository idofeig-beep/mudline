// Interface: menu pages, unit dock, hover bubbles, placing, selecting, time controls, saving and continuing a war.
import { count as tally } from './count.js';
import { stat } from './stats.js';
import { touch } from './gate.js';
import { startTouch } from './touch.js';
import { createMusic } from './music.js';
import { createFilm } from './film.js';
import { createScenes } from './scenes.js';
import { createChaos } from './chaos.js';
import { MAP, MAPS, MAPLIST, EXTRA } from './maps.js';
import { UNITS, TEAMS } from './units-data.js';
import { createOver } from './over.js';
import { createControl } from './control.js';
import { createPlay } from './play.js';
import { createLobby } from './lobby.js';
import { giveGroup, freeUnits } from './groups.js';

export function createUI({ beacons, R, world, fx, audio, cam, war, time, store, THREE, core = {} }) {
  const $ = i => document.getElementById(i), B = document.body.classList, cv = $('view');
  const CATS = [['infantry', 'Infantry'], ['armor', 'Armor'], ['support', 'Support'], ['air', 'Air'], ['naval', 'Naval'], ['future', 'Future'], ['aliens', 'Aliens'], ['wasteland', 'Wasteland']];
  const LOOKS = [['golden', 'Golden hour'], ['day', 'Midday'], ['storm', 'Storm'], ['night', 'Night']];
  const D = Object.fromEntries(UNITS.map(u => [u.id, u])), T = Object.fromEntries(TEAMS.map(t => [t.id, t]));
  let team = TEAMS[0].id, cat = 'infantry', pick = null, count = 1, yaw = 0, ghost = null, ghostKey = '', sel = null, hov = null, look = 'golden', slow = false, paused = false, cine = false, started = false;
  let mkOn = store.get('mk', '1') === '1', hpOn = store.get('hp', '1') === '1';
  const log = [];            // everything the player placed, in order: used by undo and restart
  const mouse = { x: 0, y: 0, in: false, down: null }, ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = new THREE.Vector3();
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
  let as = null, net = null; /* as: a friend whose order is being carried out right now */ let msgT; const say = m => { if (as) return net.say(as, m); $('msg').textContent = m; $('msg').classList.add('on'); clearTimeout(msgT); msgT = setTimeout(() => $('msg').classList.remove('on'), 2200); };
  const tick = (k = 1) => !as && audio.ui?.(k > 1 ? 'press' : 'hover');

  /* ---- the bubble: springs up over whatever the mouse touches ---- */
  const bub = $('bub'); let bubOn = null;
  function bubble(el, html, under) {
    if (!el) { bubOn = null; bub.classList.remove('on'); return; }
    if (bubOn !== el) { bubOn = el; bub.innerHTML = html; tick(); }
    const r = el.getBoundingClientRect(), w = bub.offsetWidth, h = bub.offsetHeight, x = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2));
    bub.classList.toggle('under', !!under); bub.style.setProperty('--ox', r.left + r.width / 2 - x + 'px'); bub.style.left = x + 'px'; bub.style.top = (under ? r.bottom + 14 : r.top - h - 14) + 'px'; bub.classList.add('on');
  }
  const unitHtml = u => `<img class="big" alt="" src="${thumbs[u.id] || 'data:,'}"><h3>${esc(u.name)}</h3><p>${esc(u.blurb)}</p><dl>${u.good?.length ? `<dt>Beats</dt><dd>${esc(u.good.join(', '))}</dd>` : ''}${u.bad?.length ? `<dt>Fears</dt><dd>${esc(u.bad.join(', '))}</dd>` : ''}</dl>`;
  for (const [id, sel_] of [['bar', 'button[data-tip]'], ['teams', 'button'], ['tally', 'button'], ['orders', 'button[data-tip]']]) {
    $(id).addEventListener('pointerover', e => { const b = e.target.closest(sel_); if (b) bubble(b, `<h3>${esc(b.dataset.tip)}${b.dataset.key ? `<kbd>${b.dataset.key}</kbd>` : ''}</h3>${b.dataset.note ? `<p>${b.dataset.note}</p>` : ''}`, id !== 'teams' && id !== 'orders'); });
    $(id).addEventListener('pointerleave', () => bubble(null));
  }

  /* ---- dock ---- */
  $('teams').innerHTML = TEAMS.map((t, i) => `<button role="radio" data-t="${t.id}" data-tip="${t.name} team" data-key="${i + 1}" style="--c:${t.color}" aria-label="${t.name} team"></button>`).join('');
  $('cats').innerHTML = CATS.map(c => `<button class="liq" data-c="${c[0]}">${c[1]}</button>`).join('');
  const thumbs = {}; for (const u of UNITS) Promise.resolve(war.thumb(u.id)).then(s => { thumbs[u.id] = s; const im = document.querySelector(`.card[data-u="${u.id}"] img`); if (im) im.src = s; }).catch(() => {});
  function cards() { if (play?.cards(cat)) return marks(); $('cards').innerHTML = UNITS.filter(u => u.cat === cat).map(u => `<button class="card liq" data-u="${u.id}"><img alt="" draggable="false" src="${thumbs[u.id] || 'data:,'}"><b>${esc(u.name)}</b>${paid() ? `<em>$${play.game.price(u.id)}</em>` : ''}</button>`).join(''); marks(); }
  function marks() {
    document.documentElement.style.setProperty('--team', T[team].color);
    for (const b of $('teams').children) { b.classList.toggle('on', b.dataset.t === team); b.setAttribute('aria-checked', b.dataset.t === team); }
    for (const b of $('cats').children) b.classList.toggle('on', b.dataset.c === cat);
    for (const b of $('cards').children) b.classList.toggle('on', b.dataset.u === pick);
    for (const b of $('count').querySelectorAll('button')) b.classList.toggle('on', +b.dataset.n === count);
  }
  const paid = () => play?.game && !play.game.watch ? play.game : null; // a match in which this player buys units. Whoever only watches may do as in the sandbox
  const music = createMusic(audio); let film = null, scenes = null, play = null, ctl = null; // the paid modes and the hands on a unit's controls
  function choose(id) { pick = pick === id ? null : id; cam.leftLook = !pick; if (pick) { select(null); if (D[pick]) war.preload([pick]); setCine(false); } marks(); dropGhost(); }
  function setTeam(t) { team = t; marks(); dropGhost(); botMark(); }
  const me = () => paid() ? play.game.me : null, mineS = s => !paid() || (s.own || play.game.team) === play.game.me; // whose units and squads are these
  $('teams').onclick = e => { const b = e.target.closest('button'); if (b) { setTeam(b.dataset.t); tick(2); } };
  $('cats').onclick = e => { const b = e.target.closest('button'); if (b) { cat = b.dataset.c; cards(); tick(2); warmUp(cat); } };
  // models of the special groups are big: their files are fetched as soon as somebody opens the group
  const warmed = new Set(); function warmUp(c) { if (!['aliens', 'wasteland'].includes(c) || warmed.has(c)) return; warmed.add(c); (async () => { const seen = new Set(['husk', 'longeye', 'purger', 'warden']); for (const u of UNITS) if (u.cat === c) try { const f = u.id; if (seen.has(f)) continue; seen.add(f); await (await fetch(new URL(`../assets/units/${f}.bin`, import.meta.url), { priority: 'low' })).arrayBuffer(); } catch { } })(); }
  $('cats').addEventListener('pointerover', e => { if (e.target.closest('button')) tick(); });
  $('cards').onclick = e => { const b = e.target.closest('.card'); if (!b) return; if (b.dataset.up) return play.buyUp(b.dataset.up); if (!b.dataset.u.startsWith('call:') && paid() && play.game.money[me()] < play.game.price(b.dataset.u) && pick !== b.dataset.u) play.poor(); choose(b.dataset.u); tick(2); };
  $('cards').addEventListener('pointermove', e => { // cards swell towards the mouse
    for (const c of $('cards').children) { const r = c.getBoundingClientRect(), d = Math.abs(e.clientX - r.left - r.width / 2); c.style.setProperty('--s', (1 + .26 * Math.exp(-((d / 105) ** 2))).toFixed(3)); }
    const b = e.target.closest('.card'); if (b) bubble(b, play?.tip(b) || unitHtml(D[b.dataset.u]));
  });
  $('cards').addEventListener('pointerleave', () => { for (const c of $('cards').children) c.style.removeProperty('--s'); bubble(null); });
  $('cards').addEventListener('wheel', e => { $('cards').scrollLeft += e.deltaY; e.preventDefault(); }, { passive: false });
  $('count').onclick = e => { const b = e.target.closest('button'); if (b) { count = +b.dataset.n; marks(); dropGhost(); tick(2); } };

  const O = createOver({ $, R, war, cam, T, D, THREE, B, get busy() { return !!play?.game || !!ctl?.unit; }, get mine() { return ctl?.unit; }, extra(g, to, circle, W, H, t) { let on = false; for (const u of war.units) if (u.fallV) { const k = Math.min(1, (u.pos.y - u.gy) / 380), r = 4.5 + 9 * k; g.setLineDash([9, 7]); g.lineWidth = 4; g.strokeStyle = '#15120d99'; circle(u.pos.x, u.gy + .4, u.pos.z, r); g.stroke(); g.lineWidth = 2.5; g.strokeStyle = T[u.team].color; g.stroke(); g.setLineDash([]); on = true; } if (play?.game) on = play.draw(g, to, circle, W, H, t) || on; if (ctl?.unit) on = ctl.draw(g, to, circle) || on; if (net?.on) on = net.tags(g, to) || on; return on; }, get cine() { return cine; }, get sel() { return sel; }, get on() { return mkOn; }, get bars() { return hpOn; } });

  /* ---- placing ---- */
  function dropGhost() { if (ghost) { R.scene.remove(ghost); ghost.userData.dispose?.(); } ghost = null; ghostKey = ''; }
  function ptr() { // where the mouse points on land or water
    v2.set(mouse.x / innerWidth * 2 - 1, 1 - mouse.y / innerHeight * 2); ray.setFromCamera(v2, R.camera);
    const o = ray.ray.origin, d = ray.ray.direction; return world.ray(o.x, o.y, o.z, d.x, d.y, d.z, 3000);
  }
  function spots(id, x, z, n, a) { // a loose formation around the click
    const r = D[id].radius || 2, gap = r < 1 ? 3.4 : r * 2.7, out = [], cols = n === 1 ? 1 : n <= 4 ? 2 : 4;
    for (let i = 0; i < n; i++) { const c = i % cols - (cols - 1) / 2, k = Math.floor(i / cols), j = n > 1 ? gap * .22 : 0;
      const lx = c * gap + (Math.random() - .5) * j, lz = -k * gap + (Math.random() - .5) * j;
      out.push([x + lx * Math.cos(a) + lz * Math.sin(a), z - lx * Math.sin(a) + lz * Math.cos(a)]); }
    return out;
  }
  const queue = []; // big groups enter over several frames so the game never hitches
  function put(id, tm, x, z, a, n = 1, quiet) {
    if (id.startsWith('call:')) return play.useCall(id.slice(5), x, z, a); const G = quiet ? null : paid(); const g = [], air = D[id].cat === 'air' || !!D[id].air; let bad = '';
    if (net?.guest) { const L = []; let left = G ? Math.floor(G.money[G.me] / G.price(id)) : 99; for (const [px, pz] of spots(id, x, z, n, a)) { const c = G ? G.canDeploy(id, px, pz) : war.canPlace(id, px, pz); if (!c.ok) { bad = c.reason; continue; } if (left-- < 1) { bad = 'Not enough money'; play.poor(); break; } L.push([+px.toFixed(2), +pz.toFixed(2), air ? +entry(id, px, pz).toFixed(1) : 0]); } if (!L.length) return say(bad || 'No room there'); net.cmd('drop', [id, tm, +a.toFixed(3), L]); return tick(2); }
    for (const [px, pz] of spots(id, x, z, n, a)) { const c = G ? G.canDeploy(id, px, pz) : war.canPlace(id, px, pz); if (!c.ok) { bad = c.reason; continue; } const cost = G ? G.price(id) : 0; if (G && !G.buy(id)) { bad = 'Not enough money'; play.poor(); break; } queue.push({ cost, w: G?.me, by: as?.id, id, team: tm, x: c.x ?? px, z: c.z ?? pz, yaw: a, y: air ? entry(id, c.x ?? px, c.z ?? pz) : undefined, g, own: !quiet }); g.push(1); }
    if (!g.length && !quiet) say(bad || 'No room there'); else if (air && !quiet) say(g.length > 1 ? `${g.length} × ${D[id].name} in the air` : `${D[id].name} is in the air`); g.length = 0; if (n === 1) flush(1);
  }
  function flush(k) { if (busy) return; while (k-- > 0 && queue.length) { const q = queue.shift(), u = q.save ? war.spawn(q.id, q.team, q.x, q.z, q.yaw) : war.place(q.id, q.team, q.x, q.z, q.yaw, q.y); if (!u) { if (q.cost && play?.game) play.game.money[q.w] += q.cost; continue; } u.cost = q.cost || 0; if (q.w && q.w !== q.team) u.own = q.w; if (q.save) { if (u.enter) u.enter(war.airY(q.id, q.x, q.z)); q.save(u); continue; } if (q.own && !q.by) O.placed(u); /* a saved unit returns to exactly where it stood */ if (q.bot) continue; const r = { id: q.id, team: q.team, x: q.x, z: q.z, yaw: q.yaw, y: q.y, u, group: q.g, cost: q.cost, t: war.time, w: q.w, by: q.by }; q.g.push(r); log.push(r); } }
  let gBusy = false;
  // aircraft come in at a height the player can see from here
  function entry(id, x, z) { const c = R.camera, d = Math.hypot(x - c.position.x, z - c.position.z), up = cam.pitch + c.fov * Math.PI / 360 * .28; return war.airY(id, x, z, c.position.y + Math.tan(Math.min(1.2, up)) * d); }
  async function ghostUpdate() {
    O.pole = null;
    if (!pick || cine || ctl?.unit || B.contains('menu') || !D[pick]) { if (pick && !D[pick]) { const h = mouse.in ? (mouse.down?.at || ptr()) : null; if (h && !mouse.down) yaw = facing(h.x, h.z, team, R.camera); play.aimCall(h, yaw); } return ghost && dropGhost(); }
    const key = pick + team; if (ghostKey !== key && !gBusy) { gBusy = true; const g = await war.ghost(pick, team).catch(() => null); gBusy = false; if (key !== pick + team) return; dropGhost(); ghost = g; ghostKey = key; if (g) R.scene.add(g); }
    if (!ghost) return; const h = mouse.in || mouse.down ? (mouse.down?.at || ptr()) : null; ghost.visible = !!h && !cam.dragging; if (!h) return;
    const c = paid() ? play.game.canDeploy(pick, h.x, h.z) : war.canPlace(pick, h.x, h.z); ghost.position.set(c.x ?? h.x, c.y ?? h.y, c.z ?? h.z); if (!mouse.down) yaw = facing(h.x, h.z, team, R.camera); ghost.rotation.y = yaw; ghost.userData.setOk?.(c.ok); if (war.units.some(u => u.fallV && Math.hypot(u.pos.x - ghost.position.x, u.pos.z - ghost.position.z) < 12)) ghost.visible = false; /* somebody is still falling towards this place */ if (D[pick].cat === 'air' && c.ok) { const gy = Math.max(ghost.position.y, 0); ghost.position.y = entry(pick, ghost.position.x, ghost.position.z); O.pole = { x: ghost.position.x, z: ghost.position.z, y0: gy, y1: ghost.position.y, r: Math.min(12, D[pick].radius || 4) }; }
  }
  /* ---- mouse look: Ctrl lets go of whatever is chosen and ties the mouse to the camera, Ctrl again gives the mouse back. A click then means the middle of the picture ---- */
  const X = e => cam.mouse ? innerWidth / 2 : e.clientX, Y = e => cam.mouse ? innerHeight / 2 : e.clientY, held = () => document.pointerLockElement === cv;
  let again = 0; function hold(retry) { if (held() || !cam.mouse || ctl?.unit) return; clearTimeout(again); try { cv.requestPointerLock?.()?.catch?.(() => { if (retry) again = setTimeout(hold, 1400); }); } catch { } } // Chrome does not count Ctrl as a key that may take the mouse, and refuses for a second after Esc: then the next key or click takes it, and until that the free mouse turns the view, also when it pushes against the edge of the screen
  let ex = 0, ey = 0; const edge = dt => { if (cam.mouse && !held() && mouse.in && !cam.rig && (ex || ey)) cam.turnBy(ex * 750 * dt, ey * 500 * dt); };
  function mouseLook(on) {
    if (on === cam.mouse || on && (!started || B.contains('menu') || ctl?.unit)) return; clearTimeout(again);
    if (on) { if (pick) choose(pick); select(null); bubble(null); cam.steer(true); mouse.x = innerWidth / 2; mouse.y = innerHeight / 2; mouse.in = true; ex = ey = 0; cv.focus({ preventScroll: true }); hold(true); say('The mouse turns the camera. Press Ctrl again to stop'); }
    else { cam.steer(false); mouse.in = false; if (held() && !ctl?.unit) document.exitPointerLock?.(); }
    mouse.down = mouse.right = null; B.toggle('mlook', on); tick(2);
  }
  document.addEventListener('pointerlockchange', () => { if (!held() && cam.mouse) mouseLook(false); });
  let tap = false, ctrl = false, lastK = ''; // a tap of Ctrl alone counts, not Ctrl+Z, Ctrl and the wheel, or the AltGr key
  addEventListener('keydown', e => {
    const c = e.key === 'Control'; if (c) { if (!e.repeat) { ctrl = true; lastK = ''; tap = !e.altKey && !B.contains('menu') && !ctl?.unit && started; } return; } tap = false; lastK = e.code; if (cam.mouse && !e.repeat && e.key !== 'Escape') hold();
    if (e.ctrlKey && started && !B.contains('menu') && /^Key[SDAEF]$/.test(e.code)) e.preventDefault(); // flying off while Ctrl is still down must not open the browser's own windows
  }, true);
  addEventListener('keyup', e => { if (e.key !== 'Control') return; ctrl = false; if (tap) mouseLook(!cam.mouse); tap = false; }, true);
  for (const n of ['pointerdown', 'wheel']) addEventListener(n, () => { tap = false; }, { capture: true, passive: true }); addEventListener('blur', () => { tap = ctrl = false; });
  addEventListener('beforeunload', e => { if (ctrl && !lastK && started && !B.contains('menu')) { ctrl = false; e.preventDefault(); e.returnValue = ''; } }); // Ctrl+W closes the page: ask first in the middle of a battle
  cv.addEventListener('pointermove', e => { ex = e.clientX < 4 ? -1 : e.clientX > innerWidth - 5 ? 1 : 0; ey = e.clientY < 4 ? -1 : e.clientY > innerHeight - 5 ? 1 : 0; mouse.x = X(e); mouse.y = Y(e); mouse.in = true; if (box) { box.x1 = e.clientX; box.y1 = e.clientY; return; }
    const d = mouse.down; if (d?.at && Math.hypot(X(e) - d.x, Y(e) - d.y) > 14) { const h = ptr(); if (h && Math.hypot(h.x - d.at.x, h.z - d.at.z) > 1) { yaw = Math.atan2(h.x - d.at.x, h.z - d.at.z); d.turned = true; } } });
  cv.addEventListener('pointerleave', () => { mouse.in = false; });
  cv.addEventListener('pointerdown', e => { cv.focus({ preventScroll: true }); audio.unlock(); if (cam.mouse) hold(); mouse.x = X(e); mouse.y = Y(e); if (e.button === 0) mouse.down = { x: X(e), y: Y(e), at: pick ? ptr() : null }; if (e.button === 2) { if (e.shiftKey && cam.still() && started && !cine && !ctl?.unit && !play?.game?.watch) { mouse.right = null; if (cam.mouse) mouseLook(false); mouse.down = null; if (pick) choose(pick); box = { x: e.clientX, y: e.clientY, x1: e.clientX, y1: e.clientY }; try { cv.setPointerCapture(e.pointerId); } catch { } bubble(null); } else mouse.right = { x: X(e), y: Y(e) }; } });
  addEventListener('pointerup', e => {
    if (e.button === 2 && box) { const b = box; box = null; b.x1 = e.clientX; b.y1 = e.clientY; return boxed(b); }
    if (e.button === 2 && mouse.right) { if (Math.hypot(X(e) - mouse.right.x, Y(e) - mouse.right.y) < 5 && !cine && !ctl?.unit && started) { const id = play?.flagId?.(X(e), Y(e)); if (pick) choose(pick); else if (id) flagClick(id, true); else if (group().length) goTo(ptr()); else if (play?.game && !play.game.watch) say(touch ? 'Tap the box at the top, then drag over your units' : 'Hold Shift and drag with the right mouse button to select units'); } mouse.right = null; }
    const d = mouse.down; if (e.button !== 0 || !d) return; mouse.down = null; const moved = Math.hypot(X(e) - d.x, Y(e) - d.y);
    if (moved < 6 && !pick && play?.game) { const id = play.flagId(X(e), Y(e)); if (id) { if (play.game.watch) play.flyFlag(id); else flagClick(id); return; } } const mk = moved < 6 ? O.at(X(e), Y(e)) : null; if (mk && (!pick || mk.edge)) { if (pick) choose(pick); select(mk.u); if (mk.edge || !sel) cam.follow(mk.u); if (mk.edge) tag.querySelector('[data-a=f]')?.classList.add('on'); return; }
    if (pick && d.at) { if (!d.turned) yaw = facing(d.at.x, d.at.z, team, R.camera); put(pick, team, d.at.x, d.at.z, yaw, count); }
    else if (!pick && moved < 6) { ptr(); select(war.pick(ray)); }
  });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  function facing(x, z, tm, c) { // new units face the nearest enemy, else away from the camera
    let b = null, bd = 1e9; for (const u of war.units) if (u.alive && u.team !== tm) { const q = (u.pos.x - x) ** 2 + (u.pos.z - z) ** 2; if (q < bd) { bd = q; b = u; } }
    return b ? Math.atan2(b.pos.x - x, b.pos.z - z) : Math.atan2(x - c.position.x, z - c.position.z);
  }
  function undo() { if (net?.guest) return net.cmd('undo'); const r = log.findLast(r => (r.by || 0) === (as?.id || 0)); if (!r) return say('Nothing to take back'); if (paid()) { if (war.time - r.t > 10 || r.group.some(q => q.u.hp < q.u.maxHp)) return say('Too late to take that back'); for (const q of r.group) play.game.money[q.w] += q.cost || 0; } for (const q of [...r.group]) { log.splice(log.indexOf(q), 1); war.remove(q.u); } }

  const mineU = u => u.def?.id !== 'hq' && (!paid() || (u.own || u.team) === play.game.me), worth = u => Math.round(play.game.price(u.def.id) * .5 * u.hp / u.maxHp / 5) * 5;
  /* ---- selecting units and telling them what to do. Shift and the right mouse button pull up a box; a click takes a unit with its squad; Z takes everybody.
     Then: a click on flags chooses where they go (again: not there any more), a right click sends them to a place, or one of the short orders. groups.js carries it out ---- */
  let box = null, gsel = null; const picks = new Set(), JOBS = ['capture', 'defend', 'hq'], FORMS = { close: 'together', wide: 'spread out' }, okMode = m => typeof m === 'string' && (m === 'go' || m === 'back' || m.split('+').every((k, i, a) => JOBS.includes(k) && a.indexOf(k) === i)), jobs = g => g ? g.mode.split('+').filter(k => k !== 'go') : [];
  const usable = u => u.alive && !u.down && !u.inside && !u.riding && !u.aboard && u.def?.id !== 'hq' && u.team !== undefined && mineU(u);
  /** who is selected right now: those from the box, or the clicked unit with its squad */
  function group() { for (const u of picks) if (!u.alive || !war.units.includes(u)) picks.delete(u); if (picks.size) return [...picks]; if (sel && mineU(sel) && sel.alive && sel.def?.id !== 'hq') return sel.squad && !net?.guest ? sel.squad.men.filter(usable) : [sel]; return []; }
  const place = h => war.calm || play?.game?.noFlags ? null : world.outposts.find(o => Math.hypot(o.x - h.x, o.z - h.z) < o.r + 6), grpOf = us => { for (const u of us) { const g = u.squad ? u.squad.grp : u.grp; if (g) return g; } return null; };
  function take(L, all) { picks.clear(); gsel = null; if (sel) select(null); hov = null; showTag(); for (const u of L) picks.add(u); picks.all = !!all; if (L.length) { tick(2); say(`${L.length} ${L.length === 1 ? 'unit' : 'units'} selected`); } ordersBar(); }
  function boxed(b) {
    const x0 = Math.min(b.x, b.x1), x1 = Math.max(b.x, b.x1), y0 = Math.min(b.y, b.y1), y1 = Math.max(b.y, b.y1), small = x1 - x0 < 7 && y1 - y0 < 7, L = [], m = small ? 30 : 0; let best = null, bd = 1e9;
    for (const u of war.units) { if (!usable(u)) continue; war.at(u, v3); v3.y += (u.def.h || 1.7) * .5; const d = v3.distanceTo(R.camera.position); v3.project(R.camera); if (v3.z > 1) continue; const x = (v3.x + 1) / 2 * innerWidth, y = (1 - v3.y) / 2 * innerHeight, e = Math.min(60, (u.def.radius || 1) * innerHeight / Math.max(4, d) * .5); if (x + e < x0 - m || x - e > x1 + m || y + e < y0 - m || y - e > y1 + m) continue; if (small) { const q = Math.hypot(x - b.x, y - b.y); if (q < bd) { bd = q; best = u; } } else L.push(u); }
    if (small) return best ? select(best) : take([]); if (!L.length) { take([]); return say('Nobody of yours in there'); }
    if (!paid()) { const n = {}; for (const u of L) n[u.team] = (n[u.team] || 0) + 1; const t = n[team] ? team : Object.keys(n).sort((a, b) => n[b] - n[a])[0]; take(L.filter(u => u.team === t)); } else take(L); // in the sandbox one colour at a time
  }
  const everybody = () => { const t = paid() ? null : sel?.team || team, L = war.units.filter(u => usable(u) && (!t || u.team === t)); if (!L.length) return say('You have no units'); take(L, true); };
  /** hands an order to the selected units. o = { mode, flags, x, z } */
  function give(o, us = group()) {
    if (!us.length) return null; const all = !!picks.all && us.length > 1 && !as; if (net?.guest) { gsel = { flags: [], ...o }; net.cmd('group', [o, us.map(u => u.id), all ? 1 : 0]); return gsel; }
    const M = war.minds[us[0].team]; if (!M) return null; const own = us[0].own || ''; if (all || o.all) { M.grps = (M.grps || []).filter(g => (g.own || '') !== own || !g.all); if (play?.game) play.game.foci[own || us[0].team] = null; } const g = giveGroup(M, us.filter(u => u.team === M.id), { own, all: all || !!o.all, mode: o.mode || 'capture', form: FORMS[o.form] ? o.form : '', flags: o.flags || [], x: o.x || 0, z: o.z || 0 }); freeMark(); return g;
  }
  /** a flag was clicked: it is chosen for the selected units, or for the whole army when nobody is selected. Again: not any more. only = just this one */
  function flagClick(id, only) {
    const f = world.outposts.find(o => o.id === id), us = group(); if (!f) return; tick(2);
    if (!us.length) { const G = play?.game; if (!G) return; if (net?.guest) return net.cmd('focus', [id]); return play.aimAt(id); }
    const g = net?.guest ? gsel : grpOf(us), old = g && !g.auto && /capture|defend/.test(g.mode) ? g.flags || [] : [], has = old.includes(id), flags = has ? (only ? old : old.filter(q => q !== id)) : only ? [id] : [...old, id], mode = g && /capture|defend/.test(g.mode) ? g.mode : 'capture', form = g?.form || ''; if (!as) O.spot(f.x, f.z, T[us[0].team].color);
    if (!flags.length) return release(us); give({ mode, form, flags }, us); say(flags.length === 1 ? `${count_(us)}: ${world.outposts.find(o => o.id === flags[0]).name}` : `${count_(us)}: ${flags.length} flags, ${form ? 'one after another' : 'split up'}`); ordersBar();
  }
  const count_ = us => us.length === 1 ? us[0].def.name : `${us.length} units`;
  /** a right click on the ground: go there and stay */
  function goTo(h) { const us = group(); if (!h || !us.length) return; const o = place(h); if (o) return flagClick(o.id, true); if (!as) O.spot(h.x, h.z, T[us[0].team].color); tick(2); give({ mode: 'go', form: (net?.guest ? gsel : grpOf(us))?.form || '', x: h.x, z: h.z }, us); say(`${count_(us)}: go there and stay`); ordersBar(); }
  /** the buttons: Capture, Defend and Protect HQ can be on together (they divide, the strong ones capture), Together or Spread out goes with any of them. The same button again takes it back */
  function command(k) {
    const form = !!FORMS[k]; if (!form && !JOBS.includes(k) && k !== 'back' || k === 'hq' && !homeHQ()) return; const us = group(); if (!us.length) return say(touch ? 'Select units first: tap the box at the top, then drag over them' : 'Select units first: hold Shift and drag with the right mouse button');
    const g = net?.guest ? gsel : grpOf(us), noF = war.calm || play?.game?.noFlags, old = g && !g.auto && /capture|defend/.test(g.mode) ? g.flags || [] : []; let T_ = jobs(g), f = g?.form || '', go = g?.mode === 'go'; tick(2);
    if (form) { f = f === k ? '' : k; if (!T_.length && !go) T_ = ['capture']; } else { go = false; T_ = k === 'back' ? T_[0] === 'back' ? [] : ['back'] : T_.includes(k) ? T_.filter(q => q !== k) : [...T_.filter(q => q !== 'back'), k]; T_.sort((a, b) => JOBS.indexOf(a) - JOBS.indexOf(b)); }
    if (!go && !T_.length || noF && !go && T_[0] === 'capture' && T_.length < 2 && !f) return release(us);
    give(go ? { mode: 'go', form: f, x: g.x, z: g.z } : { mode: T_.join('+'), form: f, flags: T_.some(q => q !== 'hq' && q !== 'back') ? old : [] }, us);
    const W = { capture: noF ? 'attack' : 'capture flags', defend: old.length === 1 ? 'defend the flag' : 'defend', hq: 'protect the headquarters', back: 'fall back' }; say(`${count_(us)}: ${go ? 'go there' : T_.length > 1 ? `the strongest ${W[T_[0]]}, the others ${T_.slice(1).map(q => W[q]).join(' or ')}` : W[T_[0]]}${f ? ', ' + FORMS[f] : ''}`); ordersBar();
  }
  /** takes the order back from these units */
  function release(us = group()) { if (!us.length) return; tick(2); gsel = null; if (net?.guest) net.cmd('release', [us.map(u => u.id)]); else for (const t of new Set(us.map(u => u.team))) freeUnits(war.minds[t], us.filter(u => u.team === t)); say(`${count_(us)}: free to decide`); ordersBar(); freeMark(); }
  const homeHQ = () => { const G = play?.game; return G?.kind === 'last' && G.home === G.team; };
  let barKey = ''; function ordersBar() {
    const us = B.contains('menu') || cine || ctl?.unit || play?.game?.watch ? [] : group(), g = us.length ? net?.guest ? gsel : grpOf(us) : null, any = !!g || us.some(u => u.ord_ && net?.guest), noF = war.calm || play?.game?.noFlags, n = us.length, key = [n, g?.hq, g?.mode, g?.form, g?.flags, any, noF, homeHQ()].join(); if (O) O.chosen = us; if (play) play.stars = n ? g && /capture|defend/.test(g.mode) ? g.flags || [] : [] : null; if (key === barKey) return; barKey = key;
    const e = $('orders'); e.hidden = !n; $('bArmy').classList.toggle('on', !!picks.all && n > 0); if (!n) return; e.querySelector('b').textContent = count_(us); e.querySelector('small').textContent = touch ? noF ? 'Press and hold a place to send them there' : 'Tap flags, or hold a place to go there' : noF ? 'Right click where they should go' : 'Click flags, or right click a place';
    for (const b of e.querySelectorAll('button')) { const k = b.dataset.o; b.classList.toggle('on', FORMS[k] ? g?.form === k : jobs(g).includes(k) || !!g?.hq && k === 'hq'); b.setAttribute('aria-pressed', b.classList.contains('on')); b.hidden = k === 'free' ? !any : k === 'hq' ? !homeHQ() : k === 'defend' || k === 'capture' ? noF : false; }
  }
  $('orders').onclick = e => { const b = e.target.closest('button'); if (!b) return; b.blur(); bubble(null); if (b.dataset.o === 'free') release(); else if (b.dataset.o === 'x') { take([]); } else command(b.dataset.o); };
  $('bArmy').onclick = e => { e.currentTarget.blur(); if (picks.all && picks.size) take([]); else everybody(); };
  const ORDER = { KeyO: 'capture', KeyJ: 'defend', KeyK: 'close', KeyL: 'wide', KeyU: 'hq', KeyI: 'back' };
  /** takes every order back: squads, ships and aircraft choose for themselves again */
  const ordered = u => u.alive && mineU(u) && !!(u.ord_ && net?.guest || u.squad?.force && !u.squad.force.bot && !u.squad.army || u.squad?.grp || u.grp || u.order || u.task);
  function freeAll() { if (net?.guest) { gsel = null; return net.cmd('freeAll', []); } const L = war.units.filter(ordered), had = play?.game?.foci[play.game.me]?.length; if (play?.game) play.game.focus = null; for (const t of new Set(L.map(u => u.team))) { const us = L.filter(u => u.team === t), M = war.minds[t]; M.grps = (M.grps || []).filter(g => !g.all || !us.some(u => (u.own || '') === (g.own || ''))); freeUnits(M, us); } if (!L.length && !had) return say('Nobody has an order from you'); for (const M of Object.values(war.minds)) M.next = 0; tick(2); tagText(); freeMark(); ordersBar(); say('All your units decide for themselves again'); }
  function freeMark() { const n = !!play?.game?.foci?.[play.game.me]?.length || war.units.some(ordered), b = $('bFree'); if (b.hidden === n) b.hidden = !n; } setInterval(() => { if (!document.hidden && !B.contains('menu')) { freeMark(); ordersBar(); } }, 300); $('bFree').onclick = e => { freeAll(); e.currentTarget.blur(); };
  /* ---- hovering and selecting units: a bubble rides above them ---- */
  const tag = $('tag'); let tagU = null;
  function select(u) { picks.clear(); picks.all = false; gsel = null; sel = u || null; hov = null; if (sel) { setCine(false); tick(2); } showTag(); ordersBar(); } // the camera keeps following whoever it follows; F, Esc or moving away ends that
  function showTag() {
    const u = sel || hov; if (u !== tagU || tag.classList.contains('lite') !== !sel) { tagU = u; tag.hidden = !u; if (!u) return; tag.classList.toggle('lite', !sel); tag.style.setProperty('--c', T[u.team].color);
      tag.innerHTML = `<h3>${esc((u.def || D[u.id]).name)}</h3><p></p><div class="hp"><i></i></div><nav><button class="liq" data-a="f"><span>Follow</span><kbd>F</kbd></button>${mineU(u) ? `<button class="liq" data-a="v"><span>Control</span><kbd>V</kbd></button><button class="liq" data-a="r">${paid() ? 'Sell' : 'Remove'}</button>` : ''}</nav>`;
      tag.animate([{ scale: .5, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.2,1.7,.4,1)' }); tagText(); }
  }
  function tagText() { const u = tagU; if (!u) return; const rb = tag.querySelector('[data-a=r]'); if (rb && paid()) { const t = `Sell $${worth(u)}`; if (rb.textContent !== t) rb.textContent = t; } tag.querySelector('p').textContent = (play?.game && !play.game.watch && u.team === play.game.team && !mineU(u) && u.def.id !== 'hq' ? `${esc(play.game.names?.[u.own || u.team] || 'Your teammate')}\'s. ` : u.held_ ? `${esc(u.held_)} controls it. ` : '') + (u.alive ? u.status + (u.kills ? `, ${u.kills} ${u.kills === 1 ? 'kill' : 'kills'}` : '') : 'Out of action'); tag.querySelector('.hp i').style.width = Math.max(0, u.hp / u.maxHp * 100) + '%'; }
  function tagMove() { const u = tagU; if (!u) return; const on = cam.following === u, fb = tag.querySelector('[data-a=f]'); if (fb.classList.contains('on') !== on) fb.classList.toggle('on', on); war.at(u, v3); v3.y += (u.def || D[u.id]).cat === 'infantry' ? 2.4 : Math.min(9, (D[u.id]?.radius || 3) * .9 + 1.5); v3.project(R.camera); const off = v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.2; tag.style.visibility = off ? 'hidden' : '';
    const h = tag.offsetHeight; tag.style.transform = `translate(${Math.max(8, Math.min(innerWidth - tag.offsetWidth - 8, (v3.x + 1) / 2 * innerWidth - tag.offsetWidth / 2)).toFixed(1)}px,${Math.max(72, (1 - v3.y) / 2 * innerHeight - h - 14).toFixed(1)}px)`; }
  tag.onclick = e => { const a = e.target.closest('button')?.dataset.a, u = sel; if (!a || !u) return; tick(2); if (a === 'f') { cam.follow(cam.following === u ? null : u); tagMove(); e.target.closest('button').blur(); } else if (a === 'v') ctl.take(u); else sell(u); };
  function sell(u) { { if (!mineU(u)) return; if (paid() && war.time - u.lastHit < 5) return say('Not while it is under fire'); if (!as) { select(null); if (cam.following === u) cam.follow(null); } if (net?.guest) return net.cmd('sell', [], u.id); if (paid()) play.game.money[me()] += worth(u); const i = log.findIndex(r => r.u === u); if (i >= 0) { const g = log[i].group; g.splice(g.indexOf(log[i]), 1); log.splice(i, 1); } if (u.pilot && ctl.unit === u) ctl.drop(); war.remove(u); } }

  /* ---- time, light, film camera ---- */
  const LI = { golden: '<path d="M3 18h18M6 14a6 6 0 0 1 12 0M12 4v2M4.5 8l1.4 1.4M19.500 8l-1.400 1.400"/>', day: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400"/>', storm: '<path d="M7 15a4 4 0 1 1 .8-7.900A5 5 0 0 1 17.500 8.500 3.300 3.300 0 0 1 17 15M12 12l-2 4h3l-2 4"/>', night: '<path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z"/>' };
  function ctlDone() { select(null); cam.follow(null); }
  function clock(k) { if (net?.guest) { paused = k === undefined ? paused : k === 0; slow = k === undefined ? slow : k > 0 && k < 1; } else time.target = paused ? 0 : slow ? .25 : 1; if (net?.host) net.time(time.target); $('bPause').innerHTML = svg(paused ? '<path fill="currentColor" d="M8 5l11 7-11 7z"/>' : '<path stroke-width="4" d="M8.500 6v12M15.500 6v12"/>'); $('bPause').dataset.tip = paused ? 'Play' : 'Pause'; $('bPause').classList.toggle('on', paused); $('bSlow').classList.toggle('on', slow); }
  function setCine(on) { if (cine === on) return; cine = on; $('bCine').classList.toggle('on', on); B.toggle('cine', on); if (on) { if (pick) choose(pick); sel = hov = null; showTag(); bubble(null); } cam.director(on, war); filmTip(!on ? '' : touch ? 'Drag to turn the camera, tap the film button to leave' : '<b>←</b> <b>→</b> other place &nbsp; <b>↑</b> <b>↓</b> other angle &nbsp; <b>C</b> or <b>WASD</b> exit', 6); }
  let ftT = 0; function filmTip(h, s) { clearTimeout(ftT); const e = $('film'); if (h) e.innerHTML = h; e.classList.toggle('on', !!h); if (h) ftT = setTimeout(() => e.classList.remove('on'), s * 1000); }
  cam.onGrab = () => !touch && filmTip('Your camera angle. <b>↑</b> <b>↓</b> give it back to the film &nbsp; <b>←</b> <b>→</b> other place', 5);
  cam.onPlace = p => { const o = (war.world.outposts || []).map(o => ({ o, d: Math.hypot(o.x - p.x, o.z - p.z) })).sort((a, b) => a.d - b.d)[0], t = [...new Set(p.units.map(u => u.team))]; filmTip(`<b>${p.i} / ${p.n}</b> ${o && o.d < 150 ? o.o.name : 'In the field'} ${t.map(k => `<i style="--c:${T[k].color}"></i>`).join('')}`, 2.6); tick(2); };
  function lookIcon(k) { look = k; const n = LOOKS.find(l => l[0] === k)[1]; $('bTime').innerHTML = svg(LI[k]); $('bTime').dataset.tip = n; for (const b of $('sT').children) b.classList.toggle('on', b.dataset.k === k); }
  function setLook(k) { R.setTime(k); lookIcon(k); net?.look(); } { const o = R.onTime; R.onTime = (k, L) => { o?.(k, L); if (R.dn?.on && k !== look) lookIcon(k); }; }
  const nextLook = () => { if (net?.guest) return say('Only the host changes the light and the time'); setLook(LOOKS[(LOOKS.findIndex(l => l[0] === look) + 1) % LOOKS.length][0]); store.set('look', look); if (bubOn === $('bTime')) { bubOn = null; bubble($('bTime'), `<h3>${$('bTime').dataset.tip}<kbd>T</kbd></h3>`, true); } };
  $('bPause').onclick = () => { if (net?.guest) return say('Only the host can pause'); paused = !paused; clock(); tick(2); }; $('bSlow').onclick = () => { if (net?.guest) return say('Only the host can slow the battle down'); slow = !slow; clock(); tick(2); }; $('bCine').onclick = () => { setCine(!cine); tick(2); }; $('bTime').onclick = nextLook; $('bMenu').onclick = () => menu(true);
  function deck(on, quick) { if (!on && pick) choose(pick); B.toggle('nodeck', !on); store.set('deck', on ? '1' : '0'); bubble(null); if (!quick) tick(2); } $('bHide').onclick = () => deck(false); $('bDeck').onclick = () => deck(true); if (store.get('deck', '1') === '0') deck(false, true);
  $('bAgain').onclick = () => { if (net?.guest) return say('Only the host can restart'); if (net?.host) return net.launch(); if (play.game) return play.again(); if (!log.length && !chaos.list.length) return say('Place some units first'); const l = log.splice(0), bots = chaos.list; reset().then(() => { for (const t of bots) chaos.set(t, true); botMark(); }); const m = new Map(); for (const r of l) { if (!m.has(r.group)) m.set(r.group, []); queue.push({ id: r.id, team: r.team, x: r.x, z: r.z, yaw: r.yaw, y: r.y, g: m.get(r.group) }); } say('Battle restarted'); };
  let busy = null; // the map is put back as new (craters, houses, trees); units wait until that is done
  const chaos = createChaos({ war, world, place: q => queue.push({ ...q, bot: 1, y: D[q.id].cat === 'air' ? war.airY(q.id, q.x, q.z) : undefined, g: [] }), tell: (t, s) => feed(`${tm(t)} ${esc(s)}`) }), hasBot = t => net?.guest ? net.bots.includes(t) : chaos.has(t);
  function botMark() { }
  function reset() { scenes.stop(); film.end(); chaos.clear(); botMark(); ctl?.drop(); play?.stop(); queue.length = 0; select(null); cam.follow(null); war.clear(); log.length = 0; const p = Promise.resolve(world.reset?.()).catch(e => console.warn(e)).then(() => { if (busy === p) busy = null; }); return busy = p; }

  /* ---- saving: the war is written down every few seconds, "Continue game" brings it back ---- */
  const carried = u => u.inside || u.riding || u.aboard || u.guest || u.def.id === 'hq' || u.team === undefined;
  function save() {
    if (!started || net?.on || gone) return; const u = war.units.filter(u => u.alive && !carried(u)).map(u => [u.def?.id || u.id, u.team, +u.pos.x.toFixed(1), +u.pos.z.toFixed(1), +u.yaw.toFixed(2), +(u.hp / u.maxHp).toFixed(2), u.cargo ?? null, u.own || 0]);
    const c = R.camera.position, d = R.camera.getWorldDirection(v3); if (play.game?.over) return store.set('save', ''); store.set('save', JSON.stringify({ v: 1, m: MAP.id, g: play.game?.save() || null, b: play.game ? [] : chaos.list, t: Date.now(), look, u, o: world.outposts.map(o => o.owner), c: [c.x, c.y, c.z, d.x, d.y, d.z].map(n => +n.toFixed(2)) }));
  }
  const saved = () => { try { const s = JSON.parse(store.get('save', '')); if (s && (!s.m || s.m === 'swamp')) s.m = 'bigswamp'; /* the small swamp is gone; its islands are part of the great one */ return s?.v === 1 && MAPS[s.m] && !MAPS[s.m].hidden && !s.g?.watch && (s.u.length || s.g || s.b?.length) ? s : null; } catch { return null; } };
  async function load(s) {
    await reset(); if (s.g) play.begin(s.g.kind, s.g, s.g); setLook(s.look || 'golden'); await war.preload([...new Set(s.u.map(u => u[0]))].filter(i => D[i]));
    botMark(); for (const [id, tm, x, z, a, hp, cargo, own] of s.u) if (D[id] && T[tm]) queue.push({ id, team: tm, x, z, yaw: a, save: u => { u.hp = Math.max(1, u.maxHp * hp); if ('cargo' in u) u.cargo = cargo; if (own) u.own = own; } });
    s.o?.forEach((o, i) => { if (o && T[o]) world.outposts[i]?.setOwner(o, T[o].color); }); const c = s.c; if (c) cam.setPos(c[0], c[1], c[2], Math.atan2(c[3], c[5]), Math.asin(Math.max(-1, Math.min(1, c[4]))));
  }
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); }); setInterval(() => { if (!B.contains('menu') && !paused) save(); }, 6000);

  /* ---- menu ---- */
  const pages = ['pMain', 'pMode', 'pNet', 'pGuide', 'pSet', 'pKeys', 'pCred'], page = p => { B.toggle('sub', p !== 'pMain'); for (const i of pages) $(i).hidden = i !== p; if (p === 'pMain') contMark(); fitPage(); };
  /** no menu page scrolls: one that is taller than the window is laid out in two columns, and then made smaller until it fits */
  function fitPage() { const s = pages.map($).find(e => !e.hidden); if (!s || !B.contains('menu')) return; s.style.zoom = ''; s.classList.remove('two'); const over = () => s.scrollHeight - s.clientHeight > 1 || s.scrollWidth - s.clientWidth > 1; if (!over()) return; if (innerWidth > innerHeight * 1.15) s.classList.add('two'); let a = .3, b = 1; if (over()) { for (let i = 0; i < 8; i++) { const z = (a + b) / 2; s.style.zoom = z; if (over()) b = z; else a = z; } s.style.zoom = a.toFixed(3); } }
  { let w = 0; const later = () => { cancelAnimationFrame(w); w = requestAnimationFrame(fitPage); }; addEventListener('resize', later); $('menu').addEventListener('click', () => setTimeout(later, 0)); document.fonts?.ready?.then(later); setTimeout(() => new MutationObserver(later).observe($('net'), { childList: true, subtree: true }), 0); }
  function contMark() { { const m = $('gNet'); m.classList.toggle('on', !!net?.lobby); m.querySelector('small').textContent = net?.lobby ? net.on ? 'Your lobby is in a battle' : 'Your lobby is open' : ''; } const s = saved(), b = $('gCont'), live = started && war.units.length; b.disabled = !s && !started; const n = live ? war.units.length : s?.u.length || 0; b.querySelector('small').textContent = b.disabled ? '' : started ? 'Back to the battlefield' : `${s?.g ? (s.g.kind === 'last' ? `Last Stand, wave ${(s.g.wave || 0) + 1}` : 'Conquest') : `${n} ${n === 1 ? 'unit' : 'units'}`} in ${MAPS[s.m].name}, ${ago(s.t)}`; }
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  let wasPaused = false;
  function menu(on) { cam.release?.(); if (on === B.contains('menu')) return; mouseLook(false); if (on) { ctl?.drop(); save(); wasPaused = paused; if (!net?.on) paused = true; if (pick) choose(pick); setCine(false); page('pMain'); } else { paused = wasPaused && started; cv.focus({ preventScroll: true }); } B.toggle('menu', on); cam.enabled = !on; bubble(null); clock(); }
  /** the game is over: to the menu, and nothing of it stays */
  function quit() { stat.end('left'); reset(); gone = true; started = false; menu(true); clock(); }
  let gone = false; function begin() { gone = false; audio.unlock(); audio.setVolume(+$('sV').value); started = true; wasPaused = false; slow = false; menu(false); }
  // maps: another one is loaded by opening the page again; what was chosen waits in this tab until then
  let mapOn = MAP.id; const mapMarks = () => { for (const b of $('mMap').children) { b.classList.toggle('on', b.dataset.k === mapOn); b.setAttribute('aria-checked', b.dataset.k === mapOn); } }, travel = (id, go) => { save(); started = false; if (go.kind) store.set('save', ''); store.set('map', id); try { sessionStorage.setItem('mudline.map', id); sessionStorage.setItem('mudline.go', JSON.stringify(go)); } catch {} location.href = location.pathname + '?m=' + Date.now().toString(36) + location.hash; };
  $('mMap').innerHTML = MAPLIST.map(m => `<button role="radio" data-k="${m.id}" style="background-image:url(assets/maps/${m.id}.webp)" aria-label="${m.name}. ${m.text}"><b>${m.name}</b></button>`).join(''); $('mMap').onclick = e => { const b = e.target.closest('button'); if (b) { mapOn = b.dataset.k; tick(2); mapMarks(); } };
  $('gNew').onclick = () => { if (net?.lobby) { tick(2); page('pNet'); return net.draw(); } tick(2); page('pMode'); mapOn = MAP.id; mapMarks(); play.menu(); };
  let coming = false; /** a moment in the menu, with its music, before the battle opens */ async function ready_() { if (!coming) return; B.add('wait'); await new Promise(r => setTimeout(r, 3200)); B.remove('wait'); coming = false; }
  async function fresh(kind, opt) { await ready_(); B.remove('over'); stat.start(kind + (opt?.guest || net?.on ? ' with friends' : ''), MAP.id, kind === 'sandbox' ? '' : opt?.level); if (!opt?.guest) tally('started-' + kind, 'Started a battle: ' + ({ last: 'Last Stand', conquest: 'Conquest', sandbox: 'Sandbox' }[kind] || kind), true); const p = reset(); started = true; begin(); if (kind === 'sandbox') { cam.flyTo(...(MAP.start || [-436, 236, 118])); for (const t of TEAMS.slice(0, opt?.bots || 0)) p.then(() => { chaos.set(t.id, true); botMark(); }); if (!opt?.guest) say(opt?.bots ? 'The AIs begin. Join in whenever you like' : 'Pick a colour and a unit below'); return p; } await p; play.begin(kind, opt); }
  $('gGo').onclick = () => { tick(2); const [kind, o] = play.choice(); if (mapOn !== MAP.id) return travel(mapOn, { kind, o }); store.set('map', MAP.id); fresh(kind, o); };
  /** the page was opened to play on another map: go straight into the battle */
  async function arrive() { if (await net.arrive()) { if (location.search) try { history.replaceState(null, '', location.pathname + location.hash); } catch { } return; } let g = null; try { g = JSON.parse(sessionStorage.getItem('mudline.go') || 'null'); sessionStorage.removeItem('mudline.go'); } catch {} if (location.search) try { history.replaceState(null, '', location.pathname + location.hash); } catch {} if (!g) return; const wake = () => { audio.unlock(); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); }; addEventListener('pointerdown', wake); addEventListener('keydown', wake); audio.unlock(); coming = true; if (g.kind) fresh(g.kind, g.o || {}); else if (g.cont) $('gCont').onclick(); }
  $('gCont').onclick = async () => { tick(2); if (started) return menu(false); const s = saved(); if (!s) return; if (s.m !== MAP.id) return travel(s.m, { cont: 1 }); await ready_(); begin(); say('Bringing your army back'); await load(s); };
  $('menu').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.p) { tick(2); page(b.dataset.p); if (b.dataset.p === 'pCred') credits(); if (b.dataset.p === 'pNet') net.draw(); } else if (b.classList.contains('back')) { tick(2); page('pMain'); } });
  $('menu').addEventListener('pointerover', e => { const b = e.target.closest('button'); if (b && !b.contains(e.relatedTarget)) tick(); });
  async function credits() { const ul = $('cred').firstElementChild; if (ul.children.length) return; try { for (const r of await (await fetch('credits.json')).json()) { const li = document.createElement('li'), a = document.createElement('a'); a.href = r.url; a.textContent = r.title; li.append(a, ` by ${r.author}, ${r.licence || r.license}${r.part ? ' (' + r.part + ')' : ''}`); ul.append(li); } } catch { ul.textContent = 'Credits could not be loaded.'; } }

  /* ---- settings ---- */
  const QS = [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], qs = $('sQ'), seg = (a, k) => a.map(v => `<button class="liq" data-${k}="${v[0]}">${v[1]}</button>`).join('');
  qs.innerHTML = seg(QS, 'k'); $('sT').innerHTML = seg(LOOKS, 'k');
  const OPT = [['resolution', 'Sharpness', [[.6, 'Soft'], [.8, 'Light'], [1, 'Normal'], [1.3, 'Sharp']]], ['shadows', 'Shadows'], ['trees', 'Forest'], ['grass', 'Grass'], ['water', 'Water reflections'], ['effects', 'Smoke, light, particles']];
  $('sO').innerHTML = OPT.map(o => `<div class="opt"><span>${o[1]}</span><div class="seg" data-o="${o[0]}">${seg(o[2] || [[0, 'Low'], [1, 'Medium'], [2, 'High'], [3, 'Ultra']], 'v')}</div></div>`).join('');
  function optMarks() { const o = R.getOptions?.() || {}; for (const g of $('sO').querySelectorAll('.seg')) { const v = o[g.dataset.o]; let best = null; for (const b of g.children) if (v !== undefined && (!best || Math.abs(b.dataset.v - v) < Math.abs(best.dataset.v - v))) best = b; for (const b of g.children) b.classList.toggle('on', b === best); } for (const b of qs.children) b.classList.toggle('on', b.dataset.k === store.get('q', 'auto')); }
  async function setQ(q) { store.set('q', q); store.set('o', '{}'); R.own = false; R.autoQuality = q === 'auto'; if (q === 'auto') { if (R.autodetect) await R.autodetect(); store.set('room', R.room); store.set('fit', [R.gpu.name + '|2', R.quality, R.room].join('~')); } else R.setQuality(q); optMarks(); }
  qs.onclick = e => { const b = e.target.closest('button'); if (b) setQ(b.dataset.k); }; $('sT').onclick = e => { const b = e.target.closest('button'); if (b) { store.set('look', b.dataset.k); setLook(b.dataset.k); } };
  $('sO').onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = b.parentElement.dataset.o, v = +b.dataset.v; R.setOption?.(k, v); let o = {}; try { o = JSON.parse(store.get('o', '{}')); } catch {} o[k] = v; R.own = true; store.set('o', JSON.stringify(o)); optMarks(); };
  R.onAutoQuality = () => optMarks(); 
  let fpsOn = store.get('fps', '0') === '1', fN = 0, fT = 0, fW = 0; const fpsMark = () => { $('fps').hidden = !fpsOn; for (const b of $('sFps').children) b.classList.toggle('on', (b.dataset.k === '1') === fpsOn); };
  $('sFps').onclick = e => { const b = e.target.closest('button'); if (!b) return; fpsOn = b.dataset.k === '1'; store.set('fps', b.dataset.k); fpsMark(); }; fpsMark();
  // how far plants, ground detail, rocks, houses and units are drawn
  const VD = [[.6, 'Low'], [.8, 'Medium'], [1, 'Normal'], [1.6, 'Far'], [2.4, 'Very far'], [3.6, 'Ultra']]; $('sVd').innerHTML = seg(VD, 'v');
  const vdSet = v => { R.setView?.(v); for (const b of $('sVd').children) b.classList.toggle('on', +b.dataset.v === v); }; $('sVd').onclick = e => { const b = e.target.closest('button'); if (!b) return; store.set('vd', b.dataset.v); vdSet(+b.dataset.v); }; vdSet(+store.get('vd', 1));
  const mkMark = () => { for (const b of $('sMk').children) b.classList.toggle('on', (b.dataset.k === '1') === mkOn); for (const b of $('sHp').children) b.classList.toggle('on', (b.dataset.k === '1') === hpOn); }; $('sHp').onclick = e => { const b = e.target.closest('button'); if (!b) return; hpOn = b.dataset.k === '1'; store.set('hp', b.dataset.k); mkMark(); }; $('sMk').onclick = e => { const b = e.target.closest('button'); if (!b) return; mkOn = b.dataset.k === '1'; store.set('mk', b.dataset.k); mkMark(); }; mkMark();
  const range = (id, d, f) => { const r = $(id), go = () => { r.style.setProperty('--v', r.value / r.max * 100 + '%'); f(+r.value); }; r.value = store.get(id, d); r.oninput = () => { store.set(id, r.value); audio.unlock(); go(); }; go(); };
  const flagsGo = () => { const on = !war.calm; if (world.noFlags === !on) return; world.noFlags = !on; world.vis.props.showFlags(on); if (world.poles) for (const [s, y1] of world.poles) s.y1 = on ? y1 : -99; };
  const flagsSet = v => { war.flagsOn = v; for (const b of $('sFl').children) b.classList.toggle('on', (b.dataset.k === '1') === v); flagsGo(); if (!play?.game) for (const k in war.minds) for (const s of war.minds[k].squads) if (!s.force) { s.goal = null; s.orderT = 0; } }; $('sFl').onclick = e => { const b = e.target.closest('button'); if (b) { store.set('fl', b.dataset.k); flagsSet(b.dataset.k === '1'); } };
  const DN = [[0, 'Off'], [1500, 'Slow'], [720, 'Normal'], [300, 'Fast']]; $('sDn').innerHTML = seg(DN, 'v'); const cycle = async (v = +store.get('dn', 0)) => { for (const b of $('sDn').children) b.classList.toggle('on', +b.dataset.v === v); await R.dn?.set(v); }; $('sDn').onclick = e => { const b = e.target.closest('button'); if (b) { store.set('dn', b.dataset.v); cycle(+b.dataset.v); } };
  range('sV', .8, v => audio.setVolume(v)); range('sMu', .5, v => music.set(v)); range('sB', .15, v => { R.settings.motionBlur = v; }); let sens = 1; range('sM', 1, v => { sens = cam.sens = v; });
  function applyOwn() { try { const o = Object.entries(JSON.parse(store.get('o', '{}'))); R.own = o.length > 0; for (const [k, v] of o) R.setOption?.(k, v); } catch {} optMarks(); }
  flagsSet(store.get('fl', '1') !== '0');
  if (!store.works()) $('noSave').hidden = false;

  /* ---- keys ---- */
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return; if (film.on) { if (/^(Escape|Space|Enter)$/.test(e.code)) film.skip(); e.preventDefault(); return; } if (ctl.key(e)) return; const k = e.code, inMenu = B.contains('menu');
    if (k === 'Escape') { if (inMenu) return $('pMain').hidden ? page('pMain') : started && menu(false); if (cam.mouse) return mouseLook(false); if (pick) return choose(pick); if (picks.size) return take([]); if (sel) return select(null); if (cam.following) return cam.follow(null); if (cine) return setCine(false); return menu(true); }
    if (inMenu) return; if (k === 'Space') { e.preventDefault(); if (document.activeElement !== cv) cv.focus({ preventScroll: true }); return; } // Space only flies up
    if ((e.ctrlKey || e.metaKey) && k === 'KeyZ') { e.preventDefault(); return undo(); }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (k === 'KeyP') $('bPause').click(); else if (k === 'KeyF') { if (!sel && hov) select(hov); else if (!sel && cam.following) { cam.follow(null); tick(2); return; } if (sel) tag.querySelector('[data-a=f]').click(); } else if (k === 'KeyX') $('bSlow').click(); else if (k === 'KeyV') { const c = R.camera.position, d = R.camera.getWorldDirection(v3), L = Math.min(160, d.y < -.05 ? c.y / -d.y : 60), u = sel || hov || cam.following || ctl.near({ x: c.x + d.x * L, z: c.z + d.z * L }); if (u) ctl.take(u); else say('No unit here to control'); } else if (k === 'KeyN') play.early(); else if (k === 'KeyG') freeAll(); else if (k === 'KeyZ' && !play?.game?.watch) $('bArmy').click(); else if (ORDER[k] && (group().length || k !== 'KeyI')) { if (!$('orders').querySelector(`[data-o=${ORDER[k]}]`).hidden) command(ORDER[k]); } else if (k === 'KeyB') deck(B.contains('nodeck')); else if (k === 'KeyC') setCine(!cine); else if (k === 'KeyH') { B.toggle('clean'); bubble(null); } else if (k === 'KeyT') nextLook();
    else if (/^Digit[1-6]$/.test(k) && TEAMS[+k[5] - 1] && e.shiftKey) goTeam(TEAMS[+k[5] - 1].id); else if (/^Digit[1-6]$/.test(k) && TEAMS[+k[5] - 1] && !paid()) setTeam(TEAMS[+k[5] - 1].id); else if ((k === 'Delete' || k === 'Backspace') && sel) tag.querySelector('[data-a=r]').click();
    if (cine && /^Key[WASDQE]$/.test(k)) setCine(false);
  });

  /* ---- live readouts ---- */
  let acc = 0, hv = 0, tallyKey = '';
  war.on('capture', e => !play?.game && !scenes?.on && feed(`${tm(e.team)} took ${esc(e.outpost.name)}`));
  { const wake = () => { if (!started && B.contains('menu')) { audio.setVolume(+$('sV').value); audio.unlock(); } }; for (const k of ['pointerdown', 'keydown']) addEventListener(k, wake, { capture: true }); if (navigator.userActivation?.hasBeenActive) wake(); } // the browser allows sound only after the first click or key
  war.on('kill', e => { if (scenes?.on || film?.on) return; const v = e.victim, k = e.killer; if (!v || (v.def || D[v.id])?.cat === 'infantry' && war.units.length > 24) return; feed(k ? `${tn(k)} destroyed ${tn(v)}` : `${tn(v)} was lost`); });
  const tm = t => `<span style="color:${T[t].color}">${T[t].name}</span>`, tn = u => `<span style="color:${T[u.team].color}">${esc((u.def || D[u.id]).name)}</span>`;
  function feed(h) { if (B.contains('menu')) return; const d = document.createElement('div'); d.innerHTML = h; $('feed').append(d); while ($('feed').children.length > 5) $('feed').firstChild.remove(); setTimeout(() => d.remove(), 6000); }
  /* ---- a click on a team: the camera stands behind one of its groups, looking the way they are facing the enemy ---- */
  let gT = null, gI = 0, gAt = -1e9;
  function goTeam(t) {
    const L = war.units.filter(u => u.team === t && u.alive && !carried(u)); if (!L.length) return say(`${T[t].name} has nobody left`);
    const now = performance.now(); gI = gT === t && now - gAt < 9000 ? gI + 1 : 0; gT = t; gAt = now; setCine(false); if (pick) choose(pick); select(null); cam.follow(null);
    const G = []; for (const u of L) { const air = u.def.kind === 'air', g = !air && G.find(g => !g.air && Math.hypot(g.x - u.pos.x, g.z - u.pos.z) < 75); if (g) { const n = g.u.push(u); g.x += (u.pos.x - g.x) / n; g.z += (u.pos.z - g.z) / n; g.y += (u.pos.y - g.y) / n; } else G.push({ x: u.pos.x, y: u.pos.y, z: u.pos.z, u: [u], air }); }
    G.sort((a, b) => a.air - b.air || b.u.length - a.u.length); const g = G[gI % G.length]; if (g.air) { select(g.u[0]); cam.setPos(g.x - Math.sin(g.u[0].yaw) * 30, g.y + 8, g.z - Math.cos(g.u[0].yaw) * 30); cam.follow(g.u[0]); tag.querySelector('[data-a=f]')?.classList.add('on'); return; }
    let e = null, bd = 1e9; for (const u of war.units) if (u.alive && u.team !== t && u.def.kind !== 'air') { const q = Math.hypot(u.pos.x - g.x, u.pos.z - g.z); if (q < bd) { bd = q; e = u; } }
    const spread = Math.max(...g.u.map(u => Math.hypot(u.pos.x - g.x, u.pos.z - g.z) + (u.def.radius || 1))), a0 = e ? Math.atan2(g.x - e.pos.x, g.z - e.pos.z) : cam.yaw + Math.PI, few = g.u.slice(0, 6); let best = null;
    for (let i = 0; i < 14; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .42, k = i < 7 ? 1 : .8, d = Math.min(95, 13 + spread * 1.5) * k, x = g.x + Math.sin(a) * d, z = g.z + Math.cos(a) * d, y = Math.max(world.height(x, z), 0, g.y - 4) + 5 + d * .36; let s = 0; for (const u of few) s += Math.min(1, world.los(x, y, z, u.pos.x, u.pos.y + 1.3, u.pos.z)); s = s / few.length - i * .025; if (!best || s > best.s) best = { s, x, y, z }; if (s > .9) break; }
    cam.setPos(best.x, best.y, best.z); cam.lookAt(g.x, g.y + 1, g.z); for (const u of g.u.slice(0, 12)) O.ping(u);
  }
  $('tally').onclick = e => { const b = e.target.closest('button'); if (b) { tick(2); goTeam(b.dataset.t); } };
  function readouts() {
    flagsGo();
    const s = war.stats(), rows = TEAMS.filter(t => s[t.id] && (s[t.id].alive || s[t.id].lost)), key = rows.map(t => t.id).join();
    if (key !== tallyKey) { tallyKey = key; $('tally').innerHTML = rows.map(t => `<button class="liq" data-t="${t.id}" data-tip="Go to ${t.name}" data-note="Click again for the next group" aria-label="Go to ${t.name} team" style="--c:${t.color}"><i></i><b></b><small></small></button>`).join(''); }
    rows.forEach((t, i) => { const d = $('tally').children[i], q = s[t.id]; d.style.setProperty('--p', Math.round(q.alive / Math.max(1, q.alive + q.lost) * 100)); d.children[1].textContent = q.alive; d.children[2].textContent = q.outposts && !play?.game && !war.calm ? `${q.outposts} ${q.outposts === 1 ? 'base' : 'bases'}` : play?.game?.watch && t.id in play.game.money && (play.game.kind === 'conquest' || t.id === play.game.team) ? play.game.out[t.id] < 0 ? 'out' : `$${Math.floor(play.game.money[t.id]).toLocaleString('en-US')}` : ''; });
    if (sel && !war.units.includes(sel)) select(null); if (hov && !war.units.includes(hov)) hov = null; tagText();
  }
  ctl = createControl({ get net() { return net; }, R, world, war, cam, audio, $, B, T, say, sens: () => sens, onTake() { stat.used('control a unit'); mouseLook(false); if (pick) choose(pick); setCine(false); sel = hov = null; showTag(); bubble(null); }, onLeave() { cv.focus({ preventScroll: true }); } });
  film = createFilm({ R, world, war, fx, cam, audio, time, B, $ }); scenes = createScenes({ clock, R, world, war, fx, cam, audio, time, $ });
  play = createPlay({ film, quit, get net() { return net; }, get as() { return as; }, R, world, war, cam, audio, beacons, store, $, B, T, D, TEAMS, svg, esc, say, tick, feed, O, ctl, get team() { return team; }, get pick() { return pick; }, get cat() { return cat; }, setTeam(t) { setTeam(t); }, setCat(c) { cat = c; cards(); }, choose, cards, menu, fresh, select, get log() { return log; } });
  // ---- playing with friends. What a friend orders is done here in his name: with his team, his purse, his chosen unit
  const ACT = { drop(id, tm, a, L) { if (!D[id] || !T[tm] || !Array.isArray(L)) return; const G = paid(); if (G) tm = G.team; const g = []; let bad = ''; for (const [x, z, y] of L.slice(0, 8)) { const c = G ? G.canDeploy(id, +x, +z) : war.canPlace(id, +x, +z); if (!c.ok) { bad = c.reason; continue; } const cost = G ? G.price(id) : 0; if (G && !G.buy(id)) { bad = 'Not enough money'; break; } queue.push({ cost, w: G?.me, by: as.id, id, team: tm, x: c.x, z: c.z, yaw: +a || 0, y: y || undefined, g, own: true }); } if (bad && !queue.length) say(bad); flush(1); },
    group(o, L, all) { let us = mineL(L); if (us.length === 1 && us[0].squad) us = us[0].squad.men.filter(usable); if (!us.length || !o || !okMode(o.mode)) return; const ok = new Set(world.outposts.map(q => q.id)); give({ mode: o.mode, form: FORMS[o.form] ? o.form : '', flags: Array.isArray(o.flags) ? o.flags.filter(q => ok.has(q)).slice(0, 40) : [], x: +o.x || 0, z: +o.z || 0, all: !!all }, us); }, release(L) { let us = mineL(L); if (us.length === 1 && us[0].squad) us = us[0].squad.men.filter(usable); release(us); }, freeAll, undo, sell() { if (sel) sell(sel); }, up: id => play.game && play.buyUp(id), call: (id, x, z, a) => { if (play.game) play.useCall(id, x, z, a); else war.modes.drop(id, x, z, team, a); }, focus: id => play.game && play.aimAt(id), early: () => play.early(), bot(t) { if (play.game || !T[t]) return; chaos.set(t, !chaos.has(t)); botMark(); } };
  const mineL = L => { const q = new Set(Array.isArray(L) ? L.slice(0, 900) : []), us = war.units.filter(u => q.has(u.id) && usable(u)); return us.filter(u => u.team === us[0].team); };
  function act(p, fn, a, id, tm) { if (!Object.hasOwn(ACT, fn)) return; const G = play.game, K = [team, sel, G?.team, G?.me]; if (G && !p.w) return; as = p; team = G ? p.team : T[tm] ? tm : team; sel = id && war.units.find(u => u.id === id) || null; if (G) { G.team = p.team; G.me = p.w; } try { ACT[fn](...a); } catch (e) { console.warn('order', fn, e); } finally { [team, sel] = K; if (G) { G.team = K[2]; G.me = K[3]; } as = null; } }
  net = createLobby({ R, world, war, fx, audio, cam, time, store, THREE, $, B, T, esc, say, feed, tick, MAP, MAPS, MAPLIST, act, fresh, menu, botMark, clock, setLook, get look() { return look; }, get team() { return team; }, get ctl() { return ctl; }, get bots() { return chaos.list; }, page(p) { page(p); if (p === 'pNet') net.draw(); }, travel(id) { gone = true; started = false; store.set('map', id); try { sessionStorage.setItem('mudline.map', id); } catch { } location.href = location.pathname + '?m=' + Date.now().toString(36) + (/local/.test(location.hash) ? '#local' : ''); }, halt() { gone = true; paused = slow = false; reset(); gone = true; started = false; menu(true); clock(); }, step: dt => core.step?.(dt), shown: () => core.shown?.() || 0, refresh() { if (play.game && cat === 'ups') cards(); } });
  startTouch({ cam, audio, say, ctl: () => ctl }); cam.leftLook = true; cards(); clock(); setLook(LOOKS.some(l => l[0] === store.get('look')) ? store.get('look') : 'golden'); page('pMain'); paused = true; clock(); optMarks();
  return { say, arrive, cycle, optMarks, applyOwn, reset, menu, choose, setTeam, put, setCine, setLook, begin, save, load, get log() { return log; }, select, get film() { return film; }, get music() { return music; }, get scenes() { return scenes; }, get play() { return play; }, get core() { return core; },
    frame(real) { if (!B.contains('menu')) stat.frame(real); if (!fpsOn) return; fN++; fT += real; fW = Math.max(fW, real); if (fT > .5) { $('fps').textContent = `${Math.round(fN / fT)} fps, slowest frame ${Math.round(fW * 1000)} ms`; fN = fT = fW = 0; } },
    get ctl() { return ctl; }, get play() { return play; }, chaos, fresh, take, give, command, flagClick, goTo, release, boxed, everybody, group,
    get net() { return net; }, update(dt) { music.lobby(!started && B.contains('menu')); if (film.update(dt)) { net.update(dt); return; } scenes.update(dt, B.contains('menu') && !started && !busy && !coming && !!core.done && !touch && !net?.on && !net?.lobby && !R.gpu.soft && !war.remote); edge(dt); flush(1); if (chaos.list.length && !busy && !net.guest) chaos.step(); net.update(dt); ghostUpdate(); play.update(dt); if ((acc += dt) > .25) { acc = 0; readouts(); }
      if (!sel && !box && !pick && !cine && !ctl.unit && !cam.mouse && !B.contains('menu') && (hv += dt) > .12) { hv = 0; let h = null; if (mouse.in && !cam.dragging && !mouse.down) { v2.set(mouse.x / innerWidth * 2 - 1, 1 - mouse.y / innerHeight * 2); ray.setFromCamera(v2, R.camera); h = O.at(mouse.x, mouse.y)?.u || war.pick(ray); } if (h !== hov) { hov = h || null; showTag(); if (h) tick(); } } else if (pick && hov) { hov = null; showTag(); }
      tagMove(); O.box = box; O.draw(dt); } };
}
