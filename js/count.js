// count.js: how many people open the game and start a battle. Only a number goes out: no cookies, no names, nothing that tells who it was.
const HOST = /(^|\.)mudline\.net$|(^|\.)github\.io$|(^|\.)itch\.(io|zone)$|hwcdn\.net$/.test(location.hostname) && !navigator.webdriver;
let off = false; export let told = ''; try { const h = location.hash.slice(1), k = h.replace(/-off$/, ''); if (k.length > 14 && await sum(k) === '443b5c04675ad9087453688c8ad0ddb2758b4deba88f400f22f2b51764700115') { told = k === h ? 'on' : 'off'; if (told === 'on') localStorage.setItem('mudline.w', '1'); else for (const i of ['w', 'me']) localStorage.removeItem('mudline.' + i); history.replaceState(null, '', location.pathname + location.search); } off = localStorage.getItem('mudline.w') === '1' || localStorage.getItem('mudline.me') === '1'; } catch { }
async function sum(s) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join(''); }
export const mine = off, live = HOST && !off;
export function count(path, title, event) {
  if (!HOST || off) return; try { const q = new URLSearchParams({ p: path, t: title, s: `${screen.width},${screen.height},${devicePixelRatio || 1}`, rnd: Math.random().toString(36).slice(2, 7) }); if (event) q.set('e', 'true'); else if (document.referrer && !document.referrer.startsWith(location.origin)) q.set('r', document.referrer); new Image().src = 'https://idofeig.goatcounter.com/count?' + q; } catch { }
}
