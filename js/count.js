// count.js: how many people open the game and start a battle. Only a number goes out: no cookies, no names, nothing that tells who it was.
// Open the page once with #me at the end and this browser is not counted any more (#notme counts it again).
const HOST = /(^|\.)github\.io$|(^|\.)itch\.(io|zone)$|hwcdn\.net$/.test(location.hostname) && !navigator.webdriver;
let off = false; try { if (location.hash === '#me') localStorage.setItem('mudline.me', '1'); if (location.hash === '#notme') localStorage.removeItem('mudline.me'); off = localStorage.getItem('mudline.me') === '1'; } catch { }
export const mine = off;
export function count(path, title, event) {
  if (!HOST || off) return; try { const q = new URLSearchParams({ p: path, t: title, s: `${screen.width},${screen.height},${devicePixelRatio || 1}`, rnd: Math.random().toString(36).slice(2, 7) }); if (event) q.set('e', 'true'); else if (document.referrer && !document.referrer.startsWith(location.origin)) q.set('r', document.referrer); new Image().src = 'https://idofeig.goatcounter.com/count?' + q; } catch { }
}
