// Synthesised camera sounds (no audio files needed).

let ctx = null;
export const sound = { enabled: true };

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Call from a user gesture to unlock audio on iOS.
export function unlockAudio() { ac(); }

function noiseBuffer(a, seconds) {
  const len = Math.floor(a.sampleRate * seconds);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export function playShutter() {
  if (!sound.enabled) return;
  const a = ac(); if (!a) return;
  const t = a.currentTime;
  [0, 0.07].forEach((off, i) => {
    const src = a.createBufferSource();
    src.buffer = noiseBuffer(a, 0.06);
    const bp = a.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = i ? 2400 : 3800; bp.Q.value = 0.9;
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t + off);
    g.gain.exponentialRampToValueAtTime(i ? 0.5 : 0.8, t + off + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.05);
    src.connect(bp).connect(g).connect(a.destination);
    src.start(t + off); src.stop(t + off + 0.07);
  });
}

// Route the same camera motor into the video encoder without opening a microphone.
export function motorOutput() {
  return sound.enabled ? ac()?.createMediaStreamDestination?.() : null;
}

export function playMotor(duration = 1.4, output) {
  if (!sound.enabled) return;
  const a = ac(); if (!a) return;
  const t = a.currentTime;
  const osc = a.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(95, t);
  osc.frequency.linearRampToValueAtTime(125, t + 0.25);
  osc.frequency.linearRampToValueAtTime(115, t + duration);
  const lfo = a.createOscillator();
  lfo.frequency.value = 38;
  const lfoGain = a.createGain(); lfoGain.gain.value = 18;
  lfo.connect(lfoGain).connect(osc.frequency);
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.08);
  g.gain.setValueAtTime(0.12, t + duration - 0.15);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(lp).connect(g).connect(output || a.destination);
  osc.start(t); lfo.start(t);
  osc.stop(t + duration); lfo.stop(t + duration);
  return () => {
    const now = a.currentTime;
    if (now < t + duration) {
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0, now, 0.012);
    }
  };
}

export function playBeep(high = false) {
  if (!sound.enabled) return;
  const a = ac(); if (!a) return;
  const t = a.currentTime;
  const osc = a.createOscillator();
  osc.type = 'square'; osc.frequency.value = high ? 1760 : 1320;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.06, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  osc.connect(g).connect(a.destination);
  osc.start(t); osc.stop(t + 0.1);
}

export function playClick() {
  if (!sound.enabled) return;
  const a = ac(); if (!a) return;
  const t = a.currentTime;
  const src = a.createBufferSource();
  src.buffer = noiseBuffer(a, 0.015);
  const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2000;
  const g = a.createGain(); g.gain.value = 0.25;
  src.connect(hp).connect(g).connect(a.destination);
  src.start(t);
}
