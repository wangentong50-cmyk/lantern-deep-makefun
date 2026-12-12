// Synthesized sound: no audio files, everything is WebAudio oscillators and
// filtered noise — footsteps on stone, keys, doors, hunter alerts, a low
// ambient drone that deepens with the depth. Starts on first user gesture.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambient = null;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    } catch { this.ctx = null; }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.15, filterFreq = 800, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  step(sprinting) { this.noise(0.07, sprinting ? 0.10 : 0.06, 500); }
  pickup(combo = 0) { this.tone(660 + combo * 60, 0.12, 'triangle', 0.18); this.tone(990 + combo * 60, 0.16, 'sine', 0.12, null, 0.05); }
  key() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.16, null, i * 0.07)); }
  door() { this.noise(0.5, 0.22, 240); this.tone(90, 0.5, 'sawtooth', 0.08, 55); }
  locked() { this.tone(140, 0.12, 'square', 0.10); this.tone(120, 0.14, 'square', 0.10, null, 0.1); }
  hurt() { this.tone(220, 0.22, 'sawtooth', 0.2, 90); this.noise(0.15, 0.14, 900); }
  alert() { this.tone(880, 0.14, 'square', 0.07, 1174); }
  flare() { this.noise(0.4, 0.2, 3200); this.tone(1568, 0.35, 'sine', 0.10, 2093); }
  bomb() { this.noise(0.7, 0.35, 180); this.tone(60, 0.6, 'sine', 0.3, 32); }
  trap() { this.tone(1174, 0.1, 'square', 0.12, 587); this.noise(0.12, 0.16, 2400); }
  teleport() { this.tone(392, 0.3, 'sine', 0.14, 1568); }
  chest() { [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.15, null, i * 0.08)); }
  shrine() { [261, 329, 392, 523].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.10, null, i * 0.12)); }
  win() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.32, 'triangle', 0.16, null, i * 0.13)); }
  lose() { [392, 349, 311, 261].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.16, null, i * 0.18)); }
  ui() { this.tone(740, 0.06, 'sine', 0.08); }

  startAmbient(depth) {
    if (!this.ctx || this.ambient) return;
    const base = 72 - Math.min(24, depth * 2);
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    oscA.type = 'sine'; oscA.frequency.value = base;
    oscB.type = 'triangle'; oscB.frequency.value = base * 1.5 + 2;
    gain.gain.value = 0.035;
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 0.018;
    lfo.connect(lfoGain).connect(gain.gain);
    oscA.connect(gain); oscB.connect(gain); gain.connect(this.master);
    oscA.start(); oscB.start(); lfo.start();
    this.ambient = { oscA, oscB, lfo, gain };
  }

  stopAmbient() {
    if (!this.ambient) return;
    try { this.ambient.oscA.stop(); this.ambient.oscB.stop(); this.ambient.lfo.stop(); } catch { /* already stopped */ }
    this.ambient = null;
  }
}
