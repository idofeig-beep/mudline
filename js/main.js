// Boot, main loop and glue between the world, the units and the interface.
import { lite, mobile, phone, tablet, kind, inApp } from './device.js';
import * as THREE from 'three';
import { createRender } from './render.js';
import { createWorld } from './world.js';
import { createFx } from './fx.js';
import { createAudio } from './audio.js';
import { createCam } from './camera.js';
import { createWar } from './war.js';
import { createUI } from './ui.js';
import { turn } from './work.js';
import { createBeacons } from './beacon.js';
import { createUnder } from './under.js';
import { createDayNight } from './daynight.js';
import { MAP, asset } from './maps.js';
import { startSheets, endSheets } from './textures.js';
import { count, told } from './count.js';
import { stat } from './stats.js';

const PERF = location.hash === '#perf', TEST = navigator.webdriver, $ = i => document.getElementById(i);
// Settings are kept twice: in the storage that all games of this site share (another one may fill it up or empty it) and in a cookie that belongs to this game alone
const keep = {}, PLAIN = k => k !== 'save' && k !== 'trace' && k !== 'boot'; try { const m = document.cookie.match(/(?:^|; )mudline=([^;]*)/); if (m) Object.assign(keep, JSON.parse(decodeURIComponent(m[1]))); } catch {}
const store = { get(k, d) { let v = null; try { v = localStorage.getItem('mudline.' + k); } catch {} return v ?? (PLAIN(k) ? keep[k] : undefined) ?? d; },
  set(k, v) { v = String(v); let ok = false; try { localStorage.setItem('mudline.' + k, v); ok = true; } catch { if (k !== 'trace') try { localStorage.removeItem('mudline.trace'); localStorage.setItem('mudline.' + k, v); ok = true; } catch {} } if (PLAIN(k)) { keep[k] = v; try { document.cookie = `mudline=${encodeURIComponent(JSON.stringify(keep))}; path=${location.pathname.replace(/[^/]*$/, '')}; max-age=34560000; SameSite=Lax`; } catch {} } return ok; },
  /** does this browser keep anything at all? */
  works() { let a = false; try { localStorage.setItem('mudline.probe', '1'); a = localStorage.getItem('mudline.probe') === '1'; localStorage.removeItem('mudline.probe'); } catch {} return a || /(?:^|; )mudline=/.test((() => { try { document.cookie = 'mudline_p=1; max-age=60'; return document.cookie.replace('mudline_p=', 'mudline='); } catch { return ''; } })()); } };
try { navigator.storage?.persist?.(); } catch {}
const mark = t => { if (location.hash !== '#perf') return; const l = Math.round(performance.now()) + ' ' + t; console.log('# ' + l); store.set('trace', (store.get('trace', '') + l + '\n').slice(-9000)); }; // survives a frozen page; read it with #trace in another tab
const bar = (p, t) => { if (t) mark('load ' + t); $('lb').setAttribute('transform', `translate(${p * 560} ${112 - p * 118})`); // the mud rises in the logo
  if (t) $('lt').textContent = t; };
// lets the browser show the new text before the next heavy piece of work starts
const paint = () => document.hidden ? turn() : new Promise(r => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 120); });
const fail = (m, e) => { failed = true; clearTimeout(slow); console.error(e); window.FAIL = String(e?.stack || e).slice(0, 600); $('lt').textContent = m; $('lt').style.color = '#ff8a4a'; };

let failed = false, slow = 0;
// a start that froze leaves this note behind; the next start then takes the lightest road
const froze = !TEST && Date.now() - store.get('boot', 0) < 864e5 && store.get('boot', 0) > 0, bootDone = () => { clearTimeout(slow); try { localStorage.removeItem('mudline.boot'); } catch {} };
const easy = () => { if (!$('lt')) return; const b = document.createElement('button'); b.id = 'easy'; b.textContent = 'Start with light graphics'; b.onclick = () => { store.set('boot', Date.now()); removeEventListener('pagehide', leave); location.reload(); }; if (!$('easy')) $('lt').after(b); }, leave = () => { if (performance.now() < 40000) bootDone(); };

