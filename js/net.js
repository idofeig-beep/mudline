// net.js: a line between computers. Players talk straight to each other (WebRTC); a public service (PeerJS) only introduces them.
// In tests, and with #local in the address, two tabs of one browser talk through a BroadcastChannel instead.
const PART = 48000, PRE = 'mudline-war-', TE = new TextEncoder(), TD = new TextDecoder(), LOCAL = navigator.webdriver || location.hash === '#local' || /[#&]local\b/.test(location.hash);
/** letters and numbers that cannot be mistaken for each other */
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
let lib = null; const loadLib = () => lib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../lib/peerjs.js', import.meta.url); s.onload = () => ok(window.Peer); s.onerror = () => { lib = null; no(new Error('offline')); }; document.head.append(s); });

/** one line to one other player. Long messages travel in pieces */
class Line {
  constructor(id, out, shut, load) { this.id = id; this.out = out; this.shut = shut; this.load = load || (() => 0); this.parts = []; this.open = true; this.heard = performance.now(); this.onmessage = this.onclose = null; }
  send(m) { if (!this.open) return; try { let k = 2; if (typeof m === 'string') { if (m.length < PART / 3) return this.out(m); m = TE.encode(m); k = 4; } if (m.length < PART && k === 2) return this.out(m.buffer.byteLength === m.length ? m.buffer : m.slice().buffer); for (let i = 0; i < m.length; i += PART) { const e = Math.min(m.length, i + PART), b = new Uint8Array(e - i + 1); b[0] = k + (e === m.length ? 1 : 0); b.set(m.subarray(i, e), 1); this.out(b.buffer); } } catch (e) { console.warn('line', e); } }
  take(d) { this.heard = performance.now(); if (typeof d === 'string') return this.onmessage?.(d); const b = d instanceof Uint8Array ? d : new Uint8Array(d); if (b[0] < 2 || b[0] > 5) return this.onmessage?.(b); this.parts.push(b.subarray(1)); if (!(b[0] & 1)) return; let n = 0; for (const p of this.parts) n += p.length; const a = new Uint8Array(n); n = 0; for (const p of this.parts) { a.set(p, n); n += p.length; } this.parts.length = 0; this.onmessage?.(b[0] === 5 ? TD.decode(a) : a); }
  close(quiet) { if (!this.open) return; this.open = false; try { this.shut(); } catch { } if (!quiet) this.onclose?.(); }
}
const wait = s => new Promise(r => setTimeout(r, s * 1000));

// ------------------------------------------------------------------ two tabs of one browser
function local(code, host, h) {
  const ch = new BroadcastChannel(PRE + code), me = Math.random().toString(36).slice(2), L = new Map(), line = id => { const l = new Line(id, m => ch.postMessage({ to: id, from: me, m }), () => { ch.postMessage({ to: id, from: me, bye: 1 }); L.delete(id); }); L.set(id, l); return l; };
  return new Promise((ok, no) => { let up = false; ch.onmessage = e => { const { to, from, m, hi, bye, yes } = e.data; if (hi && host) { const l = line(from); ch.postMessage({ to: from, from: me, yes: 1 }); h.line(l); return; } if (to !== me) return; if (yes && !up) { up = true; ok({ line: line(from), close: () => ch.close() }); return; } const l = L.get(from); if (!l) return; if (bye) return l.close(); l.take(m); };
    if (host) ok({ close: () => { for (const l of [...L.values()]) l.close(true); ch.close(); } }); else { let n = 0; const t = setInterval(() => { if (up || ++n > (h.tries || 20)) { clearInterval(t); if (!up) { ch.close(); no(new Error('nobody')); } return; } ch.postMessage({ hi: 1, from: me }); }, 250); } });
}
// ------------------------------------------------------------------ over the internet
function wire(c) { const l = new Line(c.peer, m => c.send(m), () => c.close(), () => c.dataChannel?.bufferedAmount || 0); c.on('data', d => { if (d instanceof Blob) d.arrayBuffer().then(b => l.take(b)); else l.take(d); }); c.on('close', () => l.close()); c.on('error', () => l.close()); return l; }
const born = (Peer, id) => new Promise((ok, no) => { const p = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 }), t = setTimeout(() => { p.destroy(); no(new Error('slow')); }, 15000); p.on('open', () => { clearTimeout(t); ok(p); }); p.on('error', e => { if (p.open) return; clearTimeout(t); p.destroy(); no(e); }); });
/** opens a room. h.line(line) is called for everybody who comes in */
export async function openRoom(code, h) {
  if (LOCAL) return local(code, true, h); const Peer = await loadLib(); let p = null; for (let i = 0; ; i++) try { p = await born(Peer, PRE + code.toLowerCase()); break; } catch (e) { if (i > (h.tries || 1) || e.type !== 'unavailable-id' && i > 3) throw e; await wait(1.5); } // after a new map the old name is free again only after some seconds
  p.on('connection', c => c.on('open', () => h.line(wire(c)))); let gone = false; p.on('disconnected', () => { if (!gone) setTimeout(() => { if (!gone && !p.destroyed) try { p.reconnect(); } catch { } }, 2500); }); return { close() { gone = true; p.destroy(); } };
}
/** goes into a room; the promise holds { line } */
export async function enterRoom(code, h = {}) {
  if (LOCAL) return local(code, false, h); const Peer = await loadLib(), p = await born(Peer); let last = null;
  for (let i = 0; i < (h.tries || 1); i++) { try { const l = await new Promise((ok, no) => { const c = p.connect(PRE + code.toLowerCase(), { reliable: true, serialization: 'raw' }), t = setTimeout(() => { p.off('error', bad); no(new Error('slow')); }, 14000), bad = e => { clearTimeout(t); p.off('error', bad); no(e); }; p.on('error', bad); c.on('open', () => { clearTimeout(t); p.off('error', bad); ok(wire(c)); }); }); return { line: l, close: () => p.destroy() }; } catch (e) { last = e; h.again?.(i); await wait(2.5); } }
  p.destroy(); throw last || new Error('nobody');
}
/** a clock that keeps going while the tab is in the background */
export function ticker(f, ms = 33) { let w = null, u = ''; try { u = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' })); w = new Worker(u); w.onmessage = f; } catch { const t = setInterval(f, ms); return () => clearInterval(t); } return () => { w.terminate(); URL.revokeObjectURL(u); }; }
