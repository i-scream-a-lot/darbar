/**
 * DARBAR (दरबार) — Royal Court Lobby, 4 Bot Calibers, Ranked Matchmaking,
 * Scheduled Game Rooms with Live Countdown & IG/FB Social Invites
 */

import { ALL_ROLES, getPlayerColor, createCardElement } from "./cardRenderer.js";
import { escapeHtml } from "./animations.js";
import { openRulesModal } from "./rulesGuide.js";
import { openSocialInviteModal } from "./social.js";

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

export function formatCountdown(remainingMs) {
  if (remainingMs <= 0) return "LIVE NOW";
  const totalSec = Math.floor(remainingMs / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  if (d > 0) return `${d}d ${pad(h)}h ${pad(m)}m ${pad(s)}s`;
  return `${pad(h)}h ${pad(m)}m ${pad(s)}s`;
}

function defaultScheduleDateInput() {
  const d = new Date(Date.now() + 30 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export class LobbyView {
  constructor(callbacks) {
    this.cb = callbacks;
    this.mode = "solo";
    this.rightTab = "ranked"; // "ranked" | "schedule"
    this.humans = 1;
    this.bots = 3;
    this.diff = "intermediate";
    this.timerSec = 15;
    this.queueSize = 4;
    this.allowBotFill = true;
    this.playerName = callbacks.initialName || "Samrat";
    this.schedTitle = "Royal Night Darbar";
    this.schedWhen = defaultScheduleDateInput();
    this.schedMax = 4;
    this.schedFillBots = true;
    this.schedRanked = false;
  }

  render(container, { room, status, account, queueStatus, schedules, clientKey }) {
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
          <img class="brand-logo-img" src="/assets/logo/darbar-wordmark-mirudhula.svg?v=1" alt="DARBAR" />
          <span class="brand-mark__deva">दरबार</span>
          ${connectedBadge}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button class="btn btn--sm btn--ghost" id="btn-open-lb">Leaderboard</button>
          <button class="btn btn--sm btn--ghost" id="btn-open-rules">Rulebook</button>
          <button class="btn btn--sm btn--ghost" id="btn-open-join">Join Code</button>
          ${account
            ? `<button class="btn btn--sm" id="btn-open-prof" style="border-color:var(--gold-bright);">
                 ${escapeHtml(account.displayName)} · <span class="mono" style="color:var(--gold-bright);">${account.rating ?? 1200}</span>
               </button>`
            : `<button class="btn btn--sm btn--gold" id="btn-open-auth">Sign In</button>`}
        </div>
      </div>

      <section class="lobby__hero">
        <span class="lobby__eyebrow">2–6 Players · SQLite Multiplayer · ELO Ranked · Scheduled Rooms · IG / FB Invites</span>
        <h1 class="lobby__headline lobby__headline--logo">
          <img class="hero-wordmark" src="/assets/logo/darbar-wordmark-mirudhula.svg?v=1" alt="DARBAR" />
        </h1>
        <p class="lobby__sub">
          Outbluff rivals with <strong>Loot</strong> pairs, command <strong>Vetal's MaarKaat</strong> purge,
          climb the <strong>ELO Leaderboard</strong>, or schedule a game night and invite friends on <strong>Instagram &amp; Facebook</strong>.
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
    wrap.querySelector("#btn-open-lb").addEventListener("click", this.cb.onOpenLeaderboard);
    wrap.querySelector("#btn-open-auth")?.addEventListener("click", this.cb.onOpenAuth);
    wrap.querySelector("#btn-open-prof")?.addEventListener("click", this.cb.onOpenProfile);

    const grid = wrap.querySelector("#lobby-grid");
    if (room) {
      this._renderRoomLobby(grid, room);
    } else {
      this._renderConfigurator(grid, account);
      this._renderOnlineHub(grid, { account, queueStatus, schedules, clientKey });
    }

    container.appendChild(wrap);
  }

  _renderConfigurator(grid, account) {
    const left = document.createElement("div");
    left.className = "glass-panel panel-card";
    const total = this.humans + this.bots;
    const hasVetal = total >= 4;
    const displayName = account ? account.displayName : this.playerName;

    left.innerHTML = `
      <h2 class="panel-title">Summon a New Court</h2>
      <div class="mode-tabs">
        ${[
          ["solo", "Solo vs Bots"],
          ["online", "Online Room"],
          ["pass_and_play", "Pass & Play"],
          ["spectator", "AI Arena"],
        ]
          .map(([k, lbl]) => `<button class="mode-tab${this.mode === k ? " is-active" : ""}" data-mode="${k}">${lbl}</button>`)
          .join("")}
      </div>

      <div class="field-row">
        <div class="field">
          <label>Your Name</label>
          <input id="cfg-name" value="${escapeHtml(displayName)}" maxlength="24" ${account ? "readonly title='Edit name in Profile'" : ""} placeholder="Samrat" />
        </div>
        <div class="field">
          <label>Bot Caliber</label>
          <select id="cfg-diff">
            <option value="easy"${this.diff === "easy" ? " selected" : ""}>Easy (Courtier · 900)</option>
            <option value="intermediate"${this.diff === "intermediate" ? " selected" : ""}>Intermediate (Diwan · 1200)</option>
            <option value="expert"${this.diff === "expert" ? " selected" : ""}>Expert (Vizier · 1500)</option>
            <option value="grandmaster"${this.diff === "grandmaster" ? " selected" : ""}>Grandmaster (Chanakya · 1800)</option>
          </select>
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label>Human Seats (${this.humans})</label>
          <select id="cfg-humans">
            ${[0, 1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}"${n === this.humans ? " selected" : ""}>${n}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Bot Seats (${this.bots})</label>
          <select id="cfg-bots">
            ${[0, 1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}"${n === this.bots ? " selected" : ""}>${n}</option>`).join("")}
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
        <button class="btn btn--sm btn--ghost" data-preset="court4">4P Court</button>
        <button class="btn btn--sm btn--ghost" data-preset="full6">6P Grand</button>
        <button class="btn btn--sm btn--ghost" data-preset="gm">vs Chanakya</button>
        <button class="btn btn--sm btn--ghost" data-preset="arena">AI Arena</button>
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
    left.querySelector("#cfg-name").addEventListener("input", (e) => { this.playerName = e.target.value; });
    left.querySelector("#cfg-diff").addEventListener("change", (e) => { this.diff = e.target.value; });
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
    left.querySelector("#cfg-timer").addEventListener("change", (e) => { this.timerSec = Number(e.target.value); });
    left.querySelectorAll("[data-preset]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const p = btn.dataset.preset;
        if (p === "duel") { this.mode = "solo"; this.humans = 1; this.bots = 1; }
        if (p === "court4") { this.mode = "solo"; this.humans = 1; this.bots = 3; }
        if (p === "full6") { this.mode = "solo"; this.humans = 1; this.bots = 5; }
        if (p === "gm") { this.mode = "solo"; this.humans = 1; this.bots = 3; this.diff = "grandmaster"; }
        if (p === "arena") { this.mode = "spectator"; this.humans = 0; this.bots = 4; }
        this.cb.onRerender();
      }),
    );
    left.querySelector("#btn-create-room").addEventListener("click", () => {
      const name = (account ? account.displayName : this.playerName).trim() || "Samrat";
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

    grid.appendChild(left);
  }

  _renderOnlineHub(grid, { account, queueStatus, schedules, clientKey }) {
    const right = document.createElement("div");
    right.className = "glass-panel panel-card";
    right.innerHTML = `
      <div class="mode-tabs" style="grid-template-columns:1fr 1fr;margin-bottom:14px;">
        <button class="mode-tab${this.rightTab === "ranked" ? " is-active" : ""}" data-rtab="ranked">Ranked Queue</button>
        <button class="mode-tab${this.rightTab === "schedule" ? " is-active" : ""}" data-rtab="schedule">Scheduled (${(schedules || []).length})</button>
      </div>
      <div id="right-hub-body"></div>
    `;
    right.querySelectorAll("[data-rtab]").forEach((b) =>
      b.addEventListener("click", () => {
        this.rightTab = b.dataset.rtab;
        this.cb.onRerender();
        if (this.rightTab === "schedule") this.cb.onRefreshSchedules?.();
      }),
    );

    const body = right.querySelector("#right-hub-body");
    if (this.rightTab === "ranked") {
      this._renderRankedQueue(body, { account, queueStatus });
    } else {
      this._renderScheduledRooms(body, { account, schedules: schedules || [], clientKey });
    }
    grid.appendChild(right);
  }

  _renderRankedQueue(body, { account, queueStatus }) {
    const inQ = Boolean(queueStatus?.inQueue);
    const myElo = account?.rating ?? 1200;
    body.innerHTML = inQ
      ? `
        <div class="room-code-box" style="flex-direction:column;gap:8px;text-align:center;">
          <span class="badge badge--ok">Searching for Opponents…</span>
          <div class="mono" style="font-size:20px;color:var(--gold-pale);">
            ELO ${queueStatus.rating} ± ${queueStatus.windowRange}
          </div>
          <div class="muted" style="font-size:12.5px;">
            ${queueStatus.waitingCount} / ${queueStatus.desiredSize} in queue · Waited ${queueStatus.waitedSec}s
          </div>
        </div>
        <div style="display:grid;gap:8px;">
          <button class="btn btn--gold btn--block" id="btn-q-fill">Start Now with Matched-Caliber Bots</button>
          <button class="btn btn--ghost btn--block" id="btn-q-leave">Cancel Search</button>
        </div>
      `
      : `
        <p class="muted" style="font-size:13px;margin-top:0;line-height:1.5;">
          Skill-based random pairing matches you with players in an expanding <strong>ELO ±150</strong> window.
          ${account ? `Your current rating: <strong style="color:var(--gold-bright);">${myElo} (${escapeHtml(account.ratingTier || "Unranked")})</strong>.` : `<em>Sign in to record ELO on the Leaderboard!</em>`}
        </p>
        <div class="field-row">
          <div class="field">
            <label>Table Size</label>
            <select id="q-size">
              <option value="2"${this.queueSize === 2 ? " selected" : ""}>2P Ranked Duel</option>
              <option value="4"${this.queueSize === 4 ? " selected" : ""}>4P Ranked Darbar</option>
            </select>
          </div>
          <div class="field">
            <label>Bot Backfill (15s)</label>
            <select id="q-fill">
              <option value="1"${this.allowBotFill ? " selected" : ""}>Enabled (Skill-Matched)</option>
              <option value="0"${!this.allowBotFill ? " selected" : ""}>Humans Only</option>
            </select>
          </div>
        </div>
        <button class="btn btn--gold btn--block" id="btn-q-join">Find Ranked Match</button>
      `;

    body.querySelector("#q-size")?.addEventListener("change", (e) => { this.queueSize = Number(e.target.value); });
    body.querySelector("#q-fill")?.addEventListener("change", (e) => { this.allowBotFill = e.target.value === "1"; });
    body.querySelector("#btn-q-join")?.addEventListener("click", () => {
      this.cb.onJoinQueue({
        desiredSize: this.queueSize,
        playerName: account ? account.displayName : this.playerName,
        allowBotFill: this.allowBotFill,
      });
    });
    body.querySelector("#btn-q-leave")?.addEventListener("click", this.cb.onLeaveQueue);
    body.querySelector("#btn-q-fill")?.addEventListener("click", this.cb.onQueueFillBots);
  }

  _renderScheduledRooms(body, { account, schedules, clientKey }) {
    const formWrap = document.createElement("div");
    formWrap.style.cssText = "display:grid;gap:8px;margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid var(--gold-line);";
    formWrap.innerHTML = `
      <div class="field-row" style="margin-bottom:0;">
        <div class="field">
          <label>Game Title</label>
          <input id="sch-title" value="${escapeHtml(this.schedTitle)}" maxlength="48" />
        </div>
        <div class="field">
          <label>Start Time (Local)</label>
          <input id="sch-when" type="datetime-local" value="${escapeHtml(this.schedWhen)}" />
        </div>
      </div>
      <div class="field-row" style="margin-bottom:0;">
        <div class="field">
          <label>Max Players</label>
          <select id="sch-max">
            ${[2, 3, 4, 5, 6].map((n) => `<option value="${n}"${n === this.schedMax ? " selected" : ""}>${n} Players</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Fill Unclaimed Seats</label>
          <select id="sch-bots">
            <option value="1"${this.schedFillBots ? " selected" : ""}>Auto-fill Bots</option>
            <option value="0"${!this.schedFillBots ? " selected" : ""}>Wait for Humans</option>
          </select>
        </div>
      </div>
      <button class="btn btn--gold btn--sm btn--block" id="btn-sch-create">Schedule Game Room</button>
    `;
    formWrap.querySelector("#sch-title").addEventListener("input", (e) => { this.schedTitle = e.target.value; });
    formWrap.querySelector("#sch-when").addEventListener("change", (e) => { this.schedWhen = e.target.value; });
    formWrap.querySelector("#sch-max").addEventListener("change", (e) => { this.schedMax = Number(e.target.value); });
    formWrap.querySelector("#sch-bots").addEventListener("change", (e) => { this.schedFillBots = e.target.value === "1"; });
    formWrap.querySelector("#btn-sch-create").addEventListener("click", () => {
      const ms = new Date(this.schedWhen).getTime();
      if (!Number.isFinite(ms)) return this.cb.onToast("Pick a valid date/time.");
      this.cb.onCreateSchedule({
        title: this.schedTitle.trim() || "Royal Darbar",
        scheduledForMs: ms,
        maxPlayers: this.schedMax,
        fillWithBots: this.schedFillBots,
        botDifficulty: this.diff,
        responseTimerSec: this.timerSec,
        ranked: this.schedRanked,
      });
    });
    body.appendChild(formWrap);

    const listEl = document.createElement("div");
    listEl.style.cssText = "display:grid;gap:8px;max-height:240px;overflow-y:auto;";
    if (schedules.length === 0) {
      listEl.innerHTML = `<div class="muted" style="font-size:12.5px;text-align:center;padding:8px;">No upcoming scheduled games yet — create one and invite friends via IG/FB!</div>`;
    } else {
      const myKey = account ? `acct:${account.id}` : `guest:${clientKey}`;
      for (const s of schedules) {
        const joined = s.members.some((m) => m.memberKey === myKey);
        const isLive = s.status === "open" || Date.now() >= s.scheduledForMs;
        const row = document.createElement("div");
        row.className = "seat-row";
        row.style.cssText = "flex-direction:column;align-items:stretch;gap:6px;";
        row.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <strong style="font-size:13.5px;color:var(--gold-pale);">${escapeHtml(s.title)}</strong>
            <span class="badge mono sched-countdown ${isLive ? "badge--ok" : ""}" data-target-ms="${s.scheduledForMs}">
              ${isLive ? "LIVE NOW" : formatCountdown(s.scheduledForMs - Date.now())}
            </span>
          </div>
          <div class="muted" style="font-size:11px;">
            Host: ${escapeHtml(s.hostName)} · ${s.members.length}/${s.maxPlayers} RSVP · Code <span class="mono">${escapeHtml(s.code)}</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${isLive
              ? `<button class="btn btn--sm btn--gold" data-sch-enter="${escapeHtml(s.code)}">Enter Room</button>`
              : `<button class="btn btn--sm ${joined ? "btn--ghost" : "btn--gold"}" data-sch-rsvp="${escapeHtml(s.code)}" data-rsvp-act="${joined ? "leave" : "join"}">${joined ? "Leave RSVP" : "RSVP Seat"}</button>`}
            <button class="btn btn--sm" data-sch-share="${escapeHtml(s.code)}">Invite IG / FB</button>
          </div>
        `;
        row.querySelector("[data-sch-enter]")?.addEventListener("click", () => this.cb.onLaunchSchedule(s.code));
        row.querySelector("[data-sch-rsvp]")?.addEventListener("click", (e) => {
          this.cb.onRsvpSchedule(s.code, e.currentTarget.dataset.rsvpAct);
        });
        row.querySelector("[data-sch-share]")?.addEventListener("click", () => {
          openSocialInviteModal({
            title: s.title,
            scheduleCode: s.code,
            scheduledForMs: s.scheduledForMs,
            onToast: this.cb.onToast,
          });
        });
        listEl.appendChild(row);
      }
    }
    body.appendChild(listEl);
  }

  _renderRoomLobby(grid, room) {
    const isHost = room.hostClientId === room.yourClientId;
    const left = document.createElement("div");
    left.className = "glass-panel panel-card";
    left.innerHTML = `
      <div class="room-code-box">
        <div>
          <div class="court-center__label">${room.config.ranked ? "Ranked Room Code" : "Room Code"}</div>
          <div class="room-code-box__code">${escapeHtml(room.roomCode)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn--sm btn--gold" id="btn-invite-social">Invite IG / FB</button>
          <button class="btn btn--sm" id="btn-copy-invite">Copy Link</button>
        </div>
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
      row.querySelector("[data-claim]")?.addEventListener("click", () => this.cb.onClaimSeat(s.seatIndex));
      seatsEl.appendChild(row);
    }

    left.querySelector("#btn-invite-social").addEventListener("click", () =>
      openSocialInviteModal({
        title: `Room ${room.roomCode}`,
        roomCode: room.roomCode,
        onToast: this.cb.onToast,
      }),
    );
    left.querySelector("#btn-copy-invite").addEventListener("click", () => {
      const url = `${window.location.origin}/?room=${encodeURIComponent(room.roomCode)}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      this.cb.onToast(`Invite copied: ${room.roomCode}`);
    });
    left.querySelector("#btn-start-match")?.addEventListener("click", this.cb.onStartGame);
    left.querySelector("#btn-leave-room").addEventListener("click", this.cb.onLeaveRoom);

    const right = document.createElement("div");
    right.className = "glass-panel panel-card";
    right.innerHTML = `
      <h2 class="panel-title">Court Readiness</h2>
      <p class="muted" style="font-size:13.5px;">
        Mode: <strong>${escapeHtml(room.config.playMode)}</strong>${room.config.ranked ? ` · <strong style="color:var(--gold-bright);">Ranked</strong>` : ""} ·
        Deck: <strong>${room.config.seats.length >= 4 ? "21 cards (Vetal)" : "20 cards"}</strong>
      </p>
      <p class="muted" style="font-size:13px;">Tap <strong>Invite IG / FB</strong> to share on Facebook, send via Instagram DM, or download a vertical Story invite card PNG.</p>
    `;
    grid.appendChild(left);
    grid.appendChild(right);
  }
}
