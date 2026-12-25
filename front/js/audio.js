// Efeitos sonoros sintetizados com Web Audio API (sem arquivos externos).
const STORAGE_KEY = 'batalha_naval_som';

class SoundManager {
  constructor() {
    this.enabled = this.readPreference();
    this.ctx = null;
  }

  readPreference() {
    try {
      return window.localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch (error) {
      return true;
    }
  }

  persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, this.enabled ? 'on' : 'off');
    } catch (error) {
      // Armazenamento indisponível: preferência vale só para a sessão.
    }
  }

  unlock() {
    if (!this.enabled) {
      return null;
    }
    try {
      if (!this.ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) {
          return null;
        }
        this.ctx = new Ctx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch (error) {
      return null;
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.persist();
    if (this.enabled) {
      this.unlock();
    }
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  ready() {
    if (!this.enabled) {
      return null;
    }
    const ctx = this.unlock();
    return ctx && ctx.state === 'running' ? ctx : null;
  }

  tone(freq, delay, duration, type = 'sine', volume = 0.05, endFreq = null) {
    const ctx = this.ready();
    if (!ctx) {
      return;
    }
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    } catch (error) {
      // Som é opcional; nunca interrompe o jogo.
    }
  }

  noise(duration, startFreq, endFreq, volume = 0.12, delay = 0) {
    const ctx = this.ready();
    if (!ctx) {
      return;
    }
    try {
      const start = ctx.currentTime + delay;
      const sampleCount = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(startFreq, start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start(start);
      source.stop(start + duration + 0.02);
    } catch (error) {
      // Som é opcional.
    }
  }

  click() {
    this.tone(660, 0, 0.05, 'triangle', 0.025, 520);
  }

  confirm() {
    this.tone(520, 0, 0.09, 'sine', 0.045);
    this.tone(780, 0.09, 0.14, 'sine', 0.045);
  }

  error() {
    this.tone(190, 0, 0.12, 'square', 0.02, 130);
    this.tone(150, 0.14, 0.16, 'square', 0.02, 100);
  }

  miss() {
    this.tone(340, 0, 0.2, 'sine', 0.05, 150);
    this.noise(0.25, 900, 300, 0.03);
  }

  hit() {
    this.noise(0.38, 1400, 140, 0.16);
    this.tone(110, 0, 0.32, 'sine', 0.14, 42);
  }

  sunk() {
    this.noise(0.75, 1700, 90, 0.2);
    this.tone(92, 0, 0.6, 'sine', 0.2, 28);
    this.noise(0.35, 800, 70, 0.12, 0.22);
    this.tone(60, 0.22, 0.32, 'triangle', 0.1, 26);
  }

  victory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      this.tone(freq, index * 0.13, 0.32, 'triangle', 0.07);
    });
    this.tone(1318.5, 0.52, 0.55, 'sine', 0.05);
  }

  defeat() {
    [329.63, 277.18, 220.0, 164.81].forEach((freq, index) => {
      this.tone(freq, index * 0.17, 0.42, 'sawtooth', 0.03, freq * 0.82);
    });
  }
}

export const sound = new SoundManager();
