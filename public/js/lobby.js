/**
 * DARBAR (दरबार) — Royal Court Lobby & Room Configurator
 */

import { ALL_ROLES, getPlayerColor, createCardElement } from "./cardRenderer.js";
import { escapeHtml } from "./animations.js";
import { openRulesModal } from "./rulesGuide.js";

const DEFAULT_BOT_NAMES = [
  "Raja Vikram",
  "Rani Meera",
  "Diwan Kabir",
  "Begum Ananya",
  "Nawab Siddharth",
  "Rajkumari Tara",
];

function buildSeats(humanCount, botCount, diff, hostName) {
  const seats = [];
  for (let i = 0; i < humanCount; i++) {
    seats.push({
      seatIndex: i,
      kind: "human",
      name: i === 0 ? hostName : `Player ${i + 1}`,
      botDifficulty: diff,
      avatarId: i % 6,
      occupiedByClientId: null,
      connected: false,
      isHost: i === 0,
    });
  }
  for (let b = 0; b < botCount; b++) {
    const idx = humanCount + b;
    seats.push({
      seatIndex: idx,
      kind: "bot",
      name: DEFAULT_BOT_NAMES[b % DEFAULT_BOT_NAMES.length],
      botDifficulty: diff,
      avatarId: idx % 6,
      occupiedByClientId: null,
      connected: true,
    });
  }
  return seats;
}

export class LobbyView {
  constructor(callbacks) {
    this.cb = callbacks;
    this.mode = "solo";
    this.humans = 1;
    this.bots = 3;
    this.diff = "intermediate";
    this.timerSec = 15;
    this.playerName = callbacks.initialName || "Samrat";
  }

  render(container, { room, status }) {
    container.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "lobby";

    const connectedBadge =
      status === "connected"
        ? `<span class="badge badge--ok">● Live</span>`
        : `<span class="badge badge--danger">○ ${escapeHtml(status)}</span>`;

    wrap.innerHTML = `
      <div class="lobby__topbar">
        <div class="brand-mark">
          <span class="brand-mark__title">DARBAR</span>
          <span class="brand-mark__deva">दरबार</span>
          ${connectedBadge}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn--sm" id="btn-open-rules">Rulebook &amp; Cards</button>
          <button class="btn btn--sm btn--ghost" id="btn-open-join">Join Room</button>
        </div>
      </div>

      <section class="lobby__hero">
        <span class="lobby__eyebrow">2–6 Players · 20/21-Card Court Deck · Vetal Enabled at 4+</span>
        <h1 class="lobby__headline">Claim the Darbar</h1>
        <p class="lobby__sub">
          Outbluff rivals with <strong>Loot</strong> pairs, command the <strong>Vetal's</strong> dreaded <strong>MaarKaat</strong> purge,
          or risk everything on a <strong>Balidhaan</strong>. Only one monarch declares <em>"Hoon main Samrat."</em>
        </p>
        <div class="hero-fan" id="hero-fan"></div>
      </section>

      <div class="lobby__grid" id="lobby-grid"></div>
    `;

    const fan = wrap.querySelector("#hero-fan");
    const angles = [-18, -11, -4, 4, 11, 18];
    const lifts = [22, 10, 0, 0, 10, 22];
    ALL_ROLES.forEach((role, i) => {
      const c = createCardElement({ role, size: "md" });
      c.style.transform = `rotate(${angles[i]}deg) translateY(${lifts[i]}px)`;
      c.style.zIndex = String(i + 1);
      fan.appendChild(c);
    });

    wrap.querySelector("#btn-open-rules").addEventListener("click", openRulesModal);
    wrap.querySelector("#btn-open-join").addEventListener("click", this.cb.onOpenJoin);

    const grid = wrap.querySelector("#lobby-grid");
    if (room) {
      this._renderRoomLobby(grid, room);
    } else {
      this._renderConfigurator(grid);
    }

    container.appendChild(wrap);
  }

