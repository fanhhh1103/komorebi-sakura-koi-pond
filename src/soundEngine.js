// Procedural Japanese summer garden Web Audio soundscape (zero external audio files!)
// Generates gentle breeze, brook murmur, water swish, pebble plop, rice splashes & rain!

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.rainGain = null;
    this.ambientGain = null;
    this.lastSwish = 0;
  }

  toggle() {
    if (!this.ctx) this._init();
    this.enabled = !this.enabled;
    if (this.ctx.state === 'suspended' && this.enabled) {
      this.ctx.resume();
    }
    const now = this.ctx.currentTime;
    this.ambientGain.gain.setTargetAtTime(this.enabled ? 0.09 : 0.0, now, 0.15);
    return this.enabled;
  }

  _init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    // Create 3-second looped pink noise buffer for water & summer breeze
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, sr * 3, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.5;
    }

    // Gentle summer brook + wind bed
    const ambSrc = this.ctx.createBufferSource();
    ambSrc.buffer = buf;
    ambSrc.loop = true;
    const ambFilt = this.ctx.createBiquadFilter();
    ambFilt.type = 'bandpass';
    ambFilt.frequency.value = 620;
    ambFilt.Q.value = 0.65;
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0;
    ambSrc.connect(ambFilt).connect(this.ambientGain).connect(this.ctx.destination);
    ambSrc.start();

    // Summer rainstorm layer
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    const rainFilt = this.ctx.createBiquadFilter();
    rainFilt.type = 'highpass';
    rainFilt.frequency.value = 1100;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilt).connect(this.rainGain).connect(this.ctx.destination);
    rainSrc.start();
  }

  setRainMix(mix) {
    if (!this.ctx || !this.enabled) return;
    this.rainGain.gain.setTargetAtTime(mix * 0.18, this.ctx.currentTime, 0.25);
  }

  playPlop(pitch = 380) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch * 0.72, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.85, now + 0.095);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playSwish() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSwish < 0.09) return;
    this.lastSwish = now;
    this.playPlop(520 + Math.random() * 240);
  }
}
