/**
 * DARBAR (दरबार) — Procedural Web Audio Engine & Web Speech Announcer
 * Zero external audio files. Synthesizes tabla-inspired strikes, mohur coin clinks,
 * bronze Chunauti gong, Vetal drone & bells, silk card flips, and seal stamps.
 */

const MUTE_KEY = "darbar_audio_muted";
const VOICE_KEY = "darbar_voice_enabled";

class DarbarSoundEngine {
  constructor() {
    this._ctx = null;
    this._master = null;
    this._noiseBuffer = null;
    this._muted = this._loadBool(MUTE_KEY, false);
    this._voiceEnabled = this._loadBool(VOICE_KEY, true);
    this._bindUnlock();
  }

  _loadBool(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v === null) return fallback;
      return v === "1";
    } catch {
      return fallback;
    }
  }

  _saveBool(key, val) {
    try {
      localStorage.setItem(key, val ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  }

  _bindUnlock() {
    if (typeof document === "undefined") return;
    const unlock = () => {
      this.unlock();
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
      document.removeEventListener("touchstart", unlock);
    };
    document.addEventListener("pointerdown", unlock, { passive: true, once: true });
    document.addEventListener("keydown", unlock, { passive: true, once: true });
    document.addEventListener("touchstart", unlock, { passive: true, once: true });
  }

  get muted() {
    return this._muted;
  }

  get voiceEnabled() {
    return this._voiceEnabled;
  }

  unlock() {
    if (!this._muted) this._ensure();
  }

  toggleMute() {
    this._muted = !this._muted;
    this._saveBool(MUTE_KEY, this._muted);
    if (this._muted && typeof window !== "undefined" && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    if (this._master && this._ctx) {
      this._master.gain.setTargetAtTime(this._muted ? 0 : 0.48, this._ctx.currentTime, 0.02);
    }
    if (!this._muted) this.click();
    return this._muted;
  }

  toggleVoice() {
    this._voiceEnabled = !this._voiceEnabled;
    this._saveBool(VOICE_KEY, this._voiceEnabled);
    if (!this._voiceEnabled && typeof window !== "undefined" && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    } else {
      this.click();
    }
    return this._voiceEnabled;
  }

  _ensure() {
    if (this._muted || typeof window === "undefined") return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      if (!this._ctx) {
        this._ctx = new AC();
        const master = this._ctx.createGain();
        master.gain.value = 0.48;
        const comp = this._ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 16;
        comp.ratio.value = 4;
        master.connect(comp);
        comp.connect(this._ctx.destination);
        this._master = master;
      }
      if (this._ctx.state === "suspended") this._ctx.resume().catch(() => {});
      return this._ctx;
    } catch {
      return null;
    }
  }

  _noise(ctx) {
    if (this._noiseBuffer && this._noiseBuffer.sampleRate === ctx.sampleRate) {
      return this._noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuffer = buf;
    return buf;
  }

  _tone(ctx, { type = "sine", freq = 440, endFreq = null, delay = 0, attack = 0.006, decay = 0.2, gain = 0.16, filterFreq = null }) {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + decay);
    }
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(gain, start + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);

    if (filterFreq) {
      const flt = ctx.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(filterFreq, start);
      osc.connect(flt);
      flt.connect(amp);
    } else {
      osc.connect(amp);
    }
    amp.connect(this._master);
    osc.start(start);
    osc.stop(start + attack + decay + 0.03);
  }

  _swish(ctx, { delay = 0, duration = 0.12, freq = 1400, gain = 0.09, q = 1.6 }) {
    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._noise(ctx);
    const flt = ctx.createBiquadFilter();
    flt.type = "bandpass";
    flt.frequency.setValueAtTime(freq, start);
    flt.frequency.exponentialRampToValueAtTime(freq * 0.45, start + duration);
    flt.Q.value = q;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(gain, start + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(flt);
    flt.connect(amp);
    amp.connect(this._master);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  // ---- Signature Darbar Sound Effects ----

  click() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "triangle", freq: 620, endFreq: 380, decay: 0.055, gain: 0.1 });
  }

  cardFlip() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._swish(ctx, { duration: 0.14, freq: 1850, gain: 0.1, q: 1.8 });
    this._tone(ctx, { type: "sine", freq: 240, endFreq: 160, decay: 0.06, gain: 0.06 });
  }

  coin(count = 2) {
    const ctx = this._ensure();
    if (!ctx) return;
    const n = Math.min(5, Math.max(1, count));
    for (let i = 0; i < n; i++) {
      const delay = i * 0.065;
      const base = 1046 + (i % 3) * 165;
      this._tone(ctx, { type: "sine", freq: base, delay, decay: 0.19, gain: 0.11 });
      this._tone(ctx, { type: "triangle", freq: base * 2.01, delay, decay: 0.11, gain: 0.06 });
    }
  }

  /** Deep tabla-style thump (bayan) + metallic rim (dayan) */
  tabla(delay = 0) {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sine", freq: 128, endFreq: 76, delay, decay: 0.24, gain: 0.26 });
    this._tone(ctx, { type: "triangle", freq: 340, endFreq: 265, delay: delay + 0.11, decay: 0.13, gain: 0.11 });
  }

  action(type) {
    const ctx = this._ensure();
    if (!ctx) return;
    if (type === "kamaai" || type === "qarz" || type === "tax") {
      this.cardFlip();
      this.coin(type === "tax" ? 3 : 2);
    } else if (type === "chori" || type === "loot_single" || type === "loot_table") {
      this._swish(ctx, { duration: 0.16, freq: 2200, gain: 0.12 });
      this.coin(type === "chori" ? 2 : 4);
    } else if (type === "adal_badal") {
      this.cardFlip();
      setTimeout(() => this.cardFlip(), 90);
    } else if (type === "vadh" || type === "hathya") {
      this._swish(ctx, { duration: 0.2, freq: 950, gain: 0.16, q: 2.2 });
      this._tone(ctx, { type: "sawtooth", freq: 145, endFreq: 62, delay: 0.05, decay: 0.32, gain: 0.18, filterFreq: 480 });
    } else if (type === "maarkaat" || type === "balidhaan") {
      this.vetal();
    } else {
      this.tabla();
    }
  }

  /** Resonant bronze court gong for Chunauti! */
  challenge() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sawtooth", freq: 196, endFreq: 184, decay: 0.65, gain: 0.16, filterFreq: 900 });
    this._tone(ctx, { type: "triangle", freq: 294, endFreq: 278, delay: 0.02, decay: 0.55, gain: 0.12 });
    this._tone(ctx, { type: "sine", freq: 112, endFreq: 72, decay: 0.45, gain: 0.28 });
    this._swish(ctx, { duration: 0.18, freq: 1200, gain: 0.1 });
  }

  /** Crisp brass shield chime for Blocks */
  block() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "triangle", freq: 523.25, decay: 0.28, gain: 0.14 });
    this._tone(ctx, { type: "sine", freq: 783.99, delay: 0.04, decay: 0.32, gain: 0.12 });
    this._tone(ctx, { type: "sine", freq: 1046.5, delay: 0.08, decay: 0.24, gain: 0.07 });
  }

  bluffCaught() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sawtooth", freq: 310, endFreq: 130, decay: 0.42, gain: 0.16, filterFreq: 700 });
    this._tone(ctx, { type: "triangle", freq: 220, endFreq: 110, delay: 0.08, decay: 0.46, gain: 0.14 });
  }

  /** Heavy royal wax seal stamp for EXILED */
  sealStamp() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sine", freq: 110, endFreq: 42, decay: 0.28, gain: 0.34 });
    this._swish(ctx, { duration: 0.09, freq: 650, gain: 0.14, q: 1.2 });
  }

  /** Eerie tanpura fifth drone + silver spirit bell for Vetal / MaarKaat / Balidhaan */
  vetal() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sawtooth", freq: 146.83, endFreq: 142, decay: 0.9, gain: 0.12, filterFreq: 420 });
    this._tone(ctx, { type: "triangle", freq: 220, endFreq: 215, delay: 0.06, decay: 0.85, gain: 0.1 });
    this._tone(ctx, { type: "sine", freq: 880, delay: 0.12, decay: 0.7, gain: 0.09 });
    this._tone(ctx, { type: "sine", freq: 1318.5, delay: 0.18, decay: 0.65, gain: 0.06 });
  }

  /** Countdown clock tick */
  tick(urgent = false) {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, {
      type: urgent ? "square" : "sine",
      freq: urgent ? 980 : 720,
      decay: 0.045,
      gain: urgent ? 0.06 : 0.035,
      filterFreq: 1800,
    });
  }

  /** Regal sitar-inspired victory arpeggio */
  win() {
    const ctx = this._ensure();
    if (!ctx) return;
    const notes = [293.66, 369.99, 440, 587.33, 739.99, 880]; // D major pentatonic-ish royal flourish
    notes.forEach((f, i) => {
      this._tone(ctx, { type: "triangle", freq: f, delay: i * 0.095, decay: 0.55, gain: 0.12 });
      this._tone(ctx, { type: "sine", freq: f * 2, delay: i * 0.095, decay: 0.35, gain: 0.05 });
    });
    this.tabla(0);
  }

  /** Short spoken court announcer using Web Speech API */
  announce(text, opts = {}) {
    if (this._muted || !this._voiceEnabled || !text) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      return;
    }
    try {
      const synth = window.speechSynthesis;
      if (opts.interrupt !== false) synth.cancel();
      const u = new SpeechSynthesisUtterance(String(text));
      u.rate = opts.rate ?? 1.05;
      u.pitch = opts.pitch ?? 0.98;
      u.volume = opts.volume ?? 0.85;
      synth.speak(u);
    } catch {
      // Ignore synthesis restrictions
    }
  }

  reactToEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return;
    for (const ev of events) {
      if (ev.type === "game_started") {
        this.tabla();
        this.cardFlip();
        this.announce("The Darbar begins.");
      } else if (ev.type === "action_declared") {
        this.action(ev.action);
        this.announce(ev.message, { interrupt: true });
      } else if (ev.type === "action_challenged" || ev.type === "block_challenged") {
        this.challenge();
        this.announce(`Chunauti! ${ev.message}`, { interrupt: true, pitch: 0.92 });
      } else if (ev.type === "block_declared") {
        this.block();
        this.announce(ev.message, { interrupt: true });
      } else if (ev.type === "challenge_succeeded_bluff_caught") {
        this.bluffCaught();
      } else if (ev.type === "player_eliminated" || ev.type === "influence_lost") {
        this.sealStamp();
      } else if (ev.type === "anti_draw_win" || ev.type === "game_over") {
        this.win();
        this.announce("Hoon main Samrat!", { interrupt: true });
      }
    }
  }
}

export const sound = new DarbarSoundEngine();