async function start() {
  if (location.hash === '#trace') { $('load').innerHTML = '<pre style="font:14px/1.35 monospace;white-space:pre-wrap;user-select:text"></pre>'; $('load').firstChild.textContent = store.get('trace', 'empty'); return; }
  if (location.hash === '#perf') store.set('trace', '');
  if ($('lt')) $('lt').textContent = MAP.load || 'Loading'; const canvas = $('view');
  let R; if (!TEST) { store.set('boot', Date.now()); addEventListener('pagehide', leave); slow = setTimeout(easy, 30000); }
  const wish = store.get('q', ''), auto = !wish || wish === 'auto', quality = TEST ? /lite/.test(location.search) ? 'low' : 'medium' : froze || mobile && auto ? 'low' : auto ? 'medium' : wish, go = (() => { try { return !!sessionStorage.getItem('mudline.go'); } catch { return false; } })(); // the menu opens with the graphics it keeps: what the player chose, or what fits this graphics card
  if (!TEST) { startSheets(); // the big files start on their way now and not one after another
    const at = f => new URL('../assets/' + f, import.meta.url).href; for (const u of ['mod_c.webp', 'mod_n.webp', 'models.json', 'plants_c.webp', 'plants_n.webp', 'imp_c.webp', 'imp_n.webp', 'imp.json', 'blast_a.webp', 'blast_b.webp', 'smoke_a.webp', 'smoke_b.webp', 'glow.webp', 'holes_c.webp', 'holes_n.webp', 'waves.webp'].map(asset).concat(['snd/snd0.bin', 'snd/snd1.bin', 'units/detail.webp', 'units/camo.webp', 'units/soldier.bin', 'units/weapons.bin', 'units/weapons_far.bin', 'units/fut_men.bin', 'units/alien_men.bin', 'units/waste_men.bin'].map(at))) fetch(u, { priority: 'low' }).then(r => r.blob()).catch(() => {}); }
  try { R = createRender({ canvas, quality }); } catch (e) { return fail('This game needs WebGL 2. Turn on hardware acceleration in your browser, then reload.', e); }
  R.lowMem = lite; R.early(); if (!go) stat.loading(froze);
  if (R.gpu.soft) { const t = / Claude\//.test(navigator.userAgent) ? 'This window is not using your graphics card, so the game will be very slow here. Copy the link and open it in Chrome or Edge instead.' : 'Your browser is not using your graphics card, so the game will be very slow. Turn on “graphics acceleration” in the browser settings, then restart the browser.'; for (const i of ['soft', 'soft2']) { $(i).textContent = t; $(i).hidden = false; } }
  canvas.addEventListener('webglcontextlost', () => { if (!$('load')) return; fail('Your graphics card ran out of room while loading.', 'context lost'); easy(); });
  R.resize(innerWidth, innerHeight);
  if (location.hash === '#perf') { const n = () => R.renderer.info.programs?.length, rr = R.render, ca = R.renderer.compileAsync.bind(R.renderer); R.render = d => { const a = performance.now(); rr(d); const m = performance.now() - a; if (m > 300) mark(`render call ${m | 0} ms, programs ${n()}`); }; R.renderer.compileAsync = (...a) => { const t = performance.now(), q = ca(...a); mark(`compileAsync submitted ${performance.now() - t | 0} ms, programs ${n()}`); return q.then(v => { mark('compileAsync finished ' + (performance.now() - t | 0)); return v; }); }; }
  const world = await createWorld({ R, onProgress: (p, t) => bar(p * .7, t === 'Ready' ? '' : t) });
  R.dn = createDayNight(R); const audio = createAudio({ R, world });
  const fx = createFx({ R, world, audio });
  const cam = createCam({ R, world, dom: canvas });
  world.link({ fx, audio, cam }); const under = createUnder({ R, world, audio, cam });
  R.early(); R.need = [...R.renderer.info.programs]; /* the menu waits for these; soldiers and their like may take longer */ const war = await createWar({ R, world, fx, audio, cam, onProgress: (p, t) => bar(.7 + p * .18, t === 'Ready' ? '' : t) });
  mark('war done'); bar(.88, 'Preparing graphics'); await paint(); R.onWarm = k => bar(.88 + .1 * k, `Preparing graphics ${Math.round(k * 100)}%`);
  if (TEST) { await world.vis.props.ruins(); await R.ready(); R.onWarm = null; endSheets(); }
  cam.enabled = TEST; const time = { scale: 1, target: 1 };
  R.closest = p => { let m = 99; for (const u of war.units) { const q = u.pos, d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) - (u.def.radius || 2) - 1; if (d < m) m = d; } return m; };
  cam.where = war.at; const core = {}; const beacons = createBeacons(R);
  const ui = createUI({ beacons, R, world, fx, audio, cam, war, time, store, THREE, core });

  const lap = {}; let lt = 0; const L = PERF ? n => { const t = performance.now(); if (n) lap[n] = t - lt; lt = t; } : () => {}; // time per part, only with #perf
  let shown = 0; const step = dt => { // dt = real seconds
    time.scale += (time.target - time.scale) * Math.min(1, dt * 8); if (Math.abs(time.scale - time.target) < .01) time.scale = time.target;
    R.timeScale = time.scale; const sdt = dt * time.scale;
    audio.setTimeScale(time.scale); L();
    const late = cam.late; if (!late) cam.update(dt); L('cam');
    if (sdt > 0) war.update(sdt); else war.view?.update(0, war.alpha ?? 1); /* paused: what is put down now must still appear, and the camera may move */ if (late) cam.update(dt); cam.rig?.post(dt); L('war');
    R.dn.update(sdt); world.update(sdt, R.camera); under.step(dt); L('world'); fx.update(sdt, R.camera); L('fx'); audio.update?.(dt, R.camera); L('audio');
    ui.update(dt); L('ui');
  };
  step.lap = lap; core.step = step; core.shown = () => shown;
  const draw = PERF ? dt => { const t = performance.now(); R.render(dt); draw.ms = performance.now() - t; } : dt => R.render(dt);
  if (TEST) { Object.assign(window, { G: { R, world, fx, audio, cam, war, ui, time, THREE, step, draw } }); step(1 / 60); $('load').remove(); return; }
  // all the heavy work is done while the loading picture is up, so nothing stutters in the menu or in a battle
  R.autoQuality = false; audio.unlock(); ui.music.lobby(true); // the track of the menu starts as soon as the browser allows it
  if (mobile) { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { } } // iPhones: sound also when the switch at the side is on silent
  const id = R.gpu.name + '|2', was = store.get('fit', '').split('~'), known = auto && was[0] === id; if (R.gpu.soft && !froze) R.setQuality('low'); else if (known && !froze && !mobile) { R.room = +was[2] || 1; R.setQuality(R.best = was[1]); R.resize(innerWidth, innerHeight); } /* first the right quality, then the shaders: they are built for it */ R.onWarm = k => bar(.88 + .07 * k, `Preparing graphics ${Math.round(k * 100)}%`);
  await ui.cycle(); await world.vis.props.ruins(); await R.ready(); R.onWarm = null; endSheets(); mark('all shaders'); bar(.96, 'Bringing in the vehicles'); await Promise.race([war.view.all, new Promise(r => setTimeout(r, 12000))]); mark('vehicles');
  if (mobile && auto) ui.applyOwn(); else if (!froze && !R.gpu.soft) { const room = +store.get('room', 0);
    if (!auto) { if (room > 0) R.room = room; R.resize(innerWidth, innerHeight); if (R.quality !== wish) R.setQuality(wish); }
    else if (known) R.autoQuality = true;
    else { bar(.98, 'Choosing the best graphics for this computer'); await paint(); await R.autodetect(); store.set('room', R.room); store.set('fit', [id, R.quality, R.room].join('~')); R.autoQuality = true; if (R.quality !== quality) await R.warm(); }
    ui.applyOwn(); }
  for (let i = 0; i < 3; i++) { step(1 / 60); draw(1 / 60); await paint(); } mark('first frame ' + R.quality); ui.optMarks(); bar(1, 'Ready'); clearTimeout(slow); bootDone(); core.done = true; mark('menu'); if (!go) stat.ready(R);
  if (froze && !R.gpu.soft && !mobile) $('froze').hidden = false;
  if (!go) count('/mudline', 'Opened the game'); if (told) ui.say(told === 'on' ? 'Your own visits are not counted any more' : 'Your visits are counted');
  if (audio.ctx && audio.ctx.state !== 'running') { // no browser lets a page make a sound before the first click: so that click opens the menu, and the music is there from its first moment
    const t = $('lt'); t.textContent = mobile ? 'Tap to start' : 'Click to start'; t.classList.add('tap'); await new Promise(r => { let w = 0; const E = mobile ? ['touchend', 'click', 'keydown'] : ['pointerdown', 'keydown'], f = () => { for (const e of E) removeEventListener(e, f); clearInterval(w); audio.unlock(); r(); }; for (const e of E) addEventListener(e, f); w = setInterval(() => { if (audio.ctx.state === "running") f(); }, 200); }); t.textContent = ''; }
  ui.arrive(); $('load').classList.add('off'); setTimeout(() => $('load')?.remove(), 1200);
  let rw = innerWidth, rh = innerHeight; const fit = () => { if (innerWidth === rw && innerHeight === rh || !innerWidth) return; rw = innerWidth; rh = innerHeight; R.resize(rw, rh); }; addEventListener('resize', fit);
  if (mobile) phones(fit);
  function phones(fit) {
    for (const n of ['orientationchange', 'pageshow']) addEventListener(n, () => { for (const t of [60, 300, 900]) setTimeout(fit, t); }); globalThis.visualViewport?.addEventListener('resize', fit); // some phones tell the new size late
    let lock = null; const wake = async () => { try { if (!document.hidden && !document.body.classList.contains('menu') && (!lock || lock.released)) lock = await navigator.wakeLock?.request('screen'); } catch { } }; setInterval(wake, 5000); // the screen stays on during a battle
    document.addEventListener('visibilitychange', () => { if (document.hidden) { audio.ctx?.suspend?.(); if (!document.body.classList.contains('menu') && !ui.net?.on) ui.menu(true); } else { audio.unlock(); fit(); } }); // a call or another app: the battle waits in the menu
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); try { ui.save(); } catch { } const d = document.createElement('div'); d.id = 'gate'; d.innerHTML = '<p>Your phone needed the memory for something else. Your battle is saved</p><button>Continue</button>'; d.lastChild.onclick = () => location.reload(); document.body.append(d); });
  }
  let last = performance.now(); const idle = () => R.gpu.soft && !cam.enabled && performance.now() - shown < 4000; // without a graphics card the menu background is a still picture, so the buttons stay quick
  // phones: when the picture is slow for some seconds it is drawn with fewer pixels, step by step. Computers keep their sharpness
  let was_ = last, eT = 0, eN = 0; const ease = d => { if (d > .4) return; eT += d; eN++; if (eT < 4) return; const ms = eT / eN * 1000; eT = eN = 0; if (ms > 36 && R.room > .5 && !R.own) { R.room = Math.max(.5, R.room * .85); R.resize(rw = innerWidth, rh = innerHeight); } };
  const loop = t => { requestAnimationFrame(loop); const dt = Math.min(.05, Math.max(.001, (t - last) / 1000)); ui.frame((t - last) / 1000); last = t; if (document.hidden || idle()) return; if (mobile) ease((t - was_) / 1000); was_ = t; const w0 = performance.now(); R.crowd += (Math.max(war.busy || 0, R.strain) - R.crowd) * Math.min(1, dt * .7); step(dt); const d0 = performance.now(); draw(dt); shown = performance.now(); R.drawMs = shown - d0; R.workMs += (shown - w0 - R.workMs) * .06; };
  requestAnimationFrame(loop);
  window.MUDLINE = { R, world, war, fx, cam, audio, time, ui };
  if (location.hash === '#perf') { perf(R, ui, step, draw); }
}
// Developer read-out: open the page with #perf to run battles and measure real frame cost (works in a background tab too).
async function perf(R, ui, step, draw) {
  const { war } = window.MUDLINE, all = ['rifleman', 'gunner', 'antitank', 'medic', 'sniper', 'abrams', 't90', 'btr', 'gepard', 'howitzer', 'apache', 'hind', 'f22', 'su35'];
  async function testBattle(k) { ui.menu(false); ui.reset(); await war.preload(all); const A = k > 1 ? [['blue', -430, 300], ['red', 330, -470], ['green', 420, 400]] : [['blue', -470, 300], ['red', -400, 130]]; for (const [t, x, z] of A) for (const [i, n] of [['rifleman', 8], ['gunner', 2], ['antitank', 2], ['medic', 1], ['sniper', 1], [t === 'red' ? 't90' : 'abrams', 3], ['btr', 1], ['gepard', 1], ['howitzer', 1], [t === 'red' ? 'hind' : 'apache', 1], [t === 'red' ? 'su35' : 'f22', 1]]) ui.put(i, t, x + (Math.random() - .5) * 50, z + (Math.random() - .5) * 50, 0, n, true); ui.setCine(true); }
  const d = document.createElement('pre'); d.style.cssText = 'position:fixed;left:16px;top:90px;margin:0;font:600 15px/1.4 monospace;background:#000c;padding:10px;z-index:9;color:#fff;max-width:96vw;white-space:pre-wrap'; document.body.append(d);
  const gl = R.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), px = new Uint8Array(4), nap = async () => { for (let i = 0; i < 4; i++) await turn(); }, sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  d.textContent = `${x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '?'}  ${gl.drawingBufferWidth}x${gl.drawingBufferHeight}\n`; R.autoQuality = false;
  mark('ready quality ' + R.quality + ' ' + JSON.stringify(R.getOptions?.()));
  const progs = () => R.renderer.info.programs?.length;
  const raf = () => new Promise(r => requestAnimationFrame(r)); R.autoQuality = true;
  for (const [b, q] of [[1, 'high'], [5, 'high'], [5, 'ultra']]) { // the real game loop is running: record its frame pacing
    let seen = 0, on = true; const tick = () => { seen++; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); await new Promise(r => setTimeout(r, 1500)); on = false; mark(`frames offered in 1.5 s: ${seen}, hidden ${document.hidden}`);
    if (seen < 24 || document.hidden) { // the window is covered, so the browser sends no frames: drive them by hand and wait for the card each time
      R.setQuality(q); await testBattle(b); const T = [], C = []; for (let i = 0; i < 1500; i++) { const a = performance.now(); step(1 / 60); const m = performance.now(); draw(1 / 60); R.renderer.setRenderTarget(null); sync(); T.push(performance.now() - a); C.push(m - a); if (i % 10 === 9) await turn(); } T.splice(0, 300); C.splice(0, 300); T.sort((x, y) => x - y); C.sort((x, y) => x - y);
      mark(`COVERED ${q} battle ${b}: whole frame median ${T[600].toFixed(1)} ms, 99% ${T[1188].toFixed(1)}, max ${T.at(-1).toFixed(0)}; battle logic median ${C[600].toFixed(1)}, 99% ${C[1188].toFixed(1)}, max ${C.at(-1).toFixed(0)} | ${war.units.length} units ${R.stats.w}x${R.stats.h}`); continue; }
    R.setQuality(q); await testBattle(b); for (let i = 0; i < 400; i++) await raf(); const t = [], bad = []; let l = await raf(); const t0 = l;
    while (l - t0 < 20000) { const n = await raf(); t.push(n - l); if (n - l > 24) bad.push(`${Math.round(n - l)}(${Object.entries(step.lap).filter(v => v[1] > 3).map(v => v[0] + v[1].toFixed(0)).join('+')}${draw.ms > 5 ? '+draw' + draw.ms.toFixed(0) : ''})`); l = n; }
    const o = [...t].sort((a, b) => a - b); mark(`LIVE ${q} battle ${b}: hidden ${document.hidden}, ${(t.length / 20).toFixed(0)} fps, median ${o[o.length >> 1].toFixed(1)} 99% ${o[Math.floor(o.length * .99)].toFixed(1)} max ${o.at(-1).toFixed(0)}; over 24 ms: ${bad.length}: ${bad.slice(0, 40).join(' ')} | ${war.units.length} units, scale ${R.scale.toFixed(2)} ${R.quality} ${R.stats.w}x${R.stats.h}`);
  }
  // GPU time of every single pass, from timer queries
  const T = gl.getExtension('EXT_disjoint_timer_query_webgl2'), old = R.renderer.render.bind(R.renderer), qs = [], sum = {};
  if (T) {
    R.renderer.render = (sc, cm) => { const rt = R.renderer.getRenderTarget(), n = (R.phase || sc.children?.[0]?.material?.name || sc.material?.name || sc.name || sc.type || 'pass') + ' ' + (rt ? rt.width + 'x' + rt.height : 'screen'), q = gl.createQuery(); gl.beginQuery(T.TIME_ELAPSED_EXT, q); old(sc, cm); gl.endQuery(T.TIME_ELAPSED_EXT); qs.push([n, q]); };
    const t0 = performance.now(); for (let i = 0; i < 60; i++) { step(1 / 60); draw(1 / 60); if (i % 6 === 5) { gl.finish(); await nap(8); } } const wall = performance.now() - t0;
    for (const e = performance.now() + 600; performance.now() < e;) await turn(); R.renderer.render = old; let tot = 0;
    for (const [n, q] of qs) { if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) continue; const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / 60; sum[n] = (sum[n] || 0) + ms; tot += ms; }
    d.textContent += `GPU ${tot.toFixed(1)} ms per frame (wall ${(wall / 60).toFixed(1)}): ` + Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([n, v]) => `${n} ${v.toFixed(2)}`).join(' | ') + '\n';
    const a = performance.now(); for (let i = 0; i < 30; i++) draw(1 / 60); d.textContent += `CPU submit ${((performance.now() - a) / 30).toFixed(1)} ms\n`;
  }
  mark(d.textContent); for (const q of ['medium', 'low', 'high']) { let a = performance.now(); R.setQuality(q); for (let i = 0; i < 3; i++) draw(1 / 60); sync(); const t1 = performance.now() - a; a = performance.now(); for (let i = 0; i < 40; i++) draw(1 / 60); sync(); mark(`switch to ${q} ${t1.toFixed(0)} ms, then ${((performance.now() - a) / 40).toFixed(1)} ms per frame, programs ${progs()}`); await nap(20); }
  d.textContent += 'done'; mark('done');
}
start().catch(e => { if (failed) return; fail('Part of the game did not load. Check your connection and reload the page.', e); easy(); });
