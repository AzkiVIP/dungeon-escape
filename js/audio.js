/**
 * audio.js
 * Lightweight procedural sound effects generated entirely with the Web
 * Audio API — no audio files are loaded. All effects are short synthesized
 * tones/arpeggios routed through a single master gain node so volume and
 * mute controls apply uniformly.
 */

window.DE = window.DE || {};

DE.Audio = class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.masterVolume = 0.7;
  }

  /** Must be called from inside a user-gesture handler the first time. */
  unlock() {
    this._ensureContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
  }

  setMasterVolume(percent0to100) {
    this.masterVolume = Math.max(0, Math.min(100, percent0to100)) / 100;
    if (this.master) {
      this.master.gain.setTargetAtTime(this.masterVolume, this._now(), 0.01);
    }
  }

  play(name) {
    if (!this.enabled) return;
    this._ensureContext();
    if (!this.ctx || this.ctx.state === 'suspended') return; // no gesture yet
    const fn = this._sounds[name];
    if (fn) fn.call(this);
  }

  // ---------- internals ----------

  _ensureContext() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return; // Web Audio unsupported — game still works silently.
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.masterVolume;
    this.master.connect(this.ctx.destination);
  }

  _now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /** Schedules one short oscillator tone with an exponential envelope. */
  _tone({ freq, duration = 0.15, type = 'sine', gain = 0.22, slideTo = null, delay = 0 }) {
    const ctx = this.ctx;
    const t0 = this._now() + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + duration);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  get _sounds() {
    return {
      coin: () => {
        this._tone({ freq: 880, slideTo: 1300, duration: 0.1, type: 'square', gain: 0.16 });
      },
      key: () => {
        this._tone({ freq: 587, slideTo: 880, duration: 0.16, type: 'triangle', gain: 0.2 });
        this._tone({ freq: 880, duration: 0.12, type: 'sine', gain: 0.1, delay: 0.05 });
      },
      unlock: () => {
        this._tone({ freq: 784, duration: 0.22, type: 'triangle', gain: 0.16 });
        this._tone({ freq: 988, duration: 0.26, type: 'triangle', gain: 0.14, delay: 0.06 });
      },
      heal: () => {
        this._tone({ freq: 523, duration: 0.16, type: 'sine', gain: 0.18 });
        this._tone({ freq: 659, duration: 0.22, type: 'sine', gain: 0.18, delay: 0.09 });
      },
      damage: () => {
        this._tone({ freq: 220, slideTo: 90, duration: 0.18, type: 'sawtooth', gain: 0.22 });
      },
      floor: () => {
        this._tone({ freq: 523, duration: 0.1, type: 'square', gain: 0.14 });
        this._tone({ freq: 659, duration: 0.1, type: 'square', gain: 0.14, delay: 0.08 });
        this._tone({ freq: 784, duration: 0.18, type: 'square', gain: 0.16, delay: 0.16 });
      },
      gameover: () => {
        this._tone({ freq: 392, slideTo: 196, duration: 0.55, type: 'sawtooth', gain: 0.2 });
      },
    };
  }
};
