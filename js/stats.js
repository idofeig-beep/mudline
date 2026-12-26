// stats.js: anonymous numbers about how the game is played (GameAnalytics): what kind of device, where visitors come from, which modes, how smooth.
// No names, no accounts, nothing that tells who it was. Tests and other sites send nothing at all.
import { live } from './count.js';
import { kind, inApp } from './device.js';
const Q = new URLSearchParams(globalThis.location?.search || ''), PLACES = ['tiktok', 'whatsapp', 'instagram', 'youtube', 'facebook', 'discord', 'reddit', 'x', 'telegram', 'snapchat', 'google', 'itch', 'github', 'friend', 'ai chat', 'other site', 'direct'];
const SITES = [[/tiktok/, 'tiktok'], [/whatsapp|wa\.me/, 'whatsapp'], [/instagram/, 'instagram'], [/youtu/, 'youtube'], [/facebook|fb\./, 'facebook'], [/discord/, 'discord'], [/reddit/, 'reddit'], [/twitter|t\.co$|^x\.com|^x$/, 'x'], [/telegram|t\.me/, 'telegram'], [/snapchat/, 'snapchat'], [/google|bing|duckduckgo/, 'google'], [/itch/, 'itch'], [/github/, 'github'], [/chatgpt|openai|claude|gemini|perplexity/, 'ai chat']], name = s => SITES.find(q => q[0].test(s))?.[1];
/** where this visit came from: a link with ?from=tiktok, the app the page is open in, or the page before this one */
export const source = (() => {
  let s = ''; try { s = sessionStorage.getItem('mudline.from') || ''; } catch { } if (s) return s; const tag = (Q.get('from') || Q.get('utm_source') || '').toLowerCase(); let ref = ''; try { ref = document.referrer && !document.referrer.startsWith(location.origin) ? new URL(document.referrer).hostname : ''; if (/mudline/.test(document.referrer)) ref = ''; } catch { }
  s = tag ? name(tag) || (PLACES.includes(tag) ? tag : 'other site') : name(inApp) || (/#.*(join|room)|[?&](join|room|g)=/.test(location.href) ? 'friend' : ref ? name(ref) || 'other site' : 'direct'); try { sessionStorage.setItem('mudline.from', s); } catch { } return s;
})();
let GA = null; const wait = [], run = f => { if (!live) return; if (GA) try { f(GA); } catch (e) { console.warn('stats', e); } else if (wait.length < 60) wait.push(f); };
if (live) { const s = document.createElement('script'); s.async = true; s.src = new URL('../assets/ga.js', import.meta.url).href; s.onload = () => { try {
  const g = window.gameanalytics.GameAnalytics; g.configureLogHandler?.(() => { }); g.configureBuild('web 1'); g.configureAvailableCustomDimensions01(PLACES); g.configureAvailableCustomDimensions02(['phone', 'tablet', 'computer', 'computer_touch']); g.configureAvailableCustomDimensions03(['low', 'medium', 'high', 'ultra', 'custom']);
  g.enableHealthEvent?.(true); g.setEnabledErrorReporting?.(true); g.setCustomDimension01(source); g.setCustomDimension02(kind); g.initialize('ecb5a22d162685d4aeaafe8fce682cf4', '70362314e036da4704b5a90e3b7e69942ab693ce'); GA = g; for (const f of wait.splice(0)) run(f); } catch (e) { console.warn('stats', e); } }; document.head.append(s); }
const clean = s => String(s).replace(/[^A-Za-z0-9 _.()!?-]/g, ' ').replace(/ +/g, ' ').trim().slice(0, 60) || 'unknown', note = (id, v) => run(g => v === undefined ? g.addDesignEvent(id) : g.addDesignEvent(id, +(+v).toFixed(2)));
/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x2503) Direct3D11 ...)" -> "NVIDIA GeForce RTX 3060" */
const card = n => { const m = /ANGLE \([^,]*, *([^,]*)/.exec(n); return clean((m ? m[1] : n).replace(/ANGLE Metal Renderer: /, '').replace(/\(0x.*|Direct3D.*|\/PCIe.*|\(TM\)|\(R\)|Laptop GPU/gi, '')); };
let game = null, t0 = 0, sec = 0, fr = 0;
export const stat = {
  loading(froze) { note('load:begin'); if (froze) note('load:previous start did not finish'); },
  ready(R) { note('load:finished', performance.now() / 1000); let first = true; try { first = localStorage.getItem('mudline.dev') !== '1'; localStorage.setItem('mudline.dev', '1'); } catch { } run(g => g.setCustomDimension03(R.quality)); if (!first) return; note('device:gpu:' + card(R.gpu.name)); note(`device:processor cores:${navigator.hardwareConcurrency || 'unknown'}`); note(`device:memory GB:${navigator.deviceMemory ? navigator.deviceMemory + (navigator.deviceMemory >= 8 ? ' or more' : '') : 'unknown'}`); note(`device:screen:${screen.width}x${screen.height}`); note('device:graphics:' + R.quality); },
  start(mode, map, level) { stat.end('left'); game = [mode, map, clean(level || 'normal')]; t0 = performance.now(); sec = fr = 0; const p = game; run(g => g.addProgressionEvent(1, ...p)); },
  /** how: won, lost or left */
  end(how, score = 0) { if (!game) return; const p = game, m = (performance.now() - t0) / 60000; game = null; if (how !== 'left') run(g => g.addProgressionEvent(how === 'won' ? 2 : 3, ...p, Math.round(score))); note(`played minutes:${p[0]}:${how}`, m); if (sec > 5) note(`frames per second:${p[0]}`, fr / sec); },
  frame(dt) { if (game && dt < .5) { sec += dt; fr++; } },
  used(what) { note('used:' + what); },
};
addEventListener('pagehide', () => stat.end('left'));
