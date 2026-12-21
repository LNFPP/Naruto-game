// ===== Synthesized sound effects (no files). Mixes with Spotify in the background. =====
let ctx = null, master, buses = {};
export const vol = { master: 0.8, sfx: 0.8, ui: 0.6, ambient: 0.4 };
let noiseBuf = null, ambientNode = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  } catch (e) { return; }
  master = ctx.createGain(); master.connect(ctx.destination);
  for (const k of ['sfx', 'ui', 'ambient']) { buses[k] = ctx.createGain(); buses[k].connect(master); }
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
}
export function applyVolumes() {
  if (!ctx) return;
  master.gain.value = vol.master;
  buses.sfx.gain.value = vol.sfx;
  buses.ui.gain.value = vol.ui;
  buses.ambient.gain.value = vol.ambient;
}
function env(g, t, a, peak, dcy) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
}
function noise(bus, t, dur, peak, type, freq, q = 1, sweepTo) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, peak, dur);
  s.connect(f); f.connect(g); g.connect(buses[bus]);
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(bus, t, dur, peak, type, f0, f1) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, peak, dur);
  o.connect(g); g.connect(buses[bus]); o.start(t); o.stop(t + dur + 0.05);
}
export function sfx(name) {
  if (!ctx || vol.master <= 0) return;
  const t = ctx.currentTime;
  switch (name) {
    case 'whoosh': noise('sfx', t, 0.18, 0.35, 'bandpass', 900, 0.8, 2500); break;
    case 'whooshBig': noise('sfx', t, 0.3, 0.45, 'bandpass', 400, 0.7, 1800); break;
    case 'hit': tone('sfx', t, 0.12, 0.7, 'sine', 160, 50); noise('sfx', t, 0.08, 0.5, 'lowpass', 1800); break;
    case 'hitHeavy': tone('sfx', t, 0.2, 0.9, 'sine', 120, 35); noise('sfx', t, 0.15, 0.6, 'lowpass', 1200); break;
    case 'block': tone('sfx', t, 0.08, 0.3, 'square', 420, 300); noise('sfx', t, 0.06, 0.3, 'highpass', 2500); break;
    case 'clang': tone('sfx', t, 0.4, 0.25, 'triangle', 1800, 1500); tone('sfx', t, 0.3, 0.2, 'triangle', 2650, 2400); noise('sfx', t, 0.05, 0.4, 'highpass', 4000); break;
    case 'slash': noise('sfx', t, 0.16, 0.45, 'highpass', 2200, 1, 6000); break;
    case 'roll': noise('sfx', t, 0.3, 0.25, 'lowpass', 500); break;
    case 'jump': noise('sfx', t, 0.1, 0.2, 'lowpass', 700); break;
    case 'land': tone('sfx', t, 0.1, 0.3, 'sine', 90, 40); break;
    case 'sign': tone('sfx', t, 0.08, 0.15, 'sine', 1200); tone('sfx', t + 0.25, 0.08, 0.15, 'sine', 1500); tone('sfx', t + 0.5, 0.08, 0.15, 'sine', 1800); tone('sfx', t + 0.75, 0.2, 0.2, 'sine', 2400); break;
    case 'fire': noise('sfx', t, 0.6, 0.5, 'lowpass', 900, 1, 300); break;
    case 'wind': noise('sfx', t, 0.5, 0.4, 'bandpass', 1500, 2, 500); break;
    case 'water': noise('sfx', t, 0.4, 0.4, 'bandpass', 600, 3, 1600); break;
    case 'electric': for (let i = 0; i < 6; i++) tone('sfx', t + i * 0.05, 0.05, 0.12, 'sawtooth', 200 + Math.random() * 900); noise('sfx', t, 0.5, 0.3, 'highpass', 3000); break;
    case 'spiral': tone('sfx', t, 0.7, 0.2, 'sawtooth', 120, 260); noise('sfx', t, 0.7, 0.3, 'bandpass', 2000, 4); break;
    case 'boom': tone('sfx', t, 0.6, 0.9, 'sine', 90, 25); noise('sfx', t, 0.7, 0.7, 'lowpass', 800, 1, 100); break;
    case 'gen': tone('sfx', t, 0.8, 0.2, 'sine', 300, 150); tone('sfx', t, 0.8, 0.15, 'sine', 451, 220); break;
    case 'powerup': tone('sfx', t, 0.8, 0.3, 'sawtooth', 80, 320); noise('sfx', t, 0.8, 0.3, 'bandpass', 600, 1, 3000); break;
    case 'heal': tone('sfx', t, 0.5, 0.2, 'sine', 500, 900); break;
    case 'ko': tone('sfx', t, 1.0, 0.5, 'sine', 200, 40); break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => tone('ui', t + i * 0.12, 0.25, 0.25, 'triangle', f)); break;
    case 'lose': [392, 330, 262].forEach((f, i) => tone('ui', t + i * 0.18, 0.35, 0.25, 'triangle', f)); break;
    case 'click': tone('ui', t, 0.05, 0.2, 'square', 900, 600); break;
    case 'move': tone('ui', t, 0.03, 0.08, 'square', 600); break;
    case 'buy': tone('ui', t, 0.1, 0.25, 'triangle', 880); tone('ui', t + 0.1, 0.15, 0.25, 'triangle', 1320); break;
    case 'error': tone('ui', t, 0.15, 0.2, 'square', 200, 150); break;
    case 'blip': tone('ui', t, 0.04, 0.15, 'square', 1200); break;
    case 'chomp': tone('ui', t, 0.06, 0.12, 'triangle', 300, 600); break;
    case 'card': noise('ui', t, 0.05, 0.25, 'highpass', 3000); break;
  }
}
export function startAmbient() {
  if (!ctx || ambientNode) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 280;
  const g = ctx.createGain(); g.gain.value = 0.12;
  s.connect(f); f.connect(g); g.connect(buses.ambient); s.start();
  ambientNode = { s, g };
}
export function stopAmbient() { if (ambientNode) { try { ambientNode.s.stop(); } catch (e) {} ambientNode = null; } }
export function suspendAudio() { if (ctx) ctx.suspend(); }
export function resumeAudio() { if (ctx) ctx.resume(); }
