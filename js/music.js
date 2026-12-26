// music.js: the track of the lobby (the main menu). It fades in once, over eight seconds, when the lobby opens, and then runs round without a seam:
// the file holds the track without its fade and with a second of margin on both sides, the loop points lie exactly on its length.
const LEN = 60.6315873015873, PAD = 1, FADE = 8;
export function createMusic(audio) {
  let vol = .5, on = false, buf = null, loading = null, src = null, out = null, line = null, t0 = 0;
  const load = c => loading ||= fetch(new URL('../assets/snd/lobby.mp3', import.meta.url)).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); }).then(b => c.decodeAudioData(b)).then(b => { buf = b; }).catch(e => { loading = null; console.warn('music', e); });
  function start() {
    const c = audio.ctx; if (!on || src || !c) return; if (!buf) { load(c); return; } if (c.state !== 'running') return;
    if (!out) { out = c.createGain(); out.gain.value = vol; out.connect(c.destination); } line = c.createGain(); line.connect(out); const t = t0 = c.currentTime + .03; line.gain.setValueAtTime(0, t); line.gain.linearRampToValueAtTime(1, t + FADE);
    src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = PAD; src.loopEnd = PAD + LEN; src.connect(line); src.start(t, PAD);
  }
  function stop() { if (!src) return; const c = audio.ctx, s = src, l = line, t = c.currentTime, v = Math.min(1, Math.max(0, (t - t0) / FADE)); src = line = null; l.gain.cancelScheduledValues(t); l.gain.setValueAtTime(v, t); l.gain.linearRampToValueAtTime(0, t + 1.4); s.stop(t + 1.5); s.onended = () => l.disconnect(); }
  document.addEventListener('visibilitychange', () => { if (out) out.gain.setTargetAtTime(document.hidden ? 0 : vol, audio.ctx.currentTime, .25); }); // another tab is open: silent, the track runs on
  return { /** every frame: is the lobby open? */ lobby(k) { if (k !== on) { on = k; if (!on) stop(); } if (on && !src) start(); }, set(v) { vol = v; if (out) out.gain.setTargetAtTime(v, audio.ctx.currentTime, .04); }, get playing() { return !!src; }, get level() { return line ? line.gain.value * vol : 0; } };
}
