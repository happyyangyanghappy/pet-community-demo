// 触感音效为 Freesound CC0 公有领域录音（Sadiquecat / Rinus_Marais，见 lu_cat 署名），随项目本地打包离线可用。
// 其余提示音由 Web Audio 合成，音频解码失败时自动降级，不影响游戏。
let ctx = null;
let enabled = true;
let loading = null;
const samples = {};
let lastStrokeAt = 0;

function ensure() {
  if (!enabled) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function loadSamples() {
  const ac = ensure();
  if (!ac) return Promise.resolve();
  if (loading) return loading;
  const files = { stroke: './assets/sounds/stroke.mp3', scratch: './assets/sounds/scratch.mp3', touch: './assets/sounds/touch.mp3' };
  loading = Promise.all(Object.entries(files).map(async ([name, url]) => {
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      samples[name] = await ac.decodeAudioData(buf);
    } catch (_) { /* 降级到合成音效 */ }
  }));
  return loading;
}

function playSample(name, gainVal = 0.5, rate = 1, offset = 0) {
  const ac = ensure();
  const buf = samples[name];
  if (!ac || !buf) return false;
  const src = ac.createBufferSource();
  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  src.buffer = buf;
  src.playbackRate.value = rate;
  filter.type = 'lowpass';
  filter.frequency.value = 1800 + gainVal * 3400;
  filter.Q.value = -2;
  const t0 = ac.currentTime;
  const off = Math.min(Math.max(0, offset), Math.max(0, buf.duration - 0.08));
  const dur = Math.min(buf.duration - off, 0.85);
  if (dur <= 0.05) return false;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(gainVal, t0 + Math.min(0.035, dur * 0.25));
  gain.gain.setValueAtTime(gainVal, t0 + Math.max(0.05, dur - 0.1));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(t0, off, dur);
  return true;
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

function noise(dur, gain = 0.04, delay = 0, cutoff = 1400) {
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
  filter.frequency.value = cutoff;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(filter);
  filter.connect(g);
  g.connect(ac.destination);
  src.start(ac.currentTime + delay);
}

export const sfx = {
  setEnabled(v) { enabled = v; if (v) loadSamples(); },
  isEnabled() { return enabled; },
  unlock() { ensure(); loadSamples(); },
  click() { tone(620, 0.06, 'triangle', 0.045, 120); },
  // 分区连续顺毛：真实录音随力度/速度调节音量、滤波与播放速率
  stroke(zone = 'back', intensity = 0.5) {
    const now = performance.now();
    if (now - lastStrokeAt < 130) return;
    lastStrokeAt = now;
    const k = Math.min(1, Math.max(0.1, Number(intensity) || 0.5));
    const name = zone === 'ear' || zone === 'chin' ? 'scratch' : zone === 'paw' ? 'touch' : 'stroke';
    const rate = 0.9 + Math.random() * 0.22 + k * 0.08;
    const offset = Math.random() * 0.25;
    if (!playSample(name, 0.18 + k * 0.45, rate, offset)) {
      noise(0.09, 0.02 + k * 0.03, 0, 900 + k * 1400);
    }
  },
  pet() { this.stroke('head', 0.55); tone(520, 0.1, 'sine', 0.025, 90, 0.05); },
  bark() {
    // 双共振峰 + 气息噪声，比纯锯齿更接近短促犬吠
    tone(340, 0.09, 'sawtooth', 0.045, -140);
    tone(880, 0.075, 'triangle', 0.018, -260);
    noise(0.07, 0.02, 0.01, 2100);
    tone(310, 0.08, 'sawtooth', 0.035, -100, 0.15);
    noise(0.06, 0.015, 0.16, 1800);
  },
  eat() { noise(0.07, 0.035); noise(0.06, 0.03, 0.16, 1100); noise(0.05, 0.025, 0.32, 950); },
  ball() { tone(520, 0.22, 'sine', 0.055, -220); },
  jump() { tone(340, 0.18, 'triangle', 0.06, 320); },
  reward() { tone(587, 0.11, 'triangle', 0.05); tone(784, 0.11, 'triangle', 0.05, 0, 0.1); tone(1046, 0.2, 'triangle', 0.05, 0, 0.2); },
  greet() { tone(440, 0.1, 'sine', 0.05, 120); tone(660, 0.13, 'sine', 0.045, 100, 0.09); },
  water() { noise(0.25, 0.03); tone(680, 0.12, 'sine', 0.025, -200); },
};
