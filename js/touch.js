// touch.js: playing with fingers. On the battlefield: one finger moves over the map, two fingers zoom, turn and tilt, a tap is a click,
// a long press sends the selected units there. In control of a unit: the left thumb walks, the right thumb aims.
// It turns fingers into the same mouse events and keys that the rest of the game already understands. A real mouse is left alone.
import { touch } from './gate.js';
const cv = document.getElementById('view'), pad = document.getElementById('pad'), B = document.body.classList, F = new Map(); let G = null, mode = '', timer = 0, two = null, vx = 0, vy = 0, lastT = 0, boxOn = false;
const mine = e => e.isTrusted && e.pointerType === 'touch' && (e.target === cv || F.has(e.pointerId) || !!e.target.closest?.('#pad'));
const fake = (type, x, y, o = {}) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, ...o }));
const click = (x, y, o) => { fake('pointermove', x, y, { buttons: 0 }); fake('pointerdown', x, y, o); fake('pointerup', x, y, { ...o, buttons: 0 }); cv.dispatchEvent(new PointerEvent('pointerleave')); }, buzz = n => { try { navigator.vibrate?.(n); } catch { } };
const key = (code, type = 'keydown') => dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
const ctl = () => G?.ctl()?.unit ? G.ctl() : null;

/* ---- the battlefield ---- */
function down(e) {
  if (ctl()) return stickDown(e); const f = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }; F.set(e.pointerId, f); clearTimeout(timer); vx = vy = 0;
  if (F.size === 1) {
    G.cam.halt(); if (boxOn) { mode = 'box'; fake('pointerdown', f.x, f.y, { button: 2, buttons: 2, shiftKey: true }); return; }
    mode = 'tap'; timer = setTimeout(() => { timer = setTimeout(() => { if (mode !== 'tap') return; mode = 'held'; buzz(14); click(f.x, f.y, { button: 2, buttons: 2 }); }, 50); }, 390); // the second wait lets a finger that is already gone be heard first when the phone is busy
  } else if (F.size === 2) { if (mode === 'box') fake('pointerup', f.x, f.y, { button: 2 }); mode = 'two'; two = pair(); } else mode = 'many';
}
function pair() { const [a, b] = [...F.values()]; return { d: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
function move(e) {
  const f = F.get(e.pointerId); if (!f) return; if (f.pad) return stickMove(e, f); const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
  if (mode === 'box') return fake('pointermove', f.x, f.y, { buttons: 2, shiftKey: true });
  if (mode === 'tap' && Math.hypot(f.x - f.x0, f.y - f.y0) > 11) { mode = 'pan'; clearTimeout(timer); }
  if (mode === 'pan') { G.cam.pan(dx, dy); const n = performance.now(), k = Math.min(1, (n - lastT) / 60), dt = Math.max(4, n - lastT) / 1000; lastT = n; vx += (dx / dt - vx) * k; vy += (dy / dt - vy) * k; }
  else if (mode === 'two' && F.size === 2) { const q = pair(), da = Math.atan2(Math.sin(q.a - two.a), Math.cos(q.a - two.a)); G.cam.pinch(q.d / two.d, da, q.x - two.x, q.y - two.y); two = q; }
}
function up(e) {
  const f = F.get(e.pointerId); if (!f) return; F.delete(e.pointerId); if (f.pad) return stickUp(f); clearTimeout(timer); const off = e.type === 'pointercancel';
  if (mode === 'box') { fake('pointerup', f.x, f.y, { button: 2, shiftKey: true }); if (!off) box(false); }
  else if (mode === 'tap' && !off) click(f.x0, f.y0); else if (mode === 'pan' && performance.now() - lastT < 60) G.cam.fling(vx, vy);
  if (F.size === 0) mode = ''; else if (mode === 'two' || mode === 'many') mode = F.size === 2 ? (two = pair(), 'two') : 'rest';
}
function box(on) { boxOn = on; document.getElementById('bBox').classList.toggle('on', on); if (on) { G.cam.halt(); G.say('Drag a box over your units'); } }

/* ---- in control of a unit ---- */
let stick = null, held = {}, shown = null; const S = pad.querySelector('.stick'), K = S.firstElementChild, WASD = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft'];
function stickDown(e) {
  const c = ctl(), b = e.target.closest?.('button'), f = { pad: 'aim', x: e.clientX, y: e.clientY, b }; F.set(e.pointerId, f);
  if (b) { b.classList.add('in'); const k = b.dataset.k; if (k === 'fire') { f.pad = 'fire'; c.press(0, true); } else if (k === 'sight') { f.pad = 'btn'; held.sight = !held.sight; b.classList.toggle('on', held.sight); c.press(2, held.sight); } else { f.pad = 'btn'; f.k = k; key(k); if (k === 'KeyV' || k === 'Tab') { key(k, 'keyup'); f.k = ''; } } return; }
  if (!stick && e.clientX < innerWidth * .46 && e.clientY > innerHeight * .3) { f.pad = 'stick'; stick = f; f.x0 = Math.max(70, e.clientX); f.y0 = Math.min(innerHeight - 70, e.clientY); S.style.left = f.x0 + 'px'; S.style.top = f.y0 + 'px'; S.classList.add('in'); }
}
function stickMove(e, f) {
  const c = ctl(), dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY; if (!c || f.pad === 'btn') return;
  if (f.pad !== 'stick') return c.aim(dx * 2.5, dy * 2.2);
  let x = f.x - f.x0, y = f.y - f.y0; const L = Math.hypot(x, y) || 1, m = Math.min(1, 52 / L); K.style.transform = `translate(${x * m}px,${y * m}px)`; x /= L; y /= L; const on = L > 13, w = [on && y < -.38, on && y > .38, on && x < -.38, on && x > .38, L > 74 && y < .3]; WASD.forEach((k, i) => c.hold(k, w[i])); S.classList.toggle('run', w[4]);
}
function stickUp(f) { const c = ctl(); f.b?.classList.remove('in'); if (f.pad === 'fire') c?.press(0, false); if (f.k) key(f.k, 'keyup'); if (f === stick) { stick = null; S.classList.remove('in', 'run'); K.style.transform = ''; for (const k of WASD) c?.hold(k, false); } }
function clear() { for (const f of F.values()) if (f.pad) stickUp(f); F.clear(); clearTimeout(timer); mode = ''; held = {}; pad.querySelector('[data-k=sight]').classList.remove('on'); }

for (const [n, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]) addEventListener(n, e => { if (!G || !mine(e)) return; e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); if (n === 'pointerdown') { document.activeElement?.blur?.(); try { cv.setPointerCapture(e.pointerId); } catch { } } f(e); }, { capture: true, passive: false });
for (const n of ['blur', 'pagehide', 'orientationchange']) addEventListener(n, () => { if (F.size) clear(); }); document.addEventListener('visibilitychange', () => { if (F.size) clear(); });

export function startTouch(o) { // o: { cam, audio, say, ctl() }
  G = o; if (!touch) return;
  for (const n of ['touchend', 'click']) addEventListener(n, () => o.audio.unlock(), { capture: true, passive: true }); // phones stop the sound for calls and other apps, the next touch brings it back
  document.getElementById('bBox').onclick = () => box(!boxOn);
  // a long press on a unit card tells what it is
  let hold = 0, tip = false, at = 0; const cards = document.getElementById('cards'), end = e => { clearTimeout(hold); if (e.type === 'pointerup' && e.timeStamp - at < 370) tip = false; if (tip) setTimeout(() => { tip = false; }, 60); B.remove('tipon'); };
  cards.addEventListener('pointerdown', e => { const c = e.target.closest('.card'); clearTimeout(hold); tip = false; at = e.timeStamp; if (c) hold = setTimeout(() => { tip = true; B.add('tipon'); buzz(10); c.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: e.clientX, clientY: e.clientY })); }, 380); });
  for (const n of ['pointerup', 'pointercancel', 'scroll']) cards.addEventListener(n, end, { passive: true }); cards.addEventListener('click', e => { if (tip) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  document.getElementById('ctl').addEventListener('click', e => { const b = e.target.closest('.guns button'); if (b) key('Digit' + ([...b.parentElement.children].indexOf(b) + 1)); });
  setInterval(() => { const u = ctl()?.unit || null; if (u === shown) return; shown = u; clear(); if (!u) return; const d = u.def, man = d.kind === 'man', role = d.role === 'kamikaze', up = d.heli || d.kind === 'air' && !d.jet || d.sub || d.tall && d.kind === 'air' || d.id === 'citadel', A = { fire: 1, sight: !role && !d.jet && !d.flesh || man, KeyR: man, KeyG: man && !!u.nades, KeyC: man, KeyE: man || d.id === 'citadel' || d.id === 'sentinel', Space: up, Down: up, KeyQ: !!d.flares, Tab: 1, KeyV: 1 }; for (const b of pad.querySelectorAll('button')) b.hidden = !A[b.dataset.n || b.dataset.k]; }, 120);
}
