/**
 * DARBAR — Procedural Web Audio Soundscapes (Tabla-like percussion & chimes)
 */

class DarbarSound {
  constructor() {
    this.muted = false;
    this.ctx = null;
  }

  _ensure() {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx?.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, dur = 0.14, type = "triangle", gainVal = 0.08) {
    const ctx = this._ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    g.gain.setValueAtTime(gainVal, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  click() { this.tone(520, 0.06, "sine", 0.045); }
  coin() { this.tone(880, 0.09, "triangle", 0.06); setTimeout(() => this.tone(1174, 0.12, "triangle", 0.05), 55); }
  challenge() { this.tone(180, 0.28, "sawtooth", 0.07); setTimeout(() => this.tone(140, 0.34, "sawtooth", 0.06), 90); }
  vetal() { this.tone(196, 0.45, "sine", 0.09); setTimeout(() => this.tone(293, 0.5, "triangle", 0.06), 110); }
  win() {
    [392, 493.88, 587.33, 783.99].forEach((f, i) =>
      setTimeout(() => this.tone(f, 0.32, "triangle", 0.08), i * 110)
    );
  }
}

export const sound = new DarbarSound();
