// Synthesized WebAudio sound effects — no audio assets. The context is
// created lazily on the first user interaction, per autoplay rules.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, duration, { type = 'sine', volume = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + duration);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  noise(duration, { volume = 0.12, delay = 0, lowpass = 900 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(this.master);
    source.start(t0);
  }

  footstep() { this.noise(0.07, { volume: 0.045, lowpass: 500 }); }
  dash() { this.noise(0.22, { volume: 0.09, lowpass: 1400 }); }
  gem() {
    this.tone(1180, 0.16, { type: 'sine', volume: 0.16 });
    this.tone(1770, 0.22, { type: 'sine', volume: 0.12, delay: 0.06 });
  }
  oil() {
    this.tone(420, 0.18, { type: 'triangle', volume: 0.16, slideTo: 720 });
    this.noise(0.15, { volume: 0.05, lowpass: 900 });
  }
  keyPickup() {
    [660, 880, 1320].forEach((f, i) => this.tone(f, 0.2, { type: 'triangle', volume: 0.15, delay: i * 0.09 }));
  }
  unlock() {
    this.noise(0.12, { volume: 0.14, lowpass: 2200 });
    this.tone(196, 0.4, { type: 'triangle', volume: 0.2, delay: 0.08 });
    this.tone(392, 0.5, { type: 'triangle', volume: 0.16, delay: 0.16 });
    this.tone(587, 0.6, { type: 'sine', volume: 0.14, delay: 0.24 });
  }
  locked() {
    this.tone(150, 0.14, { type: 'square', volume: 0.07 });
    this.tone(130, 0.18, { type: 'square', volume: 0.07, delay: 0.12 });
  }
  pulse() { this.tone(520, 0.7, { type: 'sine', volume: 0.14, slideTo: 1560 }); }
  portal() { this.tone(300, 0.45, { type: 'sine', volume: 0.15, slideTo: 1200 }); }
  alarm() {
    this.tone(880, 0.16, { type: 'square', volume: 0.06 });
    this.tone(880, 0.16, { type: 'square', volume: 0.06, delay: 0.2 });
  }
  caught() {
    this.tone(320, 0.5, { type: 'sawtooth', volume: 0.12, slideTo: 90 });
    this.noise(0.3, { volume: 0.1, lowpass: 700 });
  }
  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.45, { type: 'triangle', volume: 0.17, delay: i * 0.13 }));
    this.tone(1319, 0.8, { type: 'sine', volume: 0.12, delay: 0.55 });
  }
  gameOver() {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, { type: 'triangle', volume: 0.15, delay: i * 0.18 }));
  }
}
