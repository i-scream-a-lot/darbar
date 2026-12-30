/**
 * DARBAR (दरबार) — Procedural Audio & Fluent Succinct Voice Announcer
 * Zero player names spoken: glows the player's House Color visually and announces
 * only crisp 1–2 word action cues using the highest-quality natural voice available.
 */

const MUTE_KEY = "darbar_audio_muted";
const VOICE_KEY = "darbar_voice_enabled";

const ACTION_BANTER = {
  kamaai: ["Pocket one.", "Easy coin, safe.", "Taking one."],
  qarz: ["Grabbing two.", "Two from the Khazana.", "Taking two."],
  tax: ["Tax time! Three.", "Collecting three.", "Three for the purse."],
  chori: ["Snatching two!", "Yoink — two coins!", "Hand over two!"],
  loot_single: ["Big loot! Three!", "Raiding three!"],
  loot_table: ["Table loot! Pay up!", "Everyone toss in one!"],
  adal_badal: ["Swapping cards.", "Fresh peek.", "Mixing the hand."],
  vadh: ["Hit ordered!", "Blade out!", "Strike!"],
  hathya: ["Coup time!", "Eight down — no blocking!", "Big swing!"],
  balidhaan: ["Sacrifice! Pay five or drop!", "Perilous sacrifice!"],
};

const REACTION_BANTER = {
  block: (role, isPair) => isPair
    ? ["Double block!", "Whoa — pair block!"]
    : [`Hold up — ${role} block!`, `Blocked by ${role}!`, `${role} says no!`],
  challenge: ["Chunauti! Prove it!", "Calling bluff!", "Show it!"],
  caught: ["Busted!", "Bluff caught!", "Nice try — caught!"],
  proven: ["Checks out!", "Real deal!", "Oops — legit!"],
  maarkaat_discard: ["Tossed!", "Dropped one."],
  maarkaat_claim_absent: ["None here.", "Clean hands."],
  balidhaan_escape: ["Escaped for five!", "Bought out!"],
  eliminated: ["Outta court!", "Exiled!"],
  win: ["Hoon main Samrat!", "Crown claimed!"],
  start: ["Courts open — begin!", "Cards out — let's play!"],
};

class DarbarSoundEngine {
  constructor() {
    this._ctx = null;
    this._master = null;
    this._noiseBuffer = null;
    this._muted = this._loadBool(MUTE_KEY, false);
    this._voiceEnabled = this._loadBool(VOICE_KEY, true);
    this._preferredVoice = null;
    this._lastSpokenAt = 0;
    this._lastCueKey = {};
    this._bindUnlock();
    this._initVoices();
  }

