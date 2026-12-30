/**
 * DARBAR — Bespoke Royal Court Animations & Ambient Ember Layer
 */

class DarbarFX {
  constructor() {
    this.layer = null;
  }

  init() {
    this.layer = document.getElementById("fx-layer");
    const ambient = document.getElementById("ambient-layer");
    if (!ambient || ambient.childElementCount > 0) return;

    for (let i = 0; i < 20; i++) {
      const e = document.createElement("span");
      e.className = "ember";
      const size = 2.5 + Math.random() * 4.5;
      e.style.width = `${size}px`;
      e.style.height = `${size}px`;
      e.style.left = `${Math.random() * 100}%`;
      e.style.animationDuration = `${9 + Math.random() * 14}s`;
      e.style.animationDelay = `-${Math.random() * 18}s`;
      e.style.setProperty("--drift", `${(Math.random() - 0.5) * 90}px`);
      ambient.appendChild(e);
    }
  }

  callout(title, subtitle = "", variant = "gold") {
    if (!this.layer) return;
    const el = document.createElement("div");
    el.className = `fx-callout${variant !== "gold" ? ` fx-callout--${variant}` : ""}`;
    el.innerHTML = `${escapeHtml(title)}${subtitle ? `<span class="fx-callout-sub">${escapeHtml(subtitle)}</span>` : ""}`;
    this.layer.appendChild(el);

    const ring = document.createElement("div");
    ring.className = "fx-ring";
    this.layer.appendChild(ring);

    if (variant === "vetal") {
      const veil = document.createElement("div");
      veil.className = "fx-vetal-veil";
      this.layer.appendChild(veil);
      setTimeout(() => veil.remove(), 1300);
    }

    setTimeout(() => {
      el.remove();
      ring.remove();
    }, 1500);
  }

  coinRain(count = 6) {
    if (!this.layer) return;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.44;
    for (let i = 0; i < count; i++) {
      const c = document.createElement("span");
      c.className = "fx-coin";
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const dist = 90 + Math.random() * 150;
      c.style.left = `${cx}px`;
      c.style.top = `${cy}px`;
      c.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
      c.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
      c.style.animationDelay = `${i * 0.045}s`;
      this.layer.appendChild(c);
      setTimeout(() => c.remove(), 950);
    }
  }

  shakeTable() {
    const app = document.getElementById("app-root");
    if (!app) return;
    app.classList.remove("shake-once");
    void app.offsetWidth;
    app.classList.add("shake-once");
  }

  reactToEvents(events) {
    if (!Array.isArray(events)) return;
    for (const ev of events) {
      if (ev.type === "action_challenged" || ev.type === "block_challenged") {
        this.callout("CHUNAUTI!", ev.message, "danger");
        this.shakeTable();
      } else if (ev.type === "block_declared") {
        this.callout(
          ev.roleCount === 2 ? `2× ${ev.role}` : `${ev.role} BLOCK`,
          ev.message,
          "block",
        );
      } else if (ev.type === "action_declared" && ev.action === "maarkaat") {
        this.callout("MAARKAAT", `Purging ${ev.role === "Vetal" ? "the Court" : ev.role}`, "vetal");
        this.shakeTable();
      } else if (ev.type === "action_declared" && ev.action === "balidhaan") {
        this.callout("BALIDHAAN", "The 10-Coin Sacrifice Begins", "vetal");
        this.shakeTable();
      } else if (ev.type === "action_declared" && (ev.action === "loot_single" || ev.action === "loot_table")) {
        this.callout("LOOT!", "Claiming 2 Mantris", "gold");
        this.coinRain(9);
      } else if (ev.type === "coins_transferred" && ev.amount >= 2) {
        this.coinRain(Math.min(7, ev.amount + 2));
      } else if (ev.type === "player_eliminated") {
        this.callout("EXILED", ev.message, "danger");
        this.shakeTable();
      } else if (ev.type === "anti_draw_win") {
        this.callout("HOON MAIN SAMRAT", "Balidhaan Anti-Draw Victory!", "gold");
        this.coinRain(14);
      } else if (ev.type === "game_over") {
        this.callout("HOON MAIN SAMRAT", ev.message, "gold");
        this.coinRain(14);
      }
    }
  }
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export const fx = new DarbarFX();
