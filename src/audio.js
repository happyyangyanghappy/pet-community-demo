let ctx = null;
let enabled = true;

function ensure() {
  if (!enabled) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.08, slide = 0, delay = 0) {
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, gain = 0.04, delay = 0) {
  const ac = ensure();
  if (!ac) return;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1400;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(filter);
  filter.connect(g);
  g.connect(ac.destination);
  src.start(ac.currentTime + delay);
}

export const sfx = {
  setEnabled(v) { enabled = v; },
  isEnabled() { return enabled; },
  unlock() { ensure(); },
  click() { tone(620, 0.06, 'triangle', 0.045, 120); },
  pet() { tone(480, 0.14, 'sine', 0.06, 140); tone(720, 0.12, 'sine', 0.04, 90, 0.08); },
  bark() { tone(320, 0.11, 'sawtooth', 0.05, -110); tone(300, 0.09, 'sawtooth', 0.04, -90, 0.14); },
  eat() { noise(0.07, 0.035); noise(0.06, 0.03, 0.16); noise(0.05, 0.025, 0.32); },
  ball() { tone(520, 0.22, 'sine', 0.055, -220); },
  jump() { tone(340, 0.18, 'triangle', 0.06, 320); },
  reward() { tone(587, 0.11, 'triangle', 0.05); tone(784, 0.11, 'triangle', 0.05, 0, 0.1); tone(1046, 0.2, 'triangle', 0.05, 0, 0.2); },
  greet() { tone(440, 0.1, 'sine', 0.05, 120); tone(660, 0.13, 'sine', 0.045, 100, 0.09); },
  water() { noise(0.25, 0.03); tone(680, 0.12, 'sine', 0.025, -200); },
};
