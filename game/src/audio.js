// Ashen Banner — tiny synthesized sound kit (WebAudio, no assets).
// A low drum for moves, a struck string for hits, a soft chime for healing,
// and a slow two-note drone under the title screen. M toggles mute.

let ctx = null;
let muted = false;

function ensure() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, { type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
  if (muted || !ensure()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, { gain = 0.08, delay = 0, low = 800 } = {}) {
  if (muted || !ensure()) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = low;
  const amp = ctx.createGain();
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ctx.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 0.07, { type: 'triangle', gain: 0.05 }); },
  step() { noise(0.05, { gain: 0.03, low: 500 }); },
  move() { tone(140, 0.16, { type: 'sine', gain: 0.1, slide: -50 }); noise(0.1, { gain: 0.04, low: 400 }); },
  swing() { noise(0.14, { gain: 0.07, low: 2400 }); },
  hit() { tone(180, 0.2, { type: 'square', gain: 0.07, slide: -90 }); noise(0.16, { gain: 0.1, low: 900 }); },
  miss() { noise(0.18, { gain: 0.05, low: 3200 }); tone(880, 0.12, { type: 'sine', gain: 0.03, slide: 240 }); },
  death() { tone(220, 0.55, { type: 'triangle', gain: 0.12, slide: -150 }); noise(0.4, { gain: 0.06, low: 300 }); },
  heal() { tone(523, 0.25, { type: 'sine', gain: 0.07 }); tone(784, 0.35, { type: 'sine', gain: 0.06, delay: 0.12 }); },
  guard() { tone(330, 0.18, { type: 'triangle', gain: 0.08 }); tone(330, 0.18, { type: 'triangle', gain: 0.05, delay: 0.1 }); },
  turn() { tone(392, 0.22, { type: 'triangle', gain: 0.08 }); tone(587, 0.3, { type: 'triangle', gain: 0.07, delay: 0.14 }); },
  enemyTurn() { tone(196, 0.3, { type: 'triangle', gain: 0.09 }); tone(185, 0.4, { type: 'triangle', gain: 0.08, delay: 0.16 }); },
  win() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.09, delay: i * 0.16 })); },
  lose() { [330, 262, 196, 147].forEach((f, i) => tone(f, 0.6, { type: 'triangle', gain: 0.09, delay: i * 0.2 })); },
  toggleMute() { muted = !muted; return muted; },
  get muted() { return muted; },
};
