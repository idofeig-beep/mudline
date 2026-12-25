// lobby.js: playing with friends. The lobby page with its table of teams, the start for everybody at once, orders of the others,
// and the little light with a name that shows where a friend is looking from.
import { newCode, openRoom, enterRoom, ticker } from './net.js';
import { record, replay } from './sync.js';
import { LEVELS, ARMIES } from './modes.js';
import { newPilot } from './pilot.js';
const MAX = 6, VER = new URL(import.meta.url).searchParams.get('v') || 'dev', clamp = (x, a, b) => Math.min(b, Math.max(a, x)), clean = s => String(s || '').replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 16);
const SIDES = ['blue', 'red', 'green', 'yellow'], KIND = { conquest: 'Conquest', last: 'Last Stand', sandbox: 'Sandbox' };

export function createLobby(o) {
  const { R, world, war, fx, audio, cam, time, store, THREE, $, B, T, esc, say, feed, tick, MAP, MAPS, MAPLIST } = o;
  let role = null, code = '', room = null, line = null, stop = null, live = false, busy = '', err = '', rec = null, rep = null, set = null, players = [], me = null, eyeT = 0, dnOwn = null, hurry = 0, ticks = 0, lastPump = 0, watchT = 0, lagT = 0; const lines = new Map();
  const key = (() => { let k = null; try { k = sessionStorage.getItem('mudline.id'); if (!k) sessionStorage.setItem('mudline.id', k = Math.random().toString(36).slice(2, 10)); } catch { } return k || Math.random().toString(36).slice(2, 10); })();
  const myName = () => clean(store.get('name', '')) || 'Player', el = $('net'), all = m => { const s = JSON.stringify(m); for (const l of lines.values()) if (l.p) l.send(s); }, to = (l, m) => l.send(JSON.stringify(m)), pub = () => players.map(p => ({ id: p.id, name: p.name, team: p.team, w: p.w || null, host: p.host || 0, off: p.off || 0, ready: p.ready || 0 }));
  const sidesOf = s => s.kind === 'sandbox' ? [] : s.kind === 'last' ? ['blue', 'red'] : SIDES.slice(0, s.armies), at = t => players.filter(p => p.team === t && !p.off);
  const defaults = () => ({ map: MAP.id, kind: 'conquest', level: 'normal', army: 'auto', armies: 2, pals: 0, goal: 10, bots: 0, ...(() => { try { return JSON.parse(store.get('lobby', '{}')); } catch { return {}; } })(), map: MAP.id });

  // ------------------------------------------------------------------ the page
  const seg = (k, L) => `<div class="seg" data-k="${k}">${L.map(([v, n]) => `<button class="liq${String(set[k]) === String(v) ? ' on' : ''}" data-v="${v}"${role === 'host' ? '' : ' disabled'}>${n}</button>`).join('')}</div>`, row = (n, h) => `<div class="opt"><span>${n}</span>${h}</div>`;
  function draw() {
    if ($('pNet').hidden) return; const typing = document.activeElement?.closest?.('#net') && document.activeElement.tagName === 'INPUT' ? [document.activeElement.id, document.activeElement.value, document.activeElement.selectionStart] : null;
    if (!role || busy === 'join' || busy === 'open') { el.innerHTML = `<p class="lead">Play together or against each other in every mode. One of you opens a lobby and sends the link to the others.</p>
      <div class="opt"><label for="nName">Your name</label><input id="nName" maxlength="16" autocomplete="off" spellcheck="false" placeholder="Player" value="${esc(store.get('name', ''))}"></div>
      <div class="opt"><label for="nCode">Code from a friend</label><span class="codein"><input id="nCode" maxlength="5" autocomplete="off" spellcheck="false" placeholder="ABCDE" value="${esc(code)}"><button class="liq" data-a="join">Join</button></span></div>
      <div class="row"><button class="liq go" data-a="open"${busy ? ' disabled' : ''}>${busy === 'open' ? 'Opening…' : 'Open a lobby'}</button><button class="liq back" data-a="back">Back</button></div><p class="warn"${err || busy ? '' : ' hidden'}>${esc(busy === 'join' ? 'Looking for the lobby…' : err)}</p>`; }
    else {
      const host = role === 'host', S = sidesOf(set), last = set.kind === 'last', con = set.kind === 'conquest', chip = p => `<li class="${p.id === key ? 'me' : ''}${p.off ? ' off' : ''}">${esc(p.name)}${p.host ? '<small>host</small>' : ''}</li>`, busyP = players.filter(p => !p.off);
      const side = t => { const L = at(t), mine = L.some(p => p.id === key), n = last ? t === 'blue' ? 'Defenders' : 'Attackers' : T[t].name, ai = !L.length ? last && t === 'red' ? 'AI waves' : 'AI army' : set.pals && !(last && t === 'red') ? `+ ${set.pals} AI ${set.pals > 1 ? 'teammates' : 'teammate'}` : ''; return `<td style="--c:${T[t].color}" class="${mine ? 'mine' : ''}"><h3>${n}</h3><ul>${L.map(chip).join('')}</ul>${ai ? `<p>${ai}</p>` : ''}<button class="liq" data-side="${t}"${mine || L.length >= 4 ? ' disabled' : ''}>${mine ? 'You are here' : L.length >= 4 ? 'Full' : 'Join this side'}</button></td>`; };
      el.innerHTML = `<div class="share"><b>${code}</b><button class="liq" data-a="copy">Copy the link</button><span>${busyP.length === 1 ? 'Send it to your friends. They appear here' : `${busyP.length} players`}</span></div>
      <table class="sides"><tr>${S.length ? S.map(side).join('') : `<td class="mine" style="--c:var(--bone)"><h3>Everybody</h3><ul>${busyP.map(chip).join('')}</ul><p>No sides here. All of you place units for any colour</p></td>`}</tr></table>
      <div class="maps small" data-k="map">${MAPLIST.map(m => `<button data-v="${m.id}" class="${m.id === set.map ? 'on' : ''}" style="background-image:url(assets/maps/${m.id}.webp)"${host ? '' : ' disabled'} aria-label="${m.name}"><b>${m.name}</b></button>`).join('')}</div>
      ${row('Mode', seg('kind', Object.entries(KIND)))}${set.kind !== 'sandbox' ? row(con ? 'Difficulty of the AI armies' : at('red').length ? 'Money for the attackers' : 'Difficulty', seg('level', LEVELS.map(l => [l.id, last && at('red').length ? { easy: 'Little', normal: 'Normal', hard: 'A lot' }[l.id] : l.name]))) : ''}${con ? row('Armies', seg('armies', [[2, 2], [3, 3], [4, 4]])) : ''}${last && at('red').length ? row('Waves to survive', seg('goal', [[5, 5], [10, 10], [15, 15], [20, 20], [0, 'Endless']])) : ''}${set.kind !== 'sandbox' ? row(last ? 'AI helpers for the defenders' : 'AI teammates for every player team', seg('pals', [[0, 'None'], [1, 1], [2, 2]])) : row('AIs that do random things', seg('bots', [[0, 'None'], [1, 1], [2, 2], [3, 3]]))}${set.kind !== 'sandbox' ? row('AI armies bring', seg('army', [['auto', 'Same as you'], ...ARMIES.filter(a => /now|future|aliens|all/.test(a[0])).map(a => [a[0], a[1]])])) : ''}
      <div class="row">${host ? `<button class="liq go" data-a="start"${busy ? ' disabled' : ''}>${busy === 'start' ? 'Starting…' : live ? 'Restart for everybody' : 'Start'}</button>` : `<span class="hold">${live ? 'The battle is on' : `Waiting for ${esc(players.find(p => p.host)?.name || 'the host')} to start`}</span>`}${live ? '<button class="liq back" data-a="play">Back to the battle</button>' : ''}<button class="liq back" data-a="leave">Leave</button></div><p class="warn"${err ? '' : ' hidden'}>${esc(err)}</p>`;
    }
    if (typing) { const i = $(typing[0]); if (i) { i.value = typing[1]; i.focus(); try { i.setSelectionRange(typing[2], typing[2]); } catch { } } }
  }
  el.addEventListener('input', e => { if (e.target.id === 'nName') store.set('name', clean(e.target.value)); if (e.target.id === 'nCode') code = e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { if (e.target.id === 'nCode') join(code); else if (e.target.id === 'nName') e.target.blur(); } });
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const a = b.dataset.a, s = b.dataset.side, k = b.parentElement.dataset.k; tick(2);
    if (s) { if (role === 'host') sit(me, s); else to(line, { t: 'side', team: s }); } else if (k && role === 'host') { const v = b.dataset.v; set[k] = /armies|pals|goal|bots/.test(k) ? +v : v; const { map, ...keep } = set; store.set('lobby', JSON.stringify(keep)); reseat(); tell(); }
    else if (a === 'open') open(); else if (a === 'join') join(code); else if (a === 'copy') { const u = link(); navigator.clipboard?.writeText(u).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = u; }); } else if (a === 'start') launch(); else if (a === 'leave') { leave(); o.page('pMain'); } else if (a === 'play') o.menu(false); else if (a === 'back') { err = ''; o.page('pMain'); } });
  const link = () => location.origin + location.pathname + '#join=' + code + (/local/.test(location.hash) ? '&local' : '');

  // ------------------------------------------------------------------ sides
  function sit(p, t) { if (!sidesOf(set).includes(t) || at(t).length >= 4) return; if (live && role === 'host') return change(p, t); p.team = t; tell(); }
  /** everybody has a side that exists: newcomers go where the fewest are */
  function reseat() { const S = sidesOf(set); for (const p of players) if (S.length && !S.includes(p.team)) p.team = [...S].sort((a, b) => at(a).length - at(b).length)[set.kind === 'last' ? 0 : 0]; }
  function tell() { all({ t: 'lobby', players: pub(), set, live }); draw(); names(); }
  /** a purse for everybody: the first of a team has the one with its name, the next have a number behind it */
  function purses() { const n = {}; for (const p of players) { if (p.off || !p.team) { p.w = null; continue; } const i = n[p.team] = (n[p.team] ?? -1) + 1; p.w = i ? `${p.team}:${i}` : p.team; } return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v + 1])); }

  // ------------------------------------------------------------------ the host
  async function open(again) {
    err = ''; busy = again ? '' : 'open'; code = again?.code || newCode(); set = again?.set || defaults(); draw();
    try { room = await openRoom(code, { line: hello, tries: again ? 30 : 2 }); } catch (e) { busy = ''; err = e.type === 'browser-incompatible' ? 'This browser cannot connect to other players.' : 'No connection to the meeting service. Check your internet and try again.'; code = ''; draw(); return false; }
    busy = ''; role = 'host'; me = { id: key, name: myName(), team: 'blue', host: 1 }; players = again ? again.players.map(p => p.id === key ? Object.assign(me, p) : { ...p, off: 1 }) : [me]; pump(); reseat(); tell(); return true;
  }
  function hello(l) {
    lines.set(l.id, l); l.onmessage = m => { if (typeof m !== 'string') return; let d; try { d = JSON.parse(m); } catch { return; } hear(l, d); }; l.onclose = () => { lines.delete(l.id); if (l.p && l.p.line === l) { l.p.line = null; bye(l.p); } };
  }
  function hear(l, d) {
    const p = l.p; if (d.t === 'hi') {
      if (d.v !== VER) { to(l, { t: 'no', why: 'Your game has another version than the host. Reload the page (Ctrl+F5), both of you.' }); return setTimeout(() => l.close(true), 800); } let q = players.find(q => q.id === d.id); if (!q && players.filter(q => !q.off).length >= MAX) { to(l, { t: 'no', why: 'This lobby is full.' }); return setTimeout(() => l.close(true), 800); }
      const back = !!q; if (!q) players.push(q = { id: String(d.id).slice(0, 12), name: '', team: null }); q.name = clean(d.name) || 'Player'; if (q.line && q.line !== l) q.line.close(true); q.line = l; q.off = 0; q.ready = 0; l.p = q; reseat(); if (live) { if (!settle(q)) { to(l, { t: 'lobby', players: pub(), set, live, note: 'full' }); return tell(); } } tell(); if (live) to(l, go(q)); else if (!back) say(`${q.name} is here`); return; }
    if (!p) return; switch (d.t) {
      case 'side': sit(p, d.team); break; case 'name': p.name = clean(d.name) || 'Player'; tell(); break;
      case 'ready': if (!live) break; if (!rec) { p.early = l; break; } p.ready = 1; p.eye = { x: 0, y: 60, z: 0 }; rec.eyes.length = 0; for (const q of players) if (q.eye && q.line) rec.eyes.push(q.eye); l.send(JSON.stringify({ t: 'world', w: rec.world() })); to(l, light()); to(l, { t: 'time', k: time.target }); rec.fresh(); feed(`${esc(p.name)} joins the battle`); names(); break;
      case 'bye': l.close(); break; case 'eye': if (p.eye) { p.eye.x = +d.x || 0; p.eye.y = +d.y || 0; p.eye.z = +d.z || 0; } break;
      case 'cmd': if (live && p.ready) o.act(p, d.fn, Array.isArray(d.a) ? d.a : [], d.sel, d.team); break; case 'take': if (live) grab(p, d.id); break; case 'fly': if (p.unit?.pilot && p.unit.alive) wish(p, d.p); break; }
  }
  /** a friend is gone. His army is not: an AI goes on with it */
  function bye(p) { p.off = 1; p.ready = 0; p.eye = null; letGo(p); if (rec) { rec.eyes.length = 0; for (const q of players) if (q.eye) rec.eyes.push(q.eye); } if (live) { if (war.game && p.w) { war.game.takeOver(p.w, true); say(`${p.name} left. An AI goes on for them`); } else say(`${p.name} left`); } else { players = players.filter(q => q !== p); if (code) say(`${p.name} left`); } tell(); }
  /** in the middle of a battle: his old purse, or one that an AI holds at the moment */
  function settle(p) { const G = war.game; if (!G) return true; const mine = p.w && G.all.includes(p.w) && !players.some(q => q !== p && q.w === p.w && !q.off); if (!mine) { const free = G.all.filter(w => !players.some(q => q !== p && q.w === w && !q.off)), w = free.find(w => w.split(':')[0] === p.team && !(G.kind === 'last' && G.home !== p.team)) || free.find(w => !(G.kind === 'last' && w.split(':')[0] !== G.home)); if (!w) { p.w = null; return false; } p.w = w; p.team = w.split(':')[0]; } G.takeOver(p.w, false); return true; }
  function change(p, t) { say('Sides can be switched when the battle is over, or with a restart'); if (p.line) to(p.line, { t: 'say', m: 'Sides can be switched when the battle is over' }); }
  function grab(p, id) { letGo(p); const u = id && war.units.find(u => u.id === id); if (!u || !u.alive || u.pilot || u.def.id === 'hq' || war.game && (u.own || u.team) !== p.w) { if (id) to(p.line, { t: 'drop' }); return; } p.unit = u; u.pilot = newPilot(); u.held_ = p.name; if (u.squad && !u.squad.force) u.squad.lead = u; }
  function letGo(p) { const u = p.unit; p.unit = null; if (!u) return; u.held_ = null; u.pilot = null; if (u.alive) { u.nextThink = 0; if (u.def.kind === 'man') { u.up = 0; u.aim = null; u.dashing = false; } } }
  const ONCE = ['reload', 'nade', 'act', 'smoke', 'alt'];
  function wish(p, w) { const P = p.unit.pilot; for (const k in w) { const v = w[k]; if (ONCE.includes(k)) { if (v) P[k] = true; } else if (k === 'lock') { P.lock.u = v && war.units.find(u => u.id === v[0]) || null; P.lock.t = v ? v[1] : 0; } else if (k === 'mark') Object.assign(P.mark, v); else if (k === 'dir' || k === 'aim') Object.assign(P[k], v); else if (typeof v !== 'object' || k === 'art') P[k] = v; } }

  // ------------------------------------------------------------------ the start
  const go = p => ({ t: 'go', set, players: pub(), hum: set.hum, w: p.w, team: p.team });
  function launch() { if (busy) return; if (set.kind === 'last' && !at('blue').length && !at('red').length) return; reseat(); set.hum = purses(); live = true; busy = ''; for (const p of players) { p.ready = 0; p.eye = null; letGo(p); } for (const p of players) if (p.line) to(p.line, go(p)); if (set.map !== MAP.id) { live = 'travel'; return travel(); } tell(); begin(me); }
  /** another map means loading the page again: the lobby waits in this tab until then */
  function travel() { try { sessionStorage.setItem('mudline.net', JSON.stringify({ role, code, set, players: role === 'host' ? pub() : null, at: Date.now() })); } catch { } const u = role; hurry = 1; setTimeout(() => { for (const l of lines.values()) l.close(true); line?.close(true); room?.close(); o.travel(set.map, { net: 1 }); }, u === 'host' ? 350 : 50); }
  async function begin(p) {
    end(); const host = role === 'host', S = sidesOf(set), opt = { teams: S, hum: set.hum, me: p.w, team: p.team, level: set.level, army: set.army, pals: set.pals, goal: set.kind === 'last' && set.hum.red ? set.goal : 0, bots: host ? set.bots : 0, guest: !host, watch: false };
    if (host) { await o.fresh(set.kind, opt); if (!live) return; rec = record({ war, world, extra, mine: () => o.ctl.unit, send: b => { for (const q of players) if (q.ready && q.line) { const l = q.line; if (l.load() > 3e6) { q.slow = 1; continue; } if (q.slow) { if (l.load() > 2e5) continue; q.slow = 0; rec.fresh(); } l.send(b); } } }); war.record = rec; rec.clear(); quietly(rec); for (const q of players) { const l = q.early; q.early = null; if (l && l === q.line) hear(l, { t: 'ready' }); } }
    else { rep = replay({ war, world, onExtra, mine: () => o.ctl.unit }); war.remote = rep; await o.fresh(set.kind, opt); if (!rep || !line) return; rep.clear(); to(line, { t: 'ready' }); say('Waiting for the battle…'); }
    names(); draw();
  }
  let hush = []; function quietly(r) { for (const [x, k] of [[world, 'update'], [fx, 'update']]) { const f = x[k]; x[k] = (...a) => r.quiet(() => f.apply(x, a)); hush.push(() => { x[k] = f; }); } }
  function end() { if (rec) { rec.stop(); rec = null; war.record = null; } for (const f of hush) f(); hush = []; if (rep) { rep.stop(); rep = null; war.remote = null; } for (const L of lights.values()) L.off(); lights.clear(); }
  const light = () => ({ t: 'light', look: o.look, dn: R.dn.len ? [R.dn.len, +R.dn.t.toFixed(4), R.dn.storm > .4 ? 1 : 0] : null });
  /** what is the same for everybody and not a unit */
  const eyesNow = () => players.filter(p => !p.off && (p === me || p.eye)).map(p => { const u = p === me ? o.ctl.unit : p.unit, c = p === me ? R.camera.position : p.eye; return { k: players.indexOf(p), x: c.x, y: c.y, z: c.z, u: u ? u.id : 0 }; });
  function extra() { const s = {}; for (const t in T) if (war.minds[t]) { const q = war.score(t); s[t] = { l: q.lost, k: q.kills }; } const e = war.game ? war.game.mirror() : {}; e.o = world.outposts.map(f => ({ w: f.owner, p: f.progress, c: f.contest ?? -99, b: f.capBy || null })); e.s = s; e.br = world.bridges.map(b => b.alive); e.b = o.bots.join(); e.pl = eyesNow(); return e; }
  let seen = null; function onExtra(r) {
    seen = r; const G = war.game; if (G && r.money) G.follow(r); r.o?.forEach((q, i) => { const f = world.outposts[i], css = q.w ? T[q.w]?.color : null; if (!f) return; f.contest = q.c; f.capBy = q.b; if (f.owner !== q.w) { f.owner = q.w; f.setOwner(q.w, css); f.progress = q.p; if (q.p < 1) f.setProgress(q.p, q.w || q.b, T[q.w || q.b]?.color); } else if (Math.abs(f.progress - q.p) > .004) { f.progress = q.p; f.setProgress(q.p, q.w || q.b, T[q.w || q.b]?.color); } });
    for (const t in r.s) { const q = war.score(t); q.lost = r.s[t].l; q.kills = r.s[t].k; } r.br?.forEach((on, i) => { const b = world.bridges[i]; if (!b || b.alive === on) return; if (on) b.repair?.(b.maxHp); else { b.hp = 1; world.blast(b.x, b.y, b.z, 6, 20); } }); if (r.b !== r.b0) { r.b0 = r.b; o.botMark(); }
  }

  // ------------------------------------------------------------------ a guest
  async function join(c, again) {
    c = String(c || '').toUpperCase(); if (c.length !== 5) { err = 'The code has five letters.'; return draw(); } code = c; err = ''; busy = 'join'; draw(); let r; try { r = await enterRoom(c, { tries: again ? 24 : 2 }); } catch (e) { busy = ''; err = e.type === 'browser-incompatible' ? 'This browser cannot connect to other players.' : e.message === 'offline' || e.type === 'network' ? 'No connection. Check your internet and try again.' : 'Nobody is waiting in a lobby with this code. Ask your friend for a new link.'; draw(); return; }
    room = r; line = r.line; role = 'guest'; line.onclose = () => lost('The host has left'); line.onmessage = m => { if (typeof m !== 'string') { rep?.read(m); return; } let d; try { d = JSON.parse(m); } catch { return; } told(d); }; pump(); to(line, { t: 'hi', id: key, name: myName(), v: VER });
  }
  function told(d) {
    switch (d.t) { case 'no': err = d.why; leave(true); break;
      case 'lobby': { busy = ''; const was = live; players = d.players; set = d.set; me = players.find(p => p.id === key) || null; if (d.note === 'full') err = 'The battle is full. You are in when the next one starts.'; if (was && !d.live && !hurry) { live = false; end(); o.halt(); o.page('pNet', true); } live = d.live; draw(); names(); break; }
      case 'go': err = ''; live = true; set = d.set; players = d.players; me = { ...(players.find(p => p.id === key) || {}), w: d.w, team: d.team }; if (set.map !== MAP.id) return travel(); begin(me); break;
      case 'bye': if (!hurry) lost('The host has left'); break; case 'world': rep?.world(d.w); break; case 'broken': rep?.broken(d.broken); break; case 'say': say(d.m); break; case 'time': time.target = d.k; o.clock(d.k); break; case 'drop': o.ctl.drop(); break; case 'feed': feed(d.h); break;
      case 'light': if (dnOwn === null) dnOwn = R.dn.len; if (d.dn) R.dn.set(d.dn[0]).then?.(() => { if (Math.abs(R.dn.t - d.dn[1]) > .012) R.dn.seek(d.dn[1]); if ((R.dn.storm > .4) !== !!d.dn[2]) R.dn.rain(d.dn[2]); }); else { const f = () => o.setLook(d.look, true); R.dn.on ? R.dn.set(0).then(f) : f(); } break; }
  }
  function lost(m) { if (role !== 'guest') return; const on = live; leave(true); err = m + '.'; o.menu(true); o.page('pNet', true); if (on) say(m); draw(); }
  function leave(quiet) { const on = live; if (role === 'host') all({ t: 'bye' }); end(); live = false; for (const l of [...lines.values()]) l.close(true); lines.clear(); line?.close(true); line = null; room?.close(); room = null; stop?.(); stop = null; role = null; players = []; me = null; busy = ''; if (!quiet) { code = ''; err = ''; } if (dnOwn !== null) { R.dn.set(dnOwn); dnOwn = null; } if (on) o.halt(); names(); draw(); }

  // ------------------------------------------------------------------ all the time
  /** the battle goes on when this window is in the background, because the others are still in it */
  function pump() { stop?.(); stop = ticker(() => { const n = performance.now(); ticks++; if (document.hidden && live && n - o.shown() > 120) { const dt = Math.min(.1, (n - lastPump) / 1000); if (dt > 0) o.step(dt); } lastPump = n; if (role === 'guest' && line && live && n > eyeT) { eyeT = n + 100; const c = R.camera.position, r = v => Math.round(v * 10) / 10; to(line, { t: 'eye', x: r(c.x), y: r(c.y), z: r(c.z) }); } if (role === 'host' && n > lagT) { lagT = n + 12000; if (live && R.dn.on) all(light()); } if (n > watchT) { watchT = n + 4000; for (const l of [...lines.values()]) if (l.p && live && l.p.ready && n - l.heard > 15000) l.close(); } }); }
  const cmd = (fn, a = [], sel) => { if (line) to(line, { t: 'cmd', fn, a, sel: sel || 0, team: o.team }); return true; };
  /** the hands on the controls of a unit that lives on the computer of the host */
  let flyT = 0; function fly(P, u) { const n = performance.now(); if (n < flyT && !ONCE.some(k => P[k])) return; flyT = n + 45; const f = v => Math.round(v * 1000) / 1000, V = v => v && { x: f(v.x), y: f(v.y || 0), z: f(v.z) }, w = { mx: f(P.mx), mz: f(P.mz), fwd: P.fwd, turn: P.turn, side: P.side || 0, up: P.up, yaw: f(P.yaw), dir: V(P.dir), aim: V(P.aim), art: P.art ? V(P.art) : null, w: P.w, fire: P.fire, zoom: P.zoom, run: P.run, low: P.low, flat: P.flat, hold: !!P.hold, mark: V(P.mark), lock: P.lock.u ? [P.lock.u.id, f(P.lock.t)] : null }; if (P.thr !== undefined) w.thr = f(P.thr); for (const k of ONCE) if (P[k]) { w[k] = true; P[k] = false; } to(line, { t: 'fly', p: w }); }

  // ------------------------------------------------------------------ the lights of the others
  const lights = new Map(), v = new THREE.Vector3(); let glow = null; function glowTex() { if (glow) return glow; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [a, k] of [[0, 1], [.08, .95], [.16, .5], [.32, .17], [.6, .045], [1, 0]]) q.addColorStop(a, `rgba(255,246,230,${k})`); g.fillStyle = q; g.fillRect(0, 0, 128, 128); glow = new THREE.CanvasTexture(c); return glow; }
  function lamp(p) { const c = new THREE.Color(T[p.team]?.color || '#fff1d8'), m = new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }), s = new THREE.Sprite(m); m.color.set('#fff3df').lerp(c, .28); s.layers.set(1); s.userData.noMirror = true; s.frustumCulled = false; s.renderOrder = 5; R.scene.add(s); return { s, m, x: 0, y: -999, z: 0, a: 0, t: Math.random() * 9, off() { R.scene.remove(s); m.dispose(); } }; }
  function others() { if (role === 'host') return eyesNow().filter(e => players[e.k] !== me).map(e => ({ ...e, p: players[e.k] })); if (role === 'guest' && seen?.pl) return seen.pl.map(e => e && ({ ...e, p: players[e.k] })).filter(e => e && e.p && e.p.id !== key); return []; }
  function names() { const G = war.game; if (G) G.names = Object.fromEntries(players.filter(p => p.w && !p.off).map(p => [p.w, p.name])); o.refresh?.(); }
  function update(dt) {
    if (!live) { if (lights.size) { for (const L of lights.values()) L.off(); lights.clear(); } return; } const on = new Set(), c = R.camera.position;
    for (const e of others()) { const id = e.p.id; on.add(id); let L = lights.get(id); if (!L) lights.set(id, L = lamp(e.p)); const far = Math.hypot(L.x - e.x, L.y - e.y, L.z - e.z) > 90, k = far ? 1 : 1 - Math.exp(-dt * 7); L.x += (e.x - L.x) * k; L.y += (e.y - L.y) * k; L.z += (e.z - L.z) * k; L.t += dt; L.e = e; const y = L.y + Math.sin(L.t * 1.3) * .12, d = Math.hypot(L.x - c.x, y - c.y, L.z - c.z); L.a = clamp((d - 7) / 9, 0, 1); L.d = d; L.s.visible = L.a > .01; L.s.position.set(L.x, y, L.z); const z = Math.max(1.5, d * .032); L.s.scale.set(z, z, 1); const I = (R.nightK > .4 ? 2.6 : 6) * L.a; L.m.color.set('#fff3df').lerp(new THREE.Color(T[e.p.team]?.color || '#fff1d8'), .28).multiplyScalar(I); }
    for (const [id, L] of lights) if (!on.has(id)) { L.off(); lights.delete(id); }
  }
  /** their names over the picture */
  function tags(g, to2) { let any = false; for (const L of lights.values()) { if (L.a < .03 || !L.e) continue; const s = to2(L.x, L.y, L.z); if (s.back) continue; any = true; const n = L.e.p.name, r = Math.max(9, Math.min(26, 700 / L.d)); g.globalAlpha = L.a; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 18px "Saira Condensed","Arial Narrow",sans-serif'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = '#15120dbb'; g.strokeText(n, s.x, s.y - r - 12); g.fillStyle = '#f0ebde'; g.fillText(n, s.x, s.y - r - 12); const w = g.measureText(n).width / 2; g.fillStyle = T[L.e.p.team]?.color || '#f0ebde'; if (set?.kind !== 'sandbox') g.fillRect(s.x - w, s.y - r - 2, w * 2, 3); g.globalAlpha = 1; g.textAlign = 'left'; } return any; }

  /** the page was opened with a link, or again because of another map */
  async function arrive() {
    let g = null; try { g = JSON.parse(sessionStorage.getItem('mudline.net') || 'null'); sessionStorage.removeItem('mudline.net'); } catch { } if (g && Date.now() - g.at < 240000) { hurry = 0; if (g.role === 'host') { set = g.set; if (!await open(g)) return; live = true; set.hum = g.set.hum; tell(); await begin(me); setTimeout(() => { if (live) for (const p of players) if (p.off && p.w && war.game) war.game.takeOver(p.w, true); }, 60000); } else { o.page('pNet', true); await join(g.code, true); } return true; }
    const m = location.hash.match(/join=([A-Za-z0-9]{5})/); if (m) { code = m[1].toUpperCase(); o.page('pNet', true); draw(); if (store.get('name', '')) join(code); else { err = ''; $('nName')?.focus(); } return true; } return false;
  }
  addEventListener('pagehide', () => { if (hurry) return; if (role === 'guest' && line) to(line, { t: 'bye' }); else if (role === 'host') all({ t: 'bye' }); });
  return { get on() { return !!role && !!live; }, get lobby() { return !!role; }, get host() { return role === 'host' && !!live; }, get guest() { return role === 'guest' && !!live; }, get kind() { return set?.kind; }, draw, cmd, fly, take: u => to(line, { t: 'take', id: u ? u.id : 0 }), update, tags, leave, arrive, get bots() { return seen?.b ? seen.b.split(',') : []; }, look() { if (role === 'host' && live) all(light()); }, time(k) { if (role === 'host' && live) all({ t: 'time', k }); }, say(p, m) { if (p.line) to(p.line, { t: 'say', m }); }, nameOf: w => players.find(p => p.w === w && !p.off)?.name || null,
    /** after the end: everybody back to the table, to switch sides or play again */
    again() { if (role === 'host') { live = false; for (const p of players) { p.ready = 0; p.eye = null; letGo(p); } players = players.filter(p => !p.off); end(); o.halt(); tell(); } o.menu(true); o.page('pNet', true); draw(); }, get rec() { return rec; }, get rep() { return rep; }, get players() { return players; }, launch, get code() { return code; }, get set() { return set; }, open, join, sit: t => role === 'host' ? sit(me, t) : to(line, { t: 'side', team: t }), retell: tell };
}
