// Small sounds made in code. The mute choice is remembered.
const KEY = "backgammon:muted";
let ctx = null;
export let muted = false;
try { muted = localStorage.getItem(KEY) === "1"; } catch { /* not remembered */ }

export function setMuted(v) {
  muted = v;
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* not remembered */ }
}

function knock(at, pitch, gain) {
  const len = Math.floor(ctx.sampleRate * 0.04);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf; f.type = "bandpass"; f.frequency.value = pitch; f.Q.value = 3; g.gain.value = gain;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(at);
}

function tone(at, freq, dur, gain) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = "triangle"; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(ctx.destination);
  o.start(at); o.stop(at + dur);
}

export function play(name) {
  if (muted) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    const t = ctx.currentTime + 0.01;
    if (name === "move") knock(t, 900, 0.9);
    if (name === "hit") { knock(t, 700, 1); knock(t + 0.06, 420, 0.9); }
    if (name === "dice") for (let i = 0; i < 6; i++) knock(t + i * 0.055 + Math.random() * 0.02, 1500 + Math.random() * 900, 0.5);
    if (name === "off") { knock(t, 1200, 0.7); tone(t, 660, 0.18, 0.05); }
    if (name === "win") [392, 494, 587, 784].forEach((f, i) => tone(t + i * 0.12, f, 0.5, 0.08));
    if (name === "lose") [330, 277, 220].forEach((f, i) => tone(t + i * 0.17, f, 0.5, 0.07));
  } catch { /* no audio here */ }
}
