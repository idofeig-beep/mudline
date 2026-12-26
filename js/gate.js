// gate.js: the first thing that runs. Phones and tablets get the touch look, and a note that must be read for seven seconds. The game loads behind it.
import { mobile, phone } from './device.js';
const B = document.body.classList, on = mobile || /[?&]touch=1/.test(location.search); export const touch = on;
if (on) {
  B.add('touch'); if (phone) B.add('phone');
  // a finger must never zoom the page, pull it down, mark text or open a menu of the browser
  for (const n of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'contextmenu', 'selectstart', 'dragstart']) document.addEventListener(n, e => { if (!/INPUT|TEXTAREA/.test(e.target?.tagName || '')) e.preventDefault(); }, { passive: false });
  document.addEventListener('touchmove', e => { if (e.cancelable && (e.touches.length > 1 || !e.target.closest?.('#menu,#cards,#cats,#orders,#goal,#end,input'))) e.preventDefault(); }, { passive: false });
  let seen = false; try { seen = sessionStorage.getItem('mudline.gate') === '1'; } catch { }
  if (!seen) {
    const g = document.getElementById('gate'), b = g.querySelector('button'); g.hidden = false; b.style.visibility = 'hidden';
    let left = 5, last = performance.now(); const t = setInterval(() => { const n = performance.now(); if (!document.hidden) left -= Math.min(3, (n - last) / 1000); last = n; if (left <= 0) { clearInterval(t); b.style.visibility = ''; b.classList.add('in'); } }, 100); // only the time that the page is really seen counts
    b.addEventListener('click', () => { try { sessionStorage.setItem('mudline.gate', '1'); } catch { } g.classList.add('off'); setTimeout(() => g.remove(), 400); });
  }
}
