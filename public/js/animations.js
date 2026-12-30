/**
 * DARBAR — Coordinate-Accurate Action Choreography, Player-Color FX & Tether Arcs
 */

import { getPlayerColor } from "./cardRenderer.js";

function centerOf(selectorOrEl) {
  const el = typeof selectorOrEl === "string" ? document.querySelector(selectorOrEl) : selectorOrEl;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, el };
}

function anchorForId(id) {
  if (!id || id === "treasury") return centerOf("[data-vault]");
  if (id === "deck") return centerOf("[data-deck]");
  return centerOf(`[data-player-id="${id}"]`);
}

function colorForPlayer(state, playerId, fallback = "#f5b942") {
  if (!state || !playerId) return fallback;
  const p = state.players.find((x) => x.id === playerId);
  return p ? getPlayerColor(p.seatIndex).hex : fallback;
}

class DarbarFX {
  constructor() {
    this.layer = null;
  }

  init() {
    this.layer = document.getElementById("fx-layer");
    const ambient = document.getElementById("ambient-layer");
    if (!ambient || ambient.childElementCount > 0) return;

    for (let i = 0; i < 24; i++) {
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

  callout(title, subtitle = "", accent = "#f5b942", extraClass = "") {
    if (!this.layer) return;
    const el = document.createElement("div");
    el.className = `fx-callout${extraClass ? ` ${extraClass}` : ""}`;
    el.style.setProperty("--fx-accent", accent);
    el.innerHTML = `${escapeHtml(title)}${subtitle ? `<span class="fx-callout-sub">${escapeHtml(subtitle)}</span>` : ""}`;
    this.layer.appendChild(el);
    setTimeout(() => el.remove(), 1380);
  }

  ringAt(pos, accent = "#f5b942") {
    if (!this.layer || !pos) return;
    const r = document.createElement("div");
    r.className = "fx-ring";
    r.style.left = `${pos.x}px`;
    r.style.top = `${pos.y}px`;
    r.style.setProperty("--fx-accent", accent);
    this.layer.appendChild(r);
    setTimeout(() => r.remove(), 840);
  }

  flyCoins(fromId, toId, count = 2, accent = "#fbbf24") {
    if (!this.layer) return;
    const a = anchorForId(fromId);
    const b = anchorForId(toId);
    if (!a || !b) return;
    const n = Math.min(6, Math.max(1, count));
    for (let i = 0; i < n; i++) {
      const c = document.createElement("span");
      c.className = "fx-flying-coin";
      c.style.left = `${a.x}px`;
      c.style.top = `${a.y}px`;
      c.style.setProperty("--dx", `${(b.x - a.x).toFixed(0)}px`);
      c.style.setProperty("--dy", `${(b.y - a.y).toFixed(0)}px`);
      c.style.setProperty("--fx-accent", accent);
      c.style.animationDelay = `${i * 0.065}s`;
      this.layer.appendChild(c);
      setTimeout(() => c.remove(), 960 + i * 65);
    }
    this.flashSeat(b.el);
  }

  flyCards(fromId, toId, count = 2, accent = "#10b981") {
    if (!this.layer) return;
    const a = anchorForId(fromId);
    const b = anchorForId(toId);
    if (!a || !b) return;
    for (let i = 0; i < count; i++) {
      const card = document.createElement("span");
      card.className = "fx-flying-card";
      card.style.left = `${a.x}px`;
      card.style.top = `${a.y}px`;
      card.style.setProperty("--dx", `${(b.x - a.x).toFixed(0)}px`);
      card.style.setProperty("--dy", `${(b.y - a.y).toFixed(0)}px`);
      card.style.setProperty("--fx-accent", accent);
      card.style.animationDelay = `${i * 0.11}s`;
      this.layer.appendChild(card);
      setTimeout(() => card.remove(), 1050 + i * 110);
    }
  }

  floatDelta(targetId, text, accent = "#fde047") {
    if (!this.layer) return;
    const pos = anchorForId(targetId);
    if (!pos) return;
    const el = document.createElement("div");
    el.className = "fx-delta";
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y - 26}px`;
    el.style.setProperty("--fx-accent", accent);
    el.textContent = text;
    this.layer.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  slashAt(targetId, accent = "#f43f5e") {
    if (!this.layer) return;
    const pos = anchorForId(targetId);
    if (!pos) return;
    const s = document.createElement("div");
    s.className = "fx-slash";
    s.style.left = `${pos.x}px`;
    s.style.top = `${pos.y}px`;
    s.style.setProperty("--fx-accent", accent);
    this.layer.appendChild(s);
    setTimeout(() => s.remove(), 620);
    this.ringAt(pos, accent);
    this.flashSeat(pos.el);
  }

  shieldAt(playerId, accent = "#38bdf8", double = false) {
    if (!this.layer) return;
    const pos = anchorForId(playerId);
    if (!pos) return;
    for (let i = 0; i < (double ? 2 : 1); i++) {
      const sh = document.createElement("div");
      sh.className = "fx-shield";
      sh.style.left = `${pos.x}px`;
      sh.style.top = `${pos.y}px`;
      sh.style.setProperty("--fx-accent", accent);
      sh.style.animationDelay = `${i * 0.14}s`;
      this.layer.appendChild(sh);
      setTimeout(() => sh.remove(), 950 + i * 140);
    }
  }

  vetalVeil() {
    if (!this.layer) return;
    const v = document.createElement("div");
    v.className = "fx-vetal-veil";
    this.layer.appendChild(v);
    setTimeout(() => v.remove(), 1300);
  }

  flashSeat(el) {
    if (!el) return;
    el.classList.remove("seat-flash");
    void el.offsetWidth;
    el.classList.add("seat-flash");
  }

  shakeTable() {
    const app = document.getElementById("app-root");
    if (!app) return;
    app.classList.remove("shake-once");
    void app.offsetWidth;
    app.classList.add("shake-once");
  }

  /** Renders a live curved glowing SVG arrow tether across the oval during targeted/challenged windows */
  drawTether(state) {
    document.getElementById("darbar-tether-svg")?.remove();
    if (!state || !state.pendingAction) return;
    const pa = state.pendingAction;
    let fromId = null;
    let toId = null;

    if (state.phase === "AWAITING_ACTION_RESPONSE" || state.phase === "AWAITING_BLOCK") {
      fromId = pa.actorId;
      toId = pa.targetId;
    } else if (state.phase === "AWAITING_BLOCK_CHALLENGE") {
      fromId = pa.blockerId;
      toId = pa.actorId;
    } else if (state.phase === "MAARKAAT_CHALLENGE_DECISION") {
      fromId = pa.actorId;
      toId = pa.maarkaatDefenderId;
    } else if (state.phase === "LOOT_TABLE_RESPONSE" || state.phase === "MAARKAAT_RESPONSE" || state.phase === "BALIDHAAN_ESCAPE") {
      fromId = pa.actorId;
      toId = pa.queuePlayerIds?.[pa.queueIndex] || null;
    }
    if (!fromId || !toId || fromId === toId) return;

    const a = anchorForId(fromId);
    const b = anchorForId(toId);
    if (!a || !b) return;

    const accent = colorForPlayer(state, fromId, "#f5b942");
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2 - 44;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = "darbar-tether-svg";
    svg.setAttribute("class", "fx-tether-svg");
    svg.style.setProperty("--fx-accent", accent);
    svg.innerHTML = `
      <defs>
        <marker id="darbarArrow" markerWidth="10" markerHeight="10" refX="7" refY="3.5" orient="auto">
          <polygon points="0 0, 8 3.5, 0 7" fill="${accent}" />
        </marker>
      </defs>
      <path class="fx-tether-path" d="M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}" marker-end="url(#darbarArrow)" />
    `;
    document.body.appendChild(svg);
  }

  reactToEvents(events, state) {
    if (!Array.isArray(events) || !state) return;

    for (const ev of events) {
      const actorColor = colorForPlayer(state, ev.actorId, "#f5b942");

      if (ev.type === "coins_transferred") {
        const amt = ev.amount || 1;
        this.flyCoins(ev.fromId || "treasury", ev.toId || "treasury", Math.min(5, amt), actorColor);
        if (ev.toId && ev.toId !== "treasury") {
          this.floatDelta(ev.toId, `+${amt}`, "#fde047");
        }
        if (ev.fromId && ev.fromId !== "treasury") {
          this.floatDelta(ev.fromId, `−${amt}`, "#fb7185");
        }
      } else if (ev.type === "action_declared") {
        if (ev.action === "kamaai") {
          this.callout("KAMAAI", "+1 from Rajkosh", actorColor);
        } else if (ev.action === "qarz") {
          this.callout("QARZ", "+2 · Tahsildar blocks", actorColor);
        } else if (ev.action === "tax") {
          this.callout("TAX", "Claiming Tahsildar (+3)", actorColor);
        } else if (ev.action === "chori") {
          this.callout("CHORI", "Claiming Mantri (2⇄)", actorColor);
          if (ev.targetId) this.ringAt(anchorForId(ev.targetId), actorColor);
        } else if (ev.action === "loot_single" || ev.action === "loot_table") {
          this.callout(ev.action === "loot_table" ? "TABLE LOOT" : "LOOT", "Claiming 2 Mantris", actorColor);
          this.ringAt(anchorForId(ev.actorId), actorColor);
        } else if (ev.action === "adal_badal") {
          this.callout("ADAL-BADAL", "Swapping with Darbar Deck", actorColor);
          this.flyCards("deck", ev.actorId, 2, actorColor);
        } else if (ev.action === "vadh") {
          this.callout("VADH", "Claiming Senapati (−3c)", actorColor);
          if (ev.targetId) this.slashAt(ev.targetId, actorColor);
          this.shakeTable();
        } else if (ev.action === "hathya") {
          this.callout("HATHYA", "Unblockable Strike (−8c)", actorColor);
          if (ev.targetId) this.slashAt(ev.targetId, "#f43f5e");
          this.shakeTable();
        } else if (ev.action === "maarkaat") {
          const role = ev.message.match(/purging\s+([A-Za-z]+)/i)?.[1] || "Role";
          this.callout("MAARKAAT", `Purging ${role}`, "#cbd5e1");
          this.vetalVeil();
          this.shakeTable();
        } else if (ev.action === "balidhaan") {
          this.callout("BALIDHAAN", "10-Coin Sacrifice", "#e2e8f0");
          this.vetalVeil();
          this.shakeTable();
        }
      } else if (ev.type === "block_declared") {
        this.shieldAt(ev.actorId, actorColor, ev.roleCount === 2);
        this.callout(ev.roleCount === 2 ? `2× ${ev.role}` : `${ev.role} BLOCK`, "Counteraction", actorColor);
      } else if (ev.type === "action_challenged" || ev.type === "block_challenged") {
        this.callout("CHUNAUTI!", "Challenge Issued", actorColor);
        this.slashAt(ev.targetId, actorColor);
        this.shakeTable();
      } else if (ev.type === "challenge_succeeded_bluff_caught") {
        this.callout("BLUFF CAUGHT", "", "#f43f5e");
        this.ringAt(anchorForId(ev.targetId), "#f43f5e");
      } else if (ev.type === "challenge_failed_proof_revealed") {
        this.callout("PROVEN!", "", "#34d399");
        this.shieldAt(ev.actorId, "#34d399", ev.roleCount === 2);
      } else if (ev.type === "card_swapped" || ev.type === "exchange_completed") {
        this.flyCards(ev.actorId, "deck", ev.roleCount || 2, actorColor);
      } else if (ev.type === "exchange_started") {
        this.flyCards("deck", ev.actorId, 2, actorColor);
      } else if (ev.type === "balidhaan_escape") {
        this.shieldAt(ev.actorId, actorColor, false);
        this.floatDelta(ev.actorId, "ESCAPED", actorColor);
      } else if (ev.type === "player_eliminated") {
        this.slashAt(ev.actorId, "#f43f5e");
        this.callout("ELIMINATED", "", "#f43f5e");
        this.shakeTable();
      } else if (ev.type === "anti_draw_win" || ev.type === "game_over") {
        this.callout("HOON MAIN SAMRAT", "", actorColor);
        this.ringAt({ x: window.innerWidth / 2, y: window.innerHeight * 0.45 }, actorColor);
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
