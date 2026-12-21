// Dawn Rings sound: everything is synthesized with WebAudio, so the game ships no audio files.
// A low propeller hum follows the throttle, wind noise follows airspeed, and short chimes mark
// rings, orbs, warnings and the landing. The context starts on the first user gesture.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(ctx.destination);

    // Propeller: two detuned sawtooths through a low-pass, pitched by throttle in update().
    this.propGain = ctx.createGain(); this.propGain.gain.value = 0.0;
    const propFilter = ctx.createBiquadFilter();
    propFilter.type = 'lowpass'; propFilter.frequency.value = 420;
    this.propA = ctx.createOscillator(); this.propA.type = 'sawtooth'; this.propA.frequency.value = 58;
    this.propB = ctx.createOscillator(); this.propB.type = 'square'; this.propB.frequency.value = 116;
    const propBLevel = ctx.createGain(); propBLevel.gain.value = 0.35;
    this.propA.connect(propFilter);
    this.propB.connect(propBLevel); propBLevel.connect(propFilter);
    propFilter.connect(this.propGain); this.propGain.connect(this.master);
    this.propA.start(); this.propB.start();

    // Wind: looping filtered noise whose level and brightness follow airspeed.
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) { const white = Math.random() * 2 - 1; last = last * 0.72 + white * 0.28; data[i] = last * 1.6; }
    const wind = ctx.createBufferSource(); wind.buffer = buffer; wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 500; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.0;
    wind.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);
    wind.start();
  }

  update(throttle, speed01, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const prop = flying && !this.muted ? 0.05 + throttle * 0.10 : 0;
    this.propGain.gain.setTargetAtTime(prop, t, 0.12);
    this.propA.frequency.setTargetAtTime(46 + throttle * 52, t, 0.15);
    this.propB.frequency.setTargetAtTime(92 + throttle * 104, t, 0.15);
    this.windGain.gain.setTargetAtTime(flying && !this.muted ? speed01 * 0.16 : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(340 + speed01 * 900, t, 0.2);
  }

  tone(freq, at, dur, type = 'sine', level = 0.18) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(at); osc.stop(at + dur + 0.05);
  }

  chime(notes, step = 0.07, type = 'sine', level = 0.16) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    notes.forEach((n, i) => this.tone(n, now + i * step, 0.5, type, level));
  }

  ring(combo) { const base = 523 * Math.pow(1.0595, Math.min(combo, 12)); this.chime([base, base * 1.5, base * 2], 0.055, 'triangle', 0.17); }
  orb() { this.chime([1046, 1568], 0.05, 'sine', 0.12); }
  miss() { this.chime([330, 262], 0.09, 'triangle', 0.10); }
  boost() { this.chime([392, 587, 784, 1175], 0.045, 'sawtooth', 0.07); }
  warning() { this.chime([880, 880], 0.13, 'square', 0.06); }
  thud() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.35);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(gain); gain.connect(this.master);
    osc.start(now); osc.stop(now + 0.45);
  }
  fanfare() { this.chime([523, 659, 784, 1046, 784, 1046, 1318], 0.11, 'triangle', 0.16); }
  click() { this.chime([740], 0, 'triangle', 0.08); }
}
