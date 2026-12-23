// work.js: keeps loading from ever stopping the picture. While the loading bar runs, jobs go at full speed; once the game
// is on screen every job is cut into slices of a few milliseconds, one slice per frame.
let playing = false, t0 = 0, chain = Promise.resolve();
const BUDGET = 3;
export const startPlaying = () => { playing = true; };
export const isPlaying = () => playing;
// a turn of the event loop that browsers do not slow down in hidden tabs (setTimeout is limited to once a second there)
const mc = new MessageChannel(), waiting = []; mc.port1.onmessage = () => waiting.shift()?.(); export const turn = () => new Promise(r => { waiting.push(r); mc.port2.postMessage(0); });
const frame = () => document.hidden ? turn() : new Promise(r => { let done = 0; const f = () => { if (!done) { done = 1; r(); } }; requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 60); }); // the timer keeps loading alive in a hidden tab
/** call between small pieces of work; waits for the next frame when this frame's share is used up */
export async function breathe(force) { const now = performance.now(); if (!playing) { if (now - t0 > 60) { await turn(); t0 = performance.now(); } return; } if (force || now - t0 > BUDGET) { await frame(); t0 = performance.now(); } }
/** jobs run one after another, so two of them never share a frame */
export function job(fn) { const p = chain.then(async () => { await breathe(true); return fn(); }); chain = p.catch(() => {}); return p; }