  _renderConfigurator(grid) {
    const left = document.createElement("div");
    left.className = "glass-panel panel-card";
    const total = this.humans + this.bots;
    const hasVetal = total >= 4;

    left.innerHTML = `
      <h2 class="panel-title">Summon a New Court</h2>
      <div class="mode-tabs">
        ${[
          ["solo", "Solo vs Bots"],
          ["online", "Online Room"],
          ["pass_and_play", "Pass & Play"],
          ["spectator", "AI Arena"],
        ]
          .map(
            ([k, lbl]) =>
              `<button class="mode-tab${this.mode === k ? " is-active" : ""}" data-mode="${k}">${lbl}</button>`,
          )
          .join("")}
      </div>

      <div class="field-row">
        <div class="field">
          <label>Your Name</label>
          <input id="cfg-name" value="${escapeHtml(this.playerName)}" maxlength="24" placeholder="Samrat" />
        </div>
        <div class="field">
          <label>Bot Skill Tier</label>
          <select id="cfg-diff">
            <option value="easy"${this.diff === "easy" ? " selected" : ""}>Easy (Courtier)</option>
            <option value="intermediate"${this.diff === "intermediate" ? " selected" : ""}>Intermediate (Diwan)</option>
            <option value="expert"${this.diff === "expert" ? " selected" : ""}>Expert (Chanakya)</option>
          </select>
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label>Human Seats (${this.humans})</label>
          <select id="cfg-humans">
            ${[0, 1, 2, 3, 4, 5, 6]
              .map((n) => `<option value="${n}"${n === this.humans ? " selected" : ""}>${n}</option>`)
              .join("")}
          </select>
        </div>
        <div class="field">
          <label>Bot Seats (${this.bots})</label>
          <select id="cfg-bots">
            ${[0, 1, 2, 3, 4, 5, 6]
              .map((n) => `<option value="${n}"${n === this.bots ? " selected" : ""}>${n}</option>`)
              .join("")}
          </select>
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label>Challenge / Block Timer</label>
          <select id="cfg-timer">
            <option value="10"${this.timerSec === 10 ? " selected" : ""}>10s (Blitz)</option>
            <option value="15"${this.timerSec === 15 ? " selected" : ""}>15s (Standard)</option>
            <option value="25"${this.timerSec === 25 ? " selected" : ""}>25s (Relaxed)</option>
            <option value="0"${this.timerSec === 0 ? " selected" : ""}>Off</option>
          </select>
        </div>
        <div class="field">
          <label>Court Deck</label>
          <div style="padding:10px 12px;border-radius:10px;border:1px solid var(--gold-line);background:rgba(10,7,16,0.55);font-size:13px;color:var(--gold-pale);">
            ${hasVetal ? "21 Cards (Vetal Active)" : "20 Cards (No Vetal)"}
          </div>
        </div>
      </div>

      <div class="preset-strip">
        <button class="btn btn--sm btn--ghost" data-preset="duel">1v1 Duel</button>
        <button class="btn btn--sm btn--ghost" data-preset="court4">4P Court (Vetal)</button>
        <button class="btn btn--sm btn--ghost" data-preset="full6">6P Grand Darbar</button>
        <button class="btn btn--sm btn--ghost" data-preset="arena">AI Spectator (4)</button>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:8px;">
        <span class="badge ${hasVetal ? "badge--vetal" : ""}">
          ${total} Total Seats · ${hasVetal ? "21-Card Deck (Vetal Active)" : "20-Card Deck (No Vetal)"}
        </span>
        <span class="muted" style="font-size:12px;">Hathya: 8c · Mandatory: 10+c</span>
      </div>

      <button class="btn btn--gold btn--block" id="btn-create-room" ${total < 2 || total > 6 ? "disabled" : ""}>
        ${this.mode === "online" ? "Create Online Room" : "Enter the Darbar"}
      </button>
    `;

    left.querySelectorAll("[data-mode]").forEach((btn) =>
      btn.addEventListener("click", () => {
        this.mode = btn.dataset.mode;
        if (this.mode === "solo") { this.humans = 1; this.bots = 3; }
        else if (this.mode === "spectator") { this.humans = 0; this.bots = 4; }
        else if (this.mode === "pass_and_play") { this.humans = 2; this.bots = 2; }
        else { this.humans = 2; this.bots = 2; }
        this.cb.onRerender();
      }),
    );

    left.querySelector("#cfg-name").addEventListener("input", (e) => {
      this.playerName = e.target.value;
    });
    left.querySelector("#cfg-diff").addEventListener("change", (e) => {
      this.diff = e.target.value;
    });
    left.querySelector("#cfg-humans").addEventListener("change", (e) => {
      this.humans = Number(e.target.value);
      this.bots = Math.max(0, Math.min(6 - this.humans, this.bots));
      if (this.humans + this.bots < 2) this.bots = 2 - this.humans;
      this.cb.onRerender();
    });
    left.querySelector("#cfg-bots").addEventListener("change", (e) => {
      this.bots = Number(e.target.value);
      this.humans = Math.max(0, Math.min(6 - this.bots, this.humans));
      if (this.humans + this.bots < 2) this.humans = 2 - this.bots;
      this.cb.onRerender();
    });
    left.querySelector("#cfg-timer").addEventListener("change", (e) => {
      this.timerSec = Number(e.target.value);
    });

    left.querySelectorAll("[data-preset]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const p = btn.dataset.preset;
        if (p === "duel") { this.mode = "solo"; this.humans = 1; this.bots = 1; }
        if (p === "court4") { this.mode = "solo"; this.humans = 1; this.bots = 3; }
        if (p === "full6") { this.mode = "solo"; this.humans = 1; this.bots = 5; }
        if (p === "arena") { this.mode = "spectator"; this.humans = 0; this.bots = 4; }
        this.cb.onRerender();
      }),
    );

    left.querySelector("#btn-create-room").addEventListener("click", () => {
      const name = this.playerName.trim() || "Samrat";
      const seats = buildSeats(this.humans, this.bots, this.diff, name);
      this.cb.onCreateRoom(name, {
        playMode: this.mode,
        seats,
        twoPlayerVariant: "standard",
        responseTimerSec: this.timerSec,
        showCardTracker: true,
        botSpeedMs: this.mode === "spectator" ? 900 : 1200,
      });
    });

    const right = document.createElement("div");
    right.className = "glass-panel panel-card";
    right.innerHTML = `
      <h2 class="panel-title">What Makes Darbar Unique</h2>
      <div style="display:flex;flex-direction:column;gap:12px;font-size:13.5px;line-height:1.5;color:var(--sand-muted);">
        <div class="seat-row"><div><strong style="color:var(--gold-bright);">4× Core Deck (20 / 21 Cards)</strong><div>Deeper bluff room than 15-card games, with <strong>Hathya</strong> raised to <strong>8 coins</strong>.</div></div></div>
        <div class="seat-row"><div><strong style="color:#60a5fa;">Loot — 2 Mantris</strong><div>Raid <strong>3 coins</strong> from 1 rival or <strong>1 coin</strong> from every player clockwise. Blockable only with a <strong>named pair</strong>.</div></div></div>
        <div class="seat-row"><div><strong style="color:#cbd5e1;">Vetal — Lone Phantom (4+P)</strong><div><strong>MaarKaat (5c)</strong> purges a role clockwise; <strong>Balidhaan (10c)</strong> forces table sacrifice with <strong>anti-draw</strong> victory.</div></div></div>
        <div class="seat-row"><div><strong style="color:#f43f5e;">Mandatory 10+ Coins</strong><div>Start with 10+ coins? You must unleash <strong>Hathya (8c)</strong> or <strong>Balidhaan (10c)</strong>.</div></div></div>
      </div>
    `;

    grid.appendChild(left);
    grid.appendChild(right);
  }

  _renderRoomLobby(grid, room) {
    const isHost = room.hostClientId === room.yourClientId;
    const left = document.createElement("div");
    left.className = "glass-panel panel-card";
    left.innerHTML = `
      <div class="room-code-box">
        <div>
          <div class="court-center__label">Room Code</div>
          <div class="room-code-box__code">${escapeHtml(room.roomCode)}</div>
        </div>
        <button class="btn btn--sm" id="btn-copy-invite">Copy Invite Link</button>
      </div>

      <div class="seat-list" id="room-seats"></div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">
        ${isHost ? `<button class="btn btn--gold" id="btn-start-match" style="flex:1;">Begin Darbar</button>` : `<span class="badge">Waiting for Host</span>`}
        <button class="btn btn--ghost" id="btn-leave-room">Leave</button>
      </div>
    `;

    const seatsEl = left.querySelector("#room-seats");
    for (const s of room.config.seats) {
      const pColor = getPlayerColor(s.seatIndex);
      const row = document.createElement("div");
      row.className = "seat-row";
      row.style.borderColor = `color-mix(in srgb, ${pColor.hex} 48%, transparent)`;
      const open = s.kind === "human" && !s.occupiedByClientId && room.config.playMode === "online";
      row.innerHTML = `
        <div class="seat-row__left">
          <span class="seat-pod__crest-dot" style="--p-color:${pColor.hex};">${pColor.crest}</span>
          <div>
            <div style="font-weight:700;font-size:13.5px;color:${pColor.hex};">${escapeHtml(s.name)}</div>
            <div class="muted" style="font-size:11px;">
              ${escapeHtml(pColor.name)} · ${s.kind === "bot" ? `Bot · ${escapeHtml(s.botDifficulty)}` : s.occupiedByClientId ? (s.connected ? "Connected" : "Reconnecting…") : "Open Seat"}
            </div>
          </div>
        </div>
        ${open ? `<button class="btn btn--sm" data-claim="${s.seatIndex}">Take Seat</button>` : `<span class="badge" style="border-color:${pColor.hex};color:${pColor.hex};">${s.kind === "bot" ? "AI" : s.isHost ? "Host" : "Human"}</span>`}
      `;
      const claimBtn = row.querySelector("[data-claim]");
      if (claimBtn) {
        claimBtn.addEventListener("click", () => this.cb.onClaimSeat(s.seatIndex));
      }
      seatsEl.appendChild(row);
    }

    left.querySelector("#btn-copy-invite").addEventListener("click", () => {
      const url = `${window.location.origin}/?room=${encodeURIComponent(room.roomCode)}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      this.cb.onToast(`Invite copied: ${room.roomCode}`);
    });
    const startBtn = left.querySelector("#btn-start-match");
    if (startBtn) startBtn.addEventListener("click", this.cb.onStartGame);
    left.querySelector("#btn-leave-room").addEventListener("click", this.cb.onLeaveRoom);

    const right = document.createElement("div");
    right.className = "glass-panel panel-card";
    right.innerHTML = `
      <h2 class="panel-title">Court Readiness</h2>
      <p class="muted" style="font-size:13.5px;">
        Mode: <strong>${escapeHtml(room.config.playMode)}</strong> ·
        Deck: <strong>${room.config.seats.length >= 4 ? "21 cards (Vetal included)" : "20 cards (No Vetal)"}</strong>
      </p>
      <p class="muted" style="font-size:13px;">Share the room code above so friends can claim open seats in real time.</p>
    `;
    grid.appendChild(left);
    grid.appendChild(right);
  }
}