  _loadBool(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v === "1";
    } catch {
      return fallback;
    }
  }

  _saveBool(key, val) {
    try { localStorage.setItem(key, val ? "1" : "0"); } catch {}
  }

  _initVoices() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const pickVoice = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      if (!voices.length) return;
      // Rank natural / enhanced voices (prefer smooth English voices; Indian English natural voices shine here)
      const score = (v) => {
        let s = 0;
        const n = (v.name || "").toLowerCase();
        const lang = (v.lang || "").toLowerCase();
        if (lang.startsWith("en")) s += 20;
        if (lang === "en-in") s += 14;
        if (lang === "en-gb") s += 8;
        if (n.includes("natural") || n.includes("neural") || n.includes("enhanced") || n.includes("premium")) s += 40;
        if (n.includes("aria") || n.includes("samantha") || n.includes("daniel") || n.includes("rishi") || n.includes("veena") || n.includes("karen") || n.includes("moira")) s += 22;
        if (n.includes("google") && lang.startsWith("en")) s += 16;
        if (n.includes("compact") || n.includes("espeak")) s -= 30;
        return s;
      };
      this._preferredVoice = [...voices].sort((a, b) => score(b) - score(a))[0] || null;
    };
    pickVoice();
    window.speechSynthesis.addEventListener?.("voiceschanged", pickVoice);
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

  get muted() { return this._muted; }
  get voiceEnabled() { return this._voiceEnabled; }

  unlock() { if (!this._muted) this._ensure(); }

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
      this.announce("Voice ready", { priority: true });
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
    if (this._noiseBuffer && this._noiseBuffer.sampleRate === ctx.sampleRate) return this._noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._noiseBuffer = buf;
    return buf;
  }

  _tone(ctx, { type = "sine", freq = 440, endFreq = null, delay = 0, attack = 0.006, decay = 0.2, gain = 0.16, filterFreq = null }) {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + decay);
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

  click() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "triangle", freq: 620, endFreq: 380, decay: 0.055, gain: 0.09 });
  }

  yourTurn() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sine", freq: 587.33, decay: 0.18, gain: 0.1 });
    this._tone(ctx, { type: "triangle", freq: 880, delay: 0.075, decay: 0.24, gain: 0.09 });
  }

  cardFlip() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._swish(ctx, { duration: 0.13, freq: 1850, gain: 0.1, q: 1.8 });
    this._tone(ctx, { type: "sine", freq: 240, endFreq: 160, decay: 0.06, gain: 0.05 });
  }

  coin(count = 2) {
    const ctx = this._ensure();
    if (!ctx) return;
    const n = Math.min(5, Math.max(1, count));
    for (let i = 0; i < n; i++) {
      const delay = i * 0.065;
      const base = 1046 + (i % 3) * 165;
      this._tone(ctx, { type: "sine", freq: base, delay, decay: 0.18, gain: 0.1 });
      this._tone(ctx, { type: "triangle", freq: base * 2.01, delay, decay: 0.1, gain: 0.055 });
    }
  }

  tabla(delay = 0) {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sine", freq: 128, endFreq: 76, delay, decay: 0.24, gain: 0.24 });
    this._tone(ctx, { type: "triangle", freq: 340, endFreq: 265, delay: delay + 0.11, decay: 0.13, gain: 0.1 });
  }

  action(type) {
    const ctx = this._ensure();
    if (!ctx) return;
    if (type === "kamaai" || type === "qarz" || type === "tax") {
      this.cardFlip();
      this.coin(type === "tax" ? 3 : type === "qarz" ? 2 : 1);
    } else if (type === "chori" || type === "loot_single" || type === "loot_table") {
      this._swish(ctx, { duration: 0.16, freq: 2200, gain: 0.11 });
      this.coin(type === "chori" ? 2 : 4);
    } else if (type === "adal_badal") {
      this.cardFlip();
      setTimeout(() => this.cardFlip(), 95);
    } else if (type === "vadh" || type === "hathya") {
      this._swish(ctx, { duration: 0.2, freq: 950, gain: 0.15, q: 2.2 });
      this._tone(ctx, { type: "sawtooth", freq: 145, endFreq: 62, delay: 0.05, decay: 0.3, gain: 0.17, filterFreq: 480 });
    } else if (type === "maarkaat" || type === "balidhaan") {
      this.vetal();
    } else {
      this.tabla();
    }
  }

  challenge() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sawtooth", freq: 196, endFreq: 184, decay: 0.6, gain: 0.15, filterFreq: 860 });
    this._tone(ctx, { type: "triangle", freq: 294, endFreq: 278, delay: 0.02, decay: 0.5, gain: 0.11 });
    this._tone(ctx, { type: "sine", freq: 112, endFreq: 72, decay: 0.42, gain: 0.26 });
    this._swish(ctx, { duration: 0.16, freq: 1200, gain: 0.09 });
  }

  block() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "triangle", freq: 523.25, decay: 0.26, gain: 0.13 });
    this._tone(ctx, { type: "sine", freq: 783.99, delay: 0.04, decay: 0.3, gain: 0.11 });
    this._tone(ctx, { type: "sine", freq: 1046.5, delay: 0.08, decay: 0.22, gain: 0.065 });
  }

  bluffCaught() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sawtooth", freq: 310, endFreq: 130, decay: 0.4, gain: 0.15, filterFreq: 680 });
    this._tone(ctx, { type: "triangle", freq: 220, endFreq: 110, delay: 0.08, decay: 0.44, gain: 0.13 });
  }

  proven() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "triangle", freq: 440, decay: 0.18, gain: 0.11 });
    this._tone(ctx, { type: "triangle", freq: 659.25, delay: 0.07, decay: 0.28, gain: 0.11 });
  }

  sealStamp() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sine", freq: 110, endFreq: 42, decay: 0.28, gain: 0.32 });
    this._swish(ctx, { duration: 0.09, freq: 650, gain: 0.13, q: 1.2 });
  }

  vetal() {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, { type: "sawtooth", freq: 146.83, endFreq: 142, decay: 0.85, gain: 0.11, filterFreq: 420 });
    this._tone(ctx, { type: "triangle", freq: 220, endFreq: 215, delay: 0.06, decay: 0.8, gain: 0.095 });
    this._tone(ctx, { type: "sine", freq: 880, delay: 0.12, decay: 0.65, gain: 0.085 });
  }

  tick(urgent = false) {
    const ctx = this._ensure();
    if (!ctx) return;
    this._tone(ctx, {
      type: urgent ? "square" : "sine",
      freq: urgent ? 980 : 720,
      decay: 0.04,
      gain: urgent ? 0.055 : 0.03,
      filterFreq: 1800,
    });
  }

  win() {
    const ctx = this._ensure();
    if (!ctx) return;
    [293.66, 369.99, 440, 587.33, 739.99, 880].forEach((f, i) => {
      this._tone(ctx, { type: "triangle", freq: f, delay: i * 0.095, decay: 0.52, gain: 0.11 });
      this._tone(ctx, { type: "sine", freq: f * 2, delay: i * 0.095, decay: 0.32, gain: 0.045 });
    });
    this.tabla(0);
  }

  /** Fluent, concise spoken cue — never reads verbose names or log text */
  announce(text, { priority = false } = {}) {
    if (this._muted || !this._voiceEnabled || !text) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      return;
    }
    const now = Date.now();
    if (!priority && now - this._lastSpokenAt < 280) return;
    this._lastSpokenAt = now;

    try {
      const synth = window.speechSynthesis;
      if (priority || synth.pending) synth.cancel();
      const u = new SpeechSynthesisUtterance(String(text));
      if (this._preferredVoice) u.voice = this._preferredVoice;
      u.rate = 0.98;
      u.pitch = 0.98;
      u.volume = 0.9;
      synth.speak(u);
    } catch {
      // Ignore synthesis errors
    }
  }

  _pickBanter(key, options) {
    if (!Array.isArray(options) || options.length === 0) return "";
    if (options.length === 1) return options[0];
    const prev = this._lastCueKey[key];
    const pool = options.filter((o) => o !== prev);
    const chosen = pool[Math.floor(Math.random() * pool.length)] || options[0];
    this._lastCueKey[key] = chosen;
    return chosen;
  }

  /**
   * Reacts with crisp SFX + colloquial, succinct action/counteraction banter
   * (zero player names — House Color glow shows who acted).
   */
  reactToEvents(events, viewerPlayerId = null) {
    if (!Array.isArray(events) || events.length === 0) return;
    // Speak only the highest-signal event in a batch so speech stays natural and un-cluttered
    let cue = null;
    let cuePriority = false;

    for (const ev of events) {
      if (ev.type === "game_started") {
        this.tabla();
        this.cardFlip();
        cue = this._pickBanter("start", REACTION_BANTER.start);
      } else if (ev.type === "turn_started" && viewerPlayerId && ev.actorId === viewerPlayerId) {
        this.yourTurn();
      } else if (ev.type === "action_declared") {
        this.action(ev.action);
        if (ev.action === "maarkaat") {
          const role = ev.message.match(/purging\s+([A-Za-z]+)/i)?.[1] || "";
          cue = role
            ? this._pickBanter("maarkaat", [`Purge ${role}!`, `Show your ${role}!`])
            : "Purge time!";
          cuePriority = true;
        } else if (ACTION_BANTER[ev.action]) {
          cue = this._pickBanter(ev.action, ACTION_BANTER[ev.action]);
          cuePriority = true;
        }
      } else if (ev.type === "block_declared") {
        this.block();
        cue = this._pickBanter(
          `block_${ev.role}_${ev.roleCount}`,
          REACTION_BANTER.block(ev.role, ev.roleCount === 2),
        );
        cuePriority = true;
      } else if (ev.type === "action_challenged" || ev.type === "block_challenged") {
        this.challenge();
        cue = this._pickBanter("challenge", REACTION_BANTER.challenge);
        cuePriority = true;
      } else if (ev.type === "challenge_succeeded_bluff_caught") {
        this.bluffCaught();
        cue = this._pickBanter("caught", REACTION_BANTER.caught);
        cuePriority = true;
      } else if (ev.type === "challenge_failed_proof_revealed") {
        this.proven();
        cue = this._pickBanter("proven", REACTION_BANTER.proven);
        cuePriority = true;
      } else if (ev.type === "maarkaat_discard") {
        this.sealStamp();
        cue = this._pickBanter("discard", REACTION_BANTER.maarkaat_discard);
      } else if (ev.type === "maarkaat_claim_absent") {
        this.click();
        cue = this._pickBanter("absent", REACTION_BANTER.maarkaat_claim_absent);
      } else if (ev.type === "balidhaan_escape") {
        this.block();
        cue = this._pickBanter("escape", REACTION_BANTER.balidhaan_escape);
        cuePriority = true;
      } else if (ev.type === "player_eliminated") {
        this.sealStamp();
        cue = this._pickBanter("eliminated", REACTION_BANTER.eliminated);
        cuePriority = true;
      } else if (ev.type === "anti_draw_win" || ev.type === "game_over") {
        this.win();
        cue = this._pickBanter("win", REACTION_BANTER.win);
        cuePriority = true;
      }
    }

    if (cue) this.announce(cue, { priority: cuePriority });
  }
}

export const sound = new DarbarSoundEngine();
