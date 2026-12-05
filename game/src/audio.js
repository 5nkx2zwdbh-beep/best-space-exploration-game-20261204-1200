// audio.js — synthesized sound with WebAudio: engine hum, survey pings,
// dock chimes and a slow ambient pad. No audio files; every note is code.
// Browsers require a user gesture first, so the context wakes on input.

export class ShipAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.muted = false;
  }

  /** Create/resume the context. Safe to call on every input event. */
  wake() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      this.startPad();
      this.startEngine();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  /** Two detuned triangles through a slow filter: the sound of deep space. */
  startPad() {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    filter.connect(gain).connect(this.master);
    for (const freq of [110, 164.8, 220.5]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
  }

  /** Engine hum whose pitch and loudness follow the burn. */
  startEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 52;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
  }

  /** Called each frame with 0 (coasting) .. 1 (full boost). */
  setThrust(level) {
    if (!this.ctx || !this.engineGain) return;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(level * 0.09, now, 0.08);
    this.engineOsc.frequency.setTargetAtTime(52 + level * 46, now, 0.08);
  }

  /** One short synthesized note with an exponential decay. */
  tone(freq, seconds, type = 'sine', volume = 0.16, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  /** Game events -> sound. Unknown events stay silent. */
  play(event) {
    if (!this.ctx) return;
    switch (event) {
      case 'surveying':
      case 'mining':
        this.tone(880, 0.35, 'sine', 0.1);
        this.tone(1318, 0.4, 'sine', 0.08, 0.12);
        break;
      case 'survey-done':
        [659, 880, 1174].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.14, i * 0.11));
        break;
      case 'mined':
        this.tone(392, 0.25, 'triangle', 0.16);
        this.tone(587, 0.35, 'triangle', 0.12, 0.09);
        break;
      case 'docked':
        this.tone(523, 0.4, 'sine', 0.14);
        this.tone(784, 0.55, 'sine', 0.12, 0.14);
        break;
      case 'bought':
      case 'sold':
        this.tone(988, 0.2, 'square', 0.05);
        this.tone(1318, 0.3, 'square', 0.045, 0.08);
        break;
      case 'denied':
        this.tone(196, 0.25, 'square', 0.07);
        break;
      case 'hurt':
        this.tone(110, 0.4, 'sawtooth', 0.14);
        this.tone(82, 0.5, 'sawtooth', 0.1, 0.06);
        break;
      case 'won':
        [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.9, 'sine', 0.15, i * 0.16));
        break;
      case 'destroyed':
      case 'stranded':
        [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.9, 'triangle', 0.14, i * 0.22));
        break;
      case 'launch':
        this.tone(440, 0.5, 'sine', 0.12);
        this.tone(880, 0.7, 'sine', 0.1, 0.15);
        break;
      default:
        break;
    }
  }
}
