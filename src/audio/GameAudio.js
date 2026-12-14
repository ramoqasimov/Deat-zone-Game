import { settings, onSettingsChange } from '../core/settings.js';

const MAX_VOICES = 8; // zombie voices at the same time
const MAX_HEARING = 55; // metres; further zombies make no sound

// All sounds are synthesised with the Web Audio API, so the game needs no audio files
// and has no licence questions. Real recorded sounds can replace these later.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.voiceEnds = []; // end times of zombie voices playing now
    onSettingsChange(() => {
      if (this.master) this.master.gain.value = settings.volume;
    });
  }

  createContext() {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    return AC ? new AC() : null;
  }

  // Must be called from a click or key press (browser rule).
  unlock() {
    if (!this.ctx) {
      this.ctx = this.createContext();
      if (!this.ctx) return;
      this.master = this.ctx.createGain();
      this.master.gain.value = settings.volume;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  tone({ type = 'sine', f0, f1 = f0, dur, gain = 0.3, delay = 0, filter = 0 }) {
    if (!this.ready) return;
    const c = this.ctx;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      osc.connect(f);
      node = f;
    }
    node.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise({ dur, gain = 0.3, delay = 0, type = 'lowpass', freq = 2000, q = 0.7 }) {
    if (!this.ready) return;
    const c = this.ctx;
    const t0 = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.02);
  }

  shot() {
    this.noise({ dur: 0.14, gain: 0.5, freq: 3200 });
    this.tone({ type: 'sine', f0: 150, f1: 45, dur: 0.12, gain: 0.45 });
  }
  hit(head) {
    this.noise({ dur: 0.07, gain: 0.25, type: 'highpass', freq: head ? 2600 : 900 });
  }
  // ---------- 3D sound ----------
  // The listener is the player's head. Every zombie voice comes from the zombie's position,
  // so it gets louder as it gets close and you can hear which side it is on.
  updateListener(camera) {
    if (!this.ready) return;
    const L = this.ctx.listener;
    const e = camera.matrixWorld.elements;
    const fx = -e[8], fy = -e[9], fz = -e[10]; // forward = -z axis of the camera
    const ux = e[4], uy = e[5], uz = e[6];
    if (L.positionX) {
      L.positionX.value = camera.position.x;
      L.positionY.value = camera.position.y;
      L.positionZ.value = camera.position.z;
      L.forwardX.value = fx; L.forwardY.value = fy; L.forwardZ.value = fz;
      L.upX.value = ux; L.upY.value = uy; L.upZ.value = uz;
    } else if (L.setPosition) {
      L.setPosition(camera.position.x, camera.position.y, camera.position.z);
      L.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  makePanner(x, y, z, rolloff) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 3;
    p.maxDistance = 120;
    p.rolloffFactor = rolloff;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else if (p.setPosition) p.setPosition(x, y, z);
    p.connect(this.master);
    return p;
  }

  curve(k) {
    this.curves = this.curves || {};
    if (!this.curves[k]) {
      const n = 256;
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        c[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
      }
      this.curves[k] = c;
    }
    return this.curves[k];
  }

  // One oscillator voice: pitch glide, vibrato, vowel-like formant filters, distortion, envelope.
  voiceOsc(out, { type = 'sawtooth', f0, f1 = f0, dur, gain = 0.3, vib = null, formants = null, lowpass = 0, drive = 0, attack = 0.06 }) {
    const c = this.ctx;
    const t0 = c.currentTime;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    if (vib) {
      const lfo = c.createOscillator();
      lfo.frequency.value = vib[0];
      const lg = c.createGain();
      lg.gain.value = vib[1];
      lfo.connect(lg);
      lg.connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + dur + 0.05);
    }
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (drive) {
      const ws = c.createWaveShaper();
      ws.curve = this.curve(drive);
      osc.connect(ws);
      node = ws;
    }
    if (formants) {
      const mix = c.createGain();
      for (const f of formants) {
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = f.freq;
        bp.Q.value = f.q;
        const fg = c.createGain();
        fg.gain.value = f.gain;
        node.connect(bp);
        bp.connect(fg);
        fg.connect(mix);
      }
      node = mix;
    }
    if (lowpass) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpass;
      node.connect(lp);
      node = lp;
    }
    node.connect(env);
    env.connect(out);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noiseTo(out, { dur, gain = 0.2, freq = 1000, q = 1, type = 'bandpass' }) {
    const c = this.ctx;
    const t0 = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.02);
  }

  // type: 'walker' (low groan), 'runner' (high, harsh scream), 'brute' (deep roar).
  // pos: { x, y, z } of the zombie, dist: metres from the player. Returns true if a voice was started.
  zombieVoice(type, pos, dist) {
    if (!this.ready || dist > MAX_HEARING) return false;
    const now = this.ctx.currentTime;
    this.voiceEnds = this.voiceEnds.filter((t) => t > now);
    if (this.voiceEnds.length >= MAX_VOICES) return false; // too many at once: skip, keeps the mix clear
    const r = Math.random;
    let dur;
    if (type === 'runner') {
      dur = 0.65 + r() * 0.3;
      const out = this.makePanner(pos.x, pos.y, pos.z, 0.8); // screams carry further
      const f0 = 430 + r() * 140;
      this.voiceOsc(out, { type: 'sawtooth', f0, f1: f0 * 1.9, dur, gain: 0.5, vib: [14, 28], formants: [{ freq: 900, q: 4, gain: 0.8 }, { freq: 2300, q: 5, gain: 0.6 }], drive: 30, attack: 0.04 });
      this.voiceOsc(out, { type: 'square', f0: f0 * 1.5, f1: f0 * 2.6, dur: dur * 0.85, gain: 0.18, vib: [17, 40], drive: 20, attack: 0.04 });
      this.noiseTo(out, { dur: dur * 0.7, gain: 0.16, freq: 2600, q: 0.7, type: 'highpass' });
    } else if (type === 'brute') {
      dur = 1.3 + r() * 0.6;
      const out = this.makePanner(pos.x, pos.y, pos.z, 0.7);
      this.voiceOsc(out, { type: 'sawtooth', f0: 58 + r() * 8, f1: 36, dur, gain: 0.85, vib: [3, 4], lowpass: 420, drive: 20, attack: 0.12 });
      this.voiceOsc(out, { type: 'square', f0: 90, f1: 55, dur, gain: 0.22, lowpass: 300, attack: 0.12 });
      this.noiseTo(out, { dur: dur * 0.9, gain: 0.3, freq: 500, q: 0.8, type: 'lowpass' });
    } else {
      dur = 0.9 + r() * 0.6;
      const out = this.makePanner(pos.x, pos.y, pos.z, 1.0);
      const f0 = 70 + r() * 30;
      this.voiceOsc(out, { type: 'sawtooth', f0, f1: f0 * 0.75, dur, gain: 0.55, vib: [5.5, 6], formants: [{ freq: 480, q: 5, gain: 0.9 }, { freq: 1150, q: 6, gain: 0.5 }], drive: 8 });
      this.noiseTo(out, { dur: dur * 0.8, gain: 0.12, freq: 700, q: 1.2 });
    }
    this.voiceEnds.push(now + dur);
    return true;
  }

  // the snarl when a zombie bites
  zombieAttack(pos, dist) {
    if (!this.ready || dist > 30) return false;
    const out = this.makePanner(pos.x, pos.y, pos.z, 1.0);
    this.voiceOsc(out, { type: 'sawtooth', f0: 170, f1: 85, dur: 0.3, gain: 0.5, formants: [{ freq: 700, q: 4, gain: 1 }], drive: 25, attack: 0.02 });
    this.noiseTo(out, { dur: 0.22, gain: 0.25, freq: 1300, q: 1 });
    return true;
  }

  zombieDeath(pos, dist) {
    if (!this.ready || dist > MAX_HEARING) return false;
    const out = this.makePanner(pos.x, pos.y, pos.z, 1.0);
    this.voiceOsc(out, { type: 'sawtooth', f0: 150, f1: 45, dur: 0.55, gain: 0.3, lowpass: 600, attack: 0.02 });
    return true;
  }

  flashlightClick() {
    this.noise({ dur: 0.03, gain: 0.3, type: 'bandpass', freq: 2500, q: 6 });
  }

  hurt() {
    this.tone({ type: 'sine', f0: 110, f1: 40, dur: 0.25, gain: 0.5 });
    this.noise({ dur: 0.12, gain: 0.25, freq: 700 });
  }
  reload() {
    this.noise({ dur: 0.05, gain: 0.3, type: 'bandpass', freq: 1800, q: 4 });
    this.noise({ dur: 0.06, gain: 0.35, type: 'bandpass', freq: 1200, q: 4, delay: 0.95 });
  }
  dry() {
    this.noise({ dur: 0.03, gain: 0.25, type: 'bandpass', freq: 2200, q: 5 });
  }
  pickup() {
    this.tone({ type: 'sine', f0: 660, f1: 990, dur: 0.14, gain: 0.25 });
  }
  shotgun() {
    this.noise({ dur: 0.28, gain: 0.7, freq: 2200 });
    this.tone({ type: 'sine', f0: 110, f1: 30, dur: 0.25, gain: 0.7 });
    this.noise({ dur: 0.05, gain: 0.3, type: 'bandpass', freq: 1500, q: 4, delay: 0.38 }); // pump
    this.noise({ dur: 0.06, gain: 0.35, type: 'bandpass', freq: 1000, q: 4, delay: 0.5 });
  }
  explosion() {
    this.noise({ dur: 0.9, gain: 0.9, freq: 900 });
    this.tone({ type: 'sine', f0: 90, f1: 22, dur: 0.8, gain: 0.9 });
  }
  throw() {
    this.noise({ dur: 0.18, gain: 0.2, type: 'bandpass', freq: 900, q: 1 });
  }
  shatter() {
    this.noise({ dur: 0.18, gain: 0.45, type: 'highpass', freq: 3500 });
    this.noise({ dur: 0.7, gain: 0.3, freq: 600, delay: 0.05 });
  }
  bounce() {
    if (!this.ready || this.ctx.currentTime - (this.lastBounce || 0) < 0.12) return;
    this.lastBounce = this.ctx.currentTime;
    this.tone({ type: 'square', f0: 900, f1: 500, dur: 0.05, gain: 0.08 });
  }
  jump() {
    this.noise({ dur: 0.08, gain: 0.12, freq: 500 });
  }
  land(impact) {
    const g = Math.min(0.5, 0.1 + impact * 0.02);
    this.tone({ type: 'sine', f0: 90, f1: 40, dur: 0.15, gain: g });
  }
  equip() {
    this.noise({ dur: 0.05, gain: 0.25, type: 'bandpass', freq: 1400, q: 4 });
    this.noise({ dur: 0.05, gain: 0.25, type: 'bandpass', freq: 900, q: 4, delay: 0.12 });
  }
  cash() {
    this.tone({ type: 'sine', f0: 1200, f1: 1500, dur: 0.07, gain: 0.12 });
    this.tone({ type: 'sine', f0: 1800, f1: 2000, dur: 0.09, gain: 0.1, delay: 0.06 });
  }
  chestOpen() {
    this.noise({ dur: 0.5, gain: 0.25, type: 'bandpass', freq: 500, q: 2 });
    this.tone({ type: 'sawtooth', f0: 80, f1: 140, dur: 0.5, gain: 0.12, filter: 400 });
  }
  chestTick() {
    this.tone({ type: 'square', f0: 700 + Math.random() * 300, f1: 600, dur: 0.04, gain: 0.07 });
  }
  chestReward() {
    this.tone({ type: 'sine', f0: 523, f1: 523, dur: 0.18, gain: 0.25 });
    this.tone({ type: 'sine', f0: 659, f1: 659, dur: 0.18, gain: 0.25, delay: 0.12 });
    this.tone({ type: 'sine', f0: 784, f1: 784, dur: 0.35, gain: 0.25, delay: 0.24 });
  }
  wave() {
    this.tone({ type: 'sawtooth', f0: 82, f1: 98, dur: 1.4, gain: 0.25, filter: 500 });
  }
}
