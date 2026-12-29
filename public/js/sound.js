/**
 * COUP: SOVEREIGN COURT — Procedural Web Audio Tabletop Sound Engine
 * Pure ES Module (zero external audio files or dependencies)
 */

const STORAGE_KEY = "coup_sovereign_sound_muted";

class SoundEngine {
  constructor() {
    /** @type {AudioContext | null} */
    this._ctx = null;
    /** @type {GainNode | null} */
    this._masterGain = null;
    /** @type {AudioBuffer | null} */
    this._noiseBuffer = null;
    this._muted = this._loadMutePref();
    this._unlockBound = false;

    this._bindGestureUnlock();
  }

  /* ========================================================================
     Mute Persistence & AudioContext Lifecycle
     ======================================================================== */

  _loadMutePref() {
    try {
      return typeof localStorage !== "undefined" && localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  }

  _saveMutePref(muted) {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(STORAGE_KEY, muted ? "1" : "0");
      }
    } catch {
      // Ignore private browsing / storage quota errors
    }
  }

  _bindGestureUnlock() {
    if (this._unlockBound || typeof document === "undefined") return;
    this._unlockBound = true;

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

  /**
   * Lazily initializes or resumes the AudioContext after a user gesture.
   * Returns null gracefully when muted or unsupported.
   * @returns {AudioContext | null}
   */
  _ensureContext() {
    if (this._muted) return null;
    if (typeof window === "undefined") return null;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      if (!this._ctx) {
        this._ctx = new AudioCtx();

        // Soft mastering bus: masterGain -> compressor -> destination
        const master = this._ctx.createGain();
        master.gain.value = 0.46;

        const compressor = this._ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;

        master.connect(compressor);
        compressor.connect(this._ctx.destination);
        this._masterGain = master;
      }

      if (this._ctx.state === "suspended") {
        this._ctx.resume().catch(() => {});
      }

      return this._ctx;
    } catch {
      return null;
    }
  }

  /** Explicitly warms up the AudioContext on a user interaction. */
  unlock() {
    if (!this._muted) {
      this._ensureContext();
    }
  }

  /** @param {boolean} muted */
  setMuted(muted) {
    this._muted = Boolean(muted);
    this._saveMutePref(this._muted);
    if (this._muted && typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    if (this._masterGain && this._ctx) {
      const now = this._ctx.currentTime;
      this._masterGain.gain.setTargetAtTime(this._muted ? 0 : 0.46, now, 0.015);
    }
  }

  /**
   * Speaks a concise action/event announcement using the browser's Web Speech API.
   * Respects mute state and cancels stale queued utterances so announcements stay crisp.
   * @param {string} text
   * @param {{ rate?: number, pitch?: number, volume?: number, interrupt?: boolean }} [opts]
   */
  announce(text, opts = {}) {
    if (this._muted || !text) return;
    if (
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      return;
    }
    try {
      const synth = window.speechSynthesis;
      if (opts.interrupt !== false) {
        synth.cancel();
      }
      const utter = new SpeechSynthesisUtterance(String(text));
      utter.rate = opts.rate ?? 1.06;
      utter.pitch = opts.pitch ?? 1.0;
      utter.volume = opts.volume ?? 0.88;
      synth.speak(utter);
    } catch {
      // Ignore speech synthesis errors in restricted contexts
    }
  }

  /** @returns {boolean} */
  isMuted() {
    return this._muted;
  }

  /** @returns {boolean} New muted state */
  toggleMute() {
    this.setMuted(!this._muted);
    if (!this._muted) {
      this.playClick();
    }
    return this._muted;
  }

  /* ========================================================================
     Internal Synthesis Primitives
     ======================================================================== */

  _getNoiseBuffer(ctx) {
    if (this._noiseBuffer && this._noiseBuffer.sampleRate === ctx.sampleRate) {
      return this._noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buffer;
    return buffer;
  }

  _playTone(ctx, {
    type = "sine",
    freq = 440,
    endFreq = null,
    start = ctx.currentTime,
    attack = 0.005,
    decay = 0.2,
    peak = 0.2,
    filterType = null,
    filterFreq = 2000,
    filterEndFreq = null,
    filterQ = 1,
    detune = 0,
  }) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + attack + decay);
    }
    if (detune) {
      osc.detune.setValueAtTime(detune, start);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);

    if (filterType) {
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFreq, start);
      filter.Q.value = filterQ;
      if (filterEndFreq !== null) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(40, filterEndFreq),
          start + attack + decay,
        );
      }
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(this._masterGain);
    osc.start(start);
    osc.stop(start + attack + decay + 0.03);
  }

  _playNoise(ctx, {
    start = ctx.currentTime,
    duration = 0.1,
    attack = 0.006,
    peak = 0.16,
    filterType = "bandpass",
    freq = 1200,
    endFreq = null,
    q = 1.4,
  }) {
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, start);
    filter.Q.value = q;
    if (endFreq !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), start + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._masterGain);

    src.start(start);
    src.stop(start + duration + 0.02);
  }

  /* ========================================================================
     Public Tabletop Sound Effects
     ======================================================================== */

  /** Soft wooden/metallic UI tap */
  playClick() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      this._playTone(ctx, {
        type: "triangle",
        freq: 920,
        endFreq: 460,
        start: now,
        attack: 0.002,
        decay: 0.032,
        peak: 0.16,
      });
      this._playTone(ctx, {
        type: "sine",
        freq: 2350,
        start: now,
        attack: 0.001,
        decay: 0.016,
        peak: 0.055,
      });
    } catch {}
  }

  /** Crisp filtered parchment swoosh + card snap */
  playCardFlip() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Parchment air flick
      this._playNoise(ctx, {
        start: now,
        duration: 0.115,
        attack: 0.014,
        peak: 0.22,
        filterType: "bandpass",
        freq: 780,
        endFreq: 2700,
        q: 1.6,
      });
      // Crisp cardstock snap transient
      this._playNoise(ctx, {
        start: now + 0.048,
        duration: 0.034,
        attack: 0.002,
        peak: 0.24,
        filterType: "highpass",
        freq: 2400,
        q: 0.9,
      });
      this._playTone(ctx, {
        type: "triangle",
        freq: 280,
        endFreq: 110,
        start: now + 0.046,
        attack: 0.002,
        decay: 0.042,
        peak: 0.12,
      });
    } catch {}
  }

  /** Quick snappy tabletop card slide */
  playCardDeal() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      this._playNoise(ctx, {
        start: now,
        duration: 0.088,
        attack: 0.008,
        peak: 0.19,
        filterType: "bandpass",
        freq: 1450,
        endFreq: 640,
        q: 1.35,
      });
      this._playTone(ctx, {
        type: "sine",
        freq: 165,
        endFreq: 72,
        start: now + 0.045,
        attack: 0.002,
        decay: 0.048,
        peak: 0.1,
      });
    } catch {}
  }

  /**
   * Bright metallic harmonic gold-coin clink(s), staggered naturally.
   * @param {number} [count=1]
   */
  playCoin(count = 1) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const coins = Math.max(1, Math.min(7, Math.round(count) || 1));
      const now = ctx.currentTime;

      for (let i = 0; i < coins; i++) {
        const t = now + i * 0.072;
        const pitchDrift = 1 + (Math.random() - 0.5) * 0.05 + i * 0.014;
        const base = 2560 * pitchDrift;

        // Minted gold inharmonic metallic partials
        this._playTone(ctx, {
          type: "sine",
          freq: base,
          start: t,
          attack: 0.002,
          decay: 0.24,
          peak: 0.14,
        });
        this._playTone(ctx, {
          type: "sine",
          freq: base * 1.56,
          start: t,
          attack: 0.002,
          decay: 0.18,
          peak: 0.095,
        });
        this._playTone(ctx, {
          type: "sine",
          freq: base * 2.13,
          start: t,
          attack: 0.001,
          decay: 0.11,
          peak: 0.055,
        });
        // Tiny strike click
        this._playNoise(ctx, {
          start: t,
          duration: 0.015,
          attack: 0.001,
          peak: 0.11,
          filterType: "highpass",
          freq: 4600,
        });
      }
    } catch {}
  }

  /**
   * Distinct subtle musical cue tailored to each of the 7 Coup actions.
   * @param {string} actionType
   */
  playAction(actionType) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      switch (actionType) {
        case "income": {
          this.playCoin(1);
          break;
        }
        case "foreign_aid": {
          this.playCoin(2);
          break;
        }
        case "tax": {
          // Regal Duke imperial fifth shimmer + 3 sovereigns
          this._playTone(ctx, {
            type: "triangle",
            freq: 293.66, // D4
            start: now,
            attack: 0.015,
            decay: 0.28,
            peak: 0.12,
            filterType: "lowpass",
            filterFreq: 1400,
          });
          this._playTone(ctx, {
            type: "sine",
            freq: 440, // A4
            start: now + 0.04,
            attack: 0.012,
            decay: 0.28,
            peak: 0.11,
          });
          this.playCoin(3);
          break;
        }
        case "steal": {
          // Brisk naval/stealth dual sweep + coin clink
          this._playTone(ctx, {
            type: "triangle",
            freq: 392,
            endFreq: 523.25,
            start: now,
            attack: 0.008,
            decay: 0.14,
            peak: 0.13,
          });
          this._playTone(ctx, {
            type: "sine",
            freq: 523.25,
            endFreq: 659.25,
            start: now + 0.065,
            attack: 0.006,
            decay: 0.16,
            peak: 0.12,
          });
          this.playCoin(2);
          break;
        }
        case "assassinate": {
          // Subtle cold steel stiletto unsheathe + tense dark pulse
          this._playNoise(ctx, {
            start: now,
            duration: 0.17,
            attack: 0.012,
            peak: 0.19,
            filterType: "bandpass",
            freq: 2200,
            endFreq: 5800,
            q: 5.5,
          });
          this._playTone(ctx, {
            type: "sine",
            freq: 3180,
            endFreq: 4240,
            start: now + 0.02,
            attack: 0.01,
            decay: 0.18,
            peak: 0.065,
          });
          this._playTone(ctx, {
            type: "triangle",
            freq: 146.83, // D3
            endFreq: 98,
            start: now + 0.03,
            attack: 0.008,
            decay: 0.28,
            peak: 0.2,
          });
          break;
        }
        case "exchange": {
          // Twin diplomatic parchment slides + delicate chime
          this.playCardDeal();
          setTimeout(() => this.playCardFlip(), 85);
          this._playTone(ctx, {
            type: "sine",
            freq: 659.25, // E5
            start: now + 0.05,
            attack: 0.008,
            decay: 0.24,
            peak: 0.09,
          });
          this._playTone(ctx, {
            type: "sine",
            freq: 783.99, // G5
            start: now + 0.12,
            attack: 0.008,
            decay: 0.26,
            peak: 0.09,
          });
          break;
        }
        case "coup": {
          this.playCoup();
          break;
        }
        default: {
          this.playClick();
          break;
        }
      }
    } catch {}
  }

  /** Sharp tense low brass/string clash sting */
  playChallenge() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Tight low timpani clash hit
      this._playTone(ctx, {
        type: "sine",
        freq: 128,
        endFreq: 54,
        start: now,
        attack: 0.004,
        decay: 0.28,
        peak: 0.34,
      });

      // Tense Renaissance horn/string minor-2nd & tritone sting (D3, Eb3, Ab3)
      const freqs = [146.83, 155.56, 207.65, 293.66];
      freqs.forEach((freq, idx) => {
        this._playTone(ctx, {
          type: "sawtooth",
          freq,
          start: now + 0.008 * idx,
          attack: 0.012,
          decay: 0.42,
          peak: 0.085,
          filterType: "lowpass",
          filterFreq: 2100,
          filterEndFreq: 420,
          filterQ: 2.2,
          detune: idx % 2 === 0 ? -4 : 5,
        });
      });

      // Sharp metallic blade clash accent
      this._playNoise(ctx, {
        start: now,
        duration: 0.08,
        attack: 0.002,
        peak: 0.17,
        filterType: "bandpass",
        freq: 3400,
        q: 3,
      });
    } catch {}
  }

  /** Resonant metallic shield chime */
  playBlock() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Tempered steel & brass shield strike
      const partials = [
        { freq: 587.33, peak: 0.16, decay: 0.44 }, // D5
        { freq: 880.0, peak: 0.12, decay: 0.38 },  // A5
        { freq: 1479.98, peak: 0.075, decay: 0.26 },
        { freq: 2110.0, peak: 0.045, decay: 0.16 },
      ];
      partials.forEach((p) => {
        this._playTone(ctx, {
          type: "sine",
          freq: p.freq,
          start: now,
          attack: 0.003,
          decay: p.decay,
          peak: p.peak,
        });
      });

      // Warm resonant body
      this._playTone(ctx, {
        type: "triangle",
        freq: 293.66,
        start: now,
        attack: 0.004,
        decay: 0.32,
        peak: 0.14,
      });

      this._playNoise(ctx, {
        start: now,
        duration: 0.028,
        attack: 0.001,
        peak: 0.14,
        filterType: "highpass",
        freq: 3600,
      });
    } catch {}
  }

  /** Triumphant golden fifth chord shimmer */
  playProof() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Radiant ascending golden fifth + major tenth shimmer
      const notes = [587.33, 880.0, 1174.66, 1479.98]; // D5, A5, D6, F#6
      notes.forEach((freq, i) => {
        const t = now + i * 0.052;
        this._playTone(ctx, {
          type: "triangle",
          freq,
          start: t,
          attack: 0.008,
          decay: 0.48 - i * 0.04,
          peak: 0.13,
          filterType: "lowpass",
          filterFreq: 4200,
        });
        this._playTone(ctx, {
          type: "sine",
          freq: freq * 2,
          start: t,
          attack: 0.006,
          decay: 0.28,
          peak: 0.04,
        });
      });
    } catch {}
  }

  /** Dramatic descending minor sting + wax/glass fracture crunch */
  playBluffCaught() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Crisp fracture / seal crack burst
      this._playNoise(ctx, {
        start: now,
        duration: 0.095,
        attack: 0.002,
        peak: 0.26,
        filterType: "highpass",
        freq: 1950,
        endFreq: 4800,
        q: 1.5,
      });
      this._playNoise(ctx, {
        start: now + 0.032,
        duration: 0.06,
        attack: 0.002,
        peak: 0.18,
        filterType: "bandpass",
        freq: 3200,
        q: 2.2,
      });

      // Descending ominous diminished sting (F4 -> E4 -> C#4 -> A3)
      const descent = [
        { freq: 349.23, offset: 0.0 },
        { freq: 329.63, offset: 0.075 },
        { freq: 277.18, offset: 0.155 },
        { freq: 220.0, offset: 0.245 },
      ];
      descent.forEach((n, idx) => {
        const isLast = idx === descent.length - 1;
        this._playTone(ctx, {
          type: "sawtooth",
          freq: n.freq,
          start: now + n.offset,
          attack: 0.008,
          decay: isLast ? 0.52 : 0.18,
          peak: isLast ? 0.11 : 0.09,
          filterType: "lowpass",
          filterFreq: 1500,
          filterEndFreq: 380,
        });
      });
    } catch {}
  }

  /** Deep cinematic timpani boom + crimson D-minor chord */
  playCoup() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Sub-resonant imperial timpani impact
      this._playTone(ctx, {
        type: "sine",
        freq: 118,
        endFreq: 39,
        start: now,
        attack: 0.005,
        decay: 0.72,
        peak: 0.45,
      });
      this._playTone(ctx, {
        type: "triangle",
        freq: 92,
        endFreq: 44,
        start: now,
        attack: 0.004,
        decay: 0.42,
        peak: 0.26,
      });
      this._playNoise(ctx, {
        start: now,
        duration: 0.16,
        attack: 0.003,
        peak: 0.22,
        filterType: "lowpass",
        freq: 520,
        endFreq: 140,
      });

      // Dramatic dark crimson D-minor brass chord
      const chord = [73.42, 110.0, 174.61, 220.0, 293.66]; // D2, A2, F3, A3, D4
      chord.forEach((freq, i) => {
        this._playTone(ctx, {
          type: "sawtooth",
          freq,
          start: now + 0.02,
          attack: 0.025,
          decay: 0.85,
          peak: i === 0 ? 0.11 : 0.075,
          filterType: "lowpass",
          filterFreq: 1250,
          filterEndFreq: 260,
          filterQ: 1.6,
          detune: (i - 2) * 3.5,
        });
      });
    } catch {}
  }

  /** Gentle elegant Venetian brass bell alerting your turn */
  playTurnBell() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Subtle A5 + E6 harmonic bell shimmer
      this._playTone(ctx, {
        type: "sine",
        freq: 880,
        start: now,
        attack: 0.006,
        decay: 0.56,
        peak: 0.14,
      });
      this._playTone(ctx, {
        type: "sine",
        freq: 1318.51, // E6
        start: now + 0.055,
        attack: 0.005,
        decay: 0.52,
        peak: 0.095,
      });
      this._playTone(ctx, {
        type: "sine",
        freq: 1760,
        start: now + 0.055,
        attack: 0.004,
        decay: 0.3,
        peak: 0.035,
      });
    } catch {}
  }

  /** Regal Renaissance sovereign victory fanfare arpeggio */
  playVictory() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // D major sovereign fanfare: D4 -> F#4 -> A4 -> D5 -> F#5 -> A5
      const arpeggio = [
        { freq: 293.66, t: 0.0, dur: 0.36 },
        { freq: 369.99, t: 0.09, dur: 0.36 },
        { freq: 440.0, t: 0.18, dur: 0.38 },
        { freq: 587.33, t: 0.28, dur: 0.55 },
        { freq: 739.99, t: 0.4, dur: 0.65 },
        { freq: 880.0, t: 0.52, dur: 1.1 },
      ];

      arpeggio.forEach((n) => {
        this._playTone(ctx, {
          type: "triangle",
          freq: n.freq,
          start: now + n.t,
          attack: 0.012,
          decay: n.dur,
          peak: 0.13,
          filterType: "lowpass",
          filterFreq: 3200,
        });
        this._playTone(ctx, {
          type: "sine",
          freq: n.freq * 2,
          start: now + n.t,
          attack: 0.01,
          decay: n.dur * 0.72,
          peak: 0.045,
        });
      });

      // Warm sustained concluding sovereign chord (D3, A3, D4, F#4)
      const finale = [146.83, 220.0, 293.66, 369.99, 587.33];
      finale.forEach((freq, idx) => {
        this._playTone(ctx, {
          type: "sawtooth",
          freq,
          start: now + 0.52,
          attack: 0.05,
          decay: 1.35,
          peak: 0.055,
          filterType: "lowpass",
          filterFreq: 1850,
          filterEndFreq: 680,
          detune: (idx - 2) * 3,
        });
      });
    } catch {}
  }
}

export const soundFX = new SoundEngine();
export default soundFX;
