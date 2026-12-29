/**
 * COUP: SOVEREIGN COURT — Luxury Court Lobby & Full (Humans × Bots) Configurator
 * Pure ES Module (zero external dependencies)
 */

import {
  ALL_ROLES,
  AVATAR_CRESTS,
  createCoupCardElement,
  getAvatarCrest,
} from "./cardRenderer.js";
import { createAccountPillElement } from "./accounts.js";
import { fxEngine } from "./animations.js";
import { openRulesModal } from "./rulesGuide.js";
import { soundFX } from "./sound.js";

const BOT_NAMES = [
  "Lord Valerio",
  "Lady Seraphina",
  "Signor Moretti",
  "Duchess Vittoria",
  "Consigliere Dante",
  "Baroness Lucia",
];

const DEFAULT_HUMAN_NAMES = [
  "Player 1",
  "Player 2",
  "Player 3",
  "Player 4",
  "Player 5",
  "Player 6",
];

const CROWN_SVG = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M3 17.5L4.8 8.5L9.2 12.2L12 6L14.8 12.2L19.2 8.5L21 17.5H3Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>
  <path d="M4.2 20H19.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <circle cx="12" cy="4.2" r="1.2" fill="currentColor"/>
</svg>`;

const SPEAKER_ON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const SPEAKER_OFF_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
const BOOK_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`;
const TROPHY_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4.5H16.5V9.5C16.5 12.3 14.5 14.5 12 14.5C9.5 14.5 7.5 12.3 7.5 9.5V4.5Z" fill="currentColor" fill-opacity="0.2"/><path d="M7.5 6.5H4.5V8.8C4.5 10.6 5.8 11.8 7.5 12"/><path d="M16.5 6.5H19.5V8.8C19.5 10.6 18.2 11.8 16.5 12"/><path d="M12 14.5V18.5M8.5 19.5H15.5"/></svg>`;
const COPY_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const TAB_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;

const QUICK_PRESETS = Object.freeze([
  { id: "duel", label: "1v1 Duel", tag: "1H + 1B", humans: 1, bots: 1, playMode: "solo" },
  { id: "classic", label: "Classic 4P", tag: "1H + 3B", humans: 1, bots: 3, playMode: "solo" },
  { id: "full", label: "Full Court", tag: "1H + 5B", humans: 1, bots: 5, playMode: "solo" },
  { id: "pnp", label: "2P + 2 Bots", tag: "Pass & Play", humans: 2, bots: 2, playMode: "pass_and_play" },
  { id: "online4", label: "4 Humans", tag: "Online", humans: 4, bots: 0, playMode: "online" },
  { id: "arena", label: "AI Arena", tag: "0H + 6B", humans: 0, bots: 6, playMode: "spectator" },
]);

const PLAY_MODE_CARDS = Object.freeze([
  {
    id: "solo",
    icon: "♛",
    title: "Solo vs Bots",
    desc: "1 human seat pitted against customizable AI courtiers.",
  },
  {
    id: "online",
    icon: "✦",
    title: "Online Room",
    desc: "Multi-device or multi-tab rivals joined by 4-char Room Code.",
  },
  {
    id: "pass_and_play",
    icon: "❖",
    title: "Pass & Play",
    desc: "Hotseat on one screen with automatic velvet privacy curtains.",
  },
  {
    id: "spectator",
    icon: "◈",
    title: "AI Arena",
    desc: "Watch 2–6 AI bots battle with live Bayesian mind telemetry.",
  },
]);

const TIMER_OPTIONS = Object.freeze([
  { value: 15, label: "15s" },
  { value: 30, label: "30s" },
  { value: 45, label: "45s" },
  { value: 0, label: "Off" },
]);

const DIFFICULTIES = Object.freeze([
  { id: "easy", label: "Easy" },
  { id: "intermediate", label: "Mid" },
  { id: "expert", label: "Expert" },
]);

function playModeLabel(playMode) {
  switch (playMode) {
    case "solo":
      return "Solo vs Bots";
    case "online":
      return "Online Room";
    case "pass_and_play":
      return "Pass & Play Hotseat";
    case "spectator":
      return "AI Spectator Arena";
    default:
      return playMode;
  }
}

function summarizeBots(seats) {
  const bots = seats.filter((s) => s.kind === "bot");
  if (bots.length === 0) return "None";
  const counts = { easy: 0, intermediate: 0, expert: 0 };
  for (const b of bots) {
    if (b.botDifficulty in counts) counts[b.botDifficulty] += 1;
    else counts.intermediate += 1;
  }
  const parts = [];
  if (counts.easy) parts.push(`${counts.easy} Easy`);
  if (counts.intermediate) parts.push(`${counts.intermediate} Mid`);
  if (counts.expert) parts.push(`${counts.expert} Expert`);
  return parts.join(" · ");
}

/**
 * Constructs a clean seat array of length `humans + bots` while preserving
 * existing seat names, crests, occupants, and bot difficulties wherever possible.
 */
function buildNextSeats(existingSeats, nextHumans, nextBots, defaultDifficulty = "intermediate", hostName = "Sovereign") {
  const oldHumans = existingSeats.filter((s) => s.kind === "human");
  const oldBots = existingSeats.filter((s) => s.kind === "bot");

  const usedBotNames = new Set(oldBots.slice(0, nextBots).map((b) => b.name));
  const pickBotName = (idx) => {
    for (const candidate of BOT_NAMES) {
      if (!usedBotNames.has(candidate)) {
        usedBotNames.add(candidate);
        return candidate;
      }
    }
    return BOT_NAMES[idx % BOT_NAMES.length];
  };

  const nextSeats = [];

  for (let i = 0; i < nextHumans; i++) {
    const prev = oldHumans[i];
    if (prev) {
      nextSeats.push({
        ...prev,
        seatIndex: nextSeats.length,
        kind: "human",
      });
    } else {
      const idx = nextSeats.length;
      nextSeats.push({
        seatIndex: idx,
        kind: "human",
        name: i === 0 ? hostName : DEFAULT_HUMAN_NAMES[idx] || `Player ${idx + 1}`,
        botDifficulty: defaultDifficulty,
        avatarId: idx % AVATAR_CRESTS.length,
        occupiedByClientId: null,
        connected: false,
        isHost: i === 0,
      });
    }
  }

  for (let b = 0; b < nextBots; b++) {
    const prev = oldBots[b];
    if (prev) {
      nextSeats.push({
        ...prev,
        seatIndex: nextSeats.length,
        kind: "bot",
      });
    } else {
      const idx = nextSeats.length;
      nextSeats.push({
        seatIndex: idx,
        kind: "bot",
        name: pickBotName(idx),
        botDifficulty: defaultDifficulty,
        avatarId: idx % AVATAR_CRESTS.length,
        occupiedByClientId: null,
        connected: true,
        isHost: false,
      });
    }
  }

  return nextSeats;
}

/**
 * Resolves the sensible default PlayMode when (humans, bots) changes.
 */
function resolveModeForCounts(nextHumans, currentMode) {
  if (nextHumans === 0) return "spectator";
  if (nextHumans === 1) {
    return currentMode === "online" ? "online" : "solo";
  }
  // 2+ humans: preserve pass_and_play if already chosen, otherwise online
  return currentMode === "pass_and_play" ? "pass_and_play" : "online";
}

export class LobbyView {
  /**
   * @param {object} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.rootEl = null;
    this.refs = {};
    this.lastRoom = null;
    this.lastStatus = "connecting";
    this.defaultBotDifficulty = "intermediate";
    this.lastAccountSignature = null;
    this.lastAccountCtx = { currentAccount: null, registeredAccounts: [] };
  }

  /**
   * Mounts the persistent Lobby shell inside `container`.
   * @param {HTMLElement} container
   */
  mount(container) {
    if (this.rootEl && this.rootEl.parentElement === container) {
      this.rootEl.classList.remove("is-hidden");
      return;
    }

    const screen = document.createElement("div");
    screen.className = "lobby-screen";

    const embers = document.createElement("div");
    embers.className = "lobby-embers";
    embers.setAttribute("aria-hidden", "true");
    screen.appendChild(embers);

    const shell = document.createElement("div");
    shell.className = "lobby-shell";

    /* --- Hero Header & Fanned 5-Card Showcase --- */
    const hero = document.createElement("header");
    hero.className = "lobby-hero";

    const topbar = document.createElement("div");
    topbar.className = "lobby-hero__topbar";

    const connPill = document.createElement("div");
    connPill.className = "conn-pill";
    const connDot = document.createElement("span");
    connDot.className = "conn-pill__dot";
    const connText = document.createElement("span");
    connText.textContent = "Connecting…";
    connPill.append(connDot, connText);

    const topActions = document.createElement("div");
    topActions.className = "lobby-hero__actions";

    const leaderboardBtn = document.createElement("button");
    leaderboardBtn.type = "button";
    leaderboardBtn.className = "btn btn-ghost btn-sm";
    leaderboardBtn.innerHTML = `${TROPHY_SVG}<span>Leaderboard</span>`;
    leaderboardBtn.title = "View High Court Leaderboard & Career Standings";
    leaderboardBtn.addEventListener("click", () => {
      soundFX.playClick();
      this.callbacks.onOpenLeaderboard?.();
    });

    const joinModalBtn = document.createElement("button");
    joinModalBtn.type = "button";
    joinModalBtn.className = "btn btn-ghost btn-sm";
    joinModalBtn.textContent = "Join Room Code";
    joinModalBtn.addEventListener("click", () => {
      soundFX.playClick();
      this.callbacks.onOpenJoinModal();
    });

    const rulesBtn = document.createElement("button");
    rulesBtn.type = "button";
    rulesBtn.className = "btn btn-ghost btn-sm";
    rulesBtn.innerHTML = `${BOOK_SVG}<span>Rules &amp; Cards</span>`;
    rulesBtn.addEventListener("click", () => {
      openRulesModal(null, "gallery");
    });

    const muteBtn = document.createElement("button");
    muteBtn.type = "button";
    muteBtn.className = "btn btn-ghost btn-sm";
    muteBtn.setAttribute("aria-label", "Toggle sound effects");
    muteBtn.addEventListener("click", () => {
      soundFX.toggleMute();
      this._syncMuteButton();
    });

    const accountSlot = document.createElement("div");
    accountSlot.className = "lobby-account-slot";
    accountSlot.style.display = "inline-flex";
    accountSlot.style.alignItems = "center";

    topActions.append(leaderboardBtn, joinModalBtn, rulesBtn, muteBtn, accountSlot);
    topbar.append(connPill, topActions);

    // Brand
    const brand = document.createElement("div");
    brand.className = "lobby-hero__brand";

    const crest = document.createElement("div");
    crest.className = "lobby-hero__crest";
    crest.innerHTML = CROWN_SVG;

    const title = document.createElement("h1");
    title.className = "lobby-hero__title";
    title.textContent = "COUP";

    const subtitle = document.createElement("div");
    subtitle.className = "lobby-hero__subtitle";
    subtitle.textContent = "Sovereign Court";

    brand.append(crest, title, subtitle);

    // Interactive Fanned 5-Card Showcase
    const fan = document.createElement("div");
    fan.className = "lobby-fan";
    fan.setAttribute("aria-label", "The Five Roles of the Sovereign Court — click any card to inspect");

    for (const role of ALL_ROLES) {
      const slot = document.createElement("div");
      slot.className = "lobby-fan__slot";
      slot.title = `Inspect ${role} in the Collector's Codex`;

      const cardEl = createCoupCardElement({
        role,
        size: "sm",
        interactiveTilt: false,
        onClick: () => {
          openRulesModal(null, "gallery", role);
        },
      });
      slot.appendChild(cardEl);
      fan.appendChild(slot);
    }

    hero.append(topbar, brand, fan);

    /* --- Main Two-Column Grid --- */
    const grid = document.createElement("main");
    grid.className = "lobby-grid";

    const mainCol = document.createElement("div");
    mainCol.className = "lobby-main";

    // Panel 1: Court Composition & Play Mode
    const compPanel = document.createElement("section");
    compPanel.className = "lobby-panel";
    compPanel.innerHTML = `
      <div class="panel-header">
        <div class="panel-title-group">
          <span class="panel-eyebrow">Council Assembly</span>
          <h2 class="panel-title">Players, Bots &amp; Play Mode</h2>
          <p class="panel-subtitle">Mix any 2 to 6 seats — solo skirmish, online friends, hotseat Pass &amp; Play, or an all-AI Arena.</p>
        </div>
      </div>
    `;
    const compBody = document.createElement("div");
    compPanel.appendChild(compBody);

    // Panel 2: Seat Roster
    const rosterPanel = document.createElement("section");
    rosterPanel.className = "lobby-panel";
    const rosterHeader = document.createElement("div");
    rosterHeader.className = "roster-header panel-header";
    const rosterTitleGroup = document.createElement("div");
    rosterTitleGroup.className = "panel-title-group";
    const rosterEyebrow = document.createElement("span");
    rosterEyebrow.className = "panel-eyebrow";
    rosterEyebrow.textContent = "Seated Houses";
    const rosterTitle = document.createElement("h2");
    rosterTitle.className = "panel-title";
    rosterTitle.textContent = "Seat Roster";
    rosterTitleGroup.append(rosterEyebrow, rosterTitle);

    const botGlobalHost = document.createElement("div");
    rosterHeader.append(rosterTitleGroup, botGlobalHost);

    const rosterGrid = document.createElement("div");
    rosterGrid.className = "seat-roster";

    rosterPanel.append(rosterHeader, rosterGrid);

    // Panel 3: Match Rules
    const rulesPanel = document.createElement("section");
    rulesPanel.className = "lobby-panel";
    rulesPanel.innerHTML = `
      <div class="panel-header">
        <div class="panel-title-group">
          <span class="panel-eyebrow">Sovereign Decrees</span>
          <h2 class="panel-title">Match Rules &amp; Pacing</h2>
        </div>
      </div>
    `;
    const rulesBody = document.createElement("div");
    rulesBody.className = "rules-config";
    rulesPanel.appendChild(rulesBody);

    mainCol.append(compPanel, rosterPanel, rulesPanel);

    /* --- Right Sidebar --- */
    const sidebar = document.createElement("aside");
    sidebar.className = "lobby-sidebar";

    // Sidebar Panel 1: Room Code, Summary & Start CTA
    const startPanel = document.createElement("section");
    startPanel.className = "lobby-panel";
    const startPanelBody = document.createElement("div");
    startPanel.appendChild(startPanelBody);

    // Sidebar Panel 2: Quick Join Existing Room Bar (persistent form!)
    const joinPanel = document.createElement("section");
    joinPanel.className = "lobby-panel";
    joinPanel.innerHTML = `
      <div class="panel-header" style="margin-bottom: 12px;">
        <div class="panel-title-group">
          <span class="panel-eyebrow">Enter Rival Court</span>
          <h2 class="panel-title">Join Existing Room</h2>
        </div>
      </div>
    `;

    const quickJoinForm = document.createElement("form");
    quickJoinForm.className = "join-form";
    quickJoinForm.style.gap = "10px";

    const quickRow = document.createElement("div");
    quickRow.style.display = "grid";
    quickRow.style.gridTemplateColumns = "1fr auto";
    quickRow.style.gap = "8px";

    const quickCodeInput = document.createElement("input");
    quickCodeInput.type = "text";
    quickCodeInput.className = "field-input field-input--code";
    quickCodeInput.style.fontSize = "0.95rem";
    quickCodeInput.style.padding = "8px 10px";
    quickCodeInput.placeholder = "VEX4";
    quickCodeInput.maxLength = 10;
    quickCodeInput.autocomplete = "off";
    quickCodeInput.setAttribute("aria-label", "4-character Room Code");

    const quickJoinBtn = document.createElement("button");
    quickJoinBtn.type = "submit";
    quickJoinBtn.className = "btn btn-ghost";
    quickJoinBtn.textContent = "Join";

    quickRow.append(quickCodeInput, quickJoinBtn);
    quickJoinForm.appendChild(quickRow);

    quickJoinForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const code = quickCodeInput.value.trim().toUpperCase();
      if (!code) {
        quickCodeInput.focus();
        return;
      }
      soundFX.playClick();
      this.callbacks.onJoinRoom(code, this.callbacks.getSavedName() || "Challenger");
      quickCodeInput.value = "";
    });

    joinPanel.appendChild(quickJoinForm);
    sidebar.append(startPanel, joinPanel);

    grid.append(mainCol, sidebar);
    shell.append(hero, grid);
    screen.appendChild(shell);

    container.innerHTML = "";
    container.appendChild(screen);

    fxEngine.spawnEmbers(embers, 16);

    this.rootEl = screen;
    this.lastAccountSignature = null;
    this.refs = {
      connPill,
      connText,
      muteBtn,
      accountSlot,
      compBody,
      rosterTitle,
      botGlobalHost,
      rosterGrid,
      rulesBody,
      startPanelBody,
    };

    this._syncMuteButton();
    this._syncAccountSlot(this.lastAccountCtx.currentAccount);
  }

  unmount() {
    if (this.rootEl) {
      this.rootEl.remove();
      this.rootEl = null;
    }
    this.refs = {};
    this.lastAccountSignature = null;
  }

  _getAccountSignature(profile) {
    if (!profile) return "guest";
    return [
      profile.id || "",
      profile.username || "",
      profile.displayName || "",
      profile.avatarId ?? 0,
      profile.level ?? 1,
      profile.rankTitle || "",
      profile.xp ?? 0,
    ].join("|");
  }

  _syncAccountSlot(currentAccount) {
    const slot = this.refs.accountSlot;
    if (!slot) return;
    const sig = this._getAccountSignature(currentAccount);
    if (sig === this.lastAccountSignature && slot.childElementCount > 0) {
      return;
    }
    this.lastAccountSignature = sig;
    slot.innerHTML = "";
    slot.appendChild(
      createAccountPillElement({
        profile: currentAccount ?? null,
        onOpenAuth: () => this.callbacks.onOpenAuth?.("login"),
        onOpenProfile: () => this.callbacks.onOpenProfile?.(),
      }),
    );
  }

  _syncMuteButton() {
    const btn = this.refs.muteBtn;
    if (!btn) return;
    const muted = soundFX.isMuted();
    btn.innerHTML = `${muted ? SPEAKER_OFF_SVG : SPEAKER_ON_SVG}<span>${muted ? "Muted" : "Audio"}</span>`;
    btn.setAttribute("aria-pressed", String(muted));
  }

  /**
   * Updates only the connection status indicator pill.
   * @param {"connecting" | "connected" | "disconnected"} status
   */
  setConnectionStatus(status) {
    this.lastStatus = status;
    const { connPill, connText } = this.refs;
    if (!connPill || !connText) return;
    connPill.classList.toggle("is-connected", status === "connected");
    connPill.classList.toggle("is-disconnected", status === "disconnected");
    if (status === "connected") {
      connText.textContent = "Court Online";
    } else if (status === "disconnected") {
      connText.textContent = "Reconnecting…";
    } else {
      connText.textContent = "Connecting…";
    }
  }

  /**
   * Renders / updates all dynamic Lobby controls from the latest `RoomSnapshot`.
   * @param {object | null} room
   * @param {"connecting" | "connected" | "disconnected"} connStatus
   * @param {{ currentAccount?: object | null, registeredAccounts?: Array<object> }} [accountCtx]
   */
  render(room, connStatus, accountCtx = {}) {
    const currentAccount = accountCtx?.currentAccount ?? null;
    const registeredAccounts = Array.isArray(accountCtx?.registeredAccounts)
      ? accountCtx.registeredAccounts
      : [];
    this.lastAccountCtx = { currentAccount, registeredAccounts };

    this.lastRoom = room;
    this.setConnectionStatus(connStatus);
    this._syncMuteButton();
    this._syncAccountSlot(currentAccount);

    if (!this.rootEl) return;

    if (!room) {
      this.refs.compBody.innerHTML = `<div class="action-dock__waiting">Preparing your private Sovereign Court chamber…</div>`;
      this.refs.rosterGrid.innerHTML = "";
      this.refs.botGlobalHost.innerHTML = "";
      this.refs.rulesBody.innerHTML = "";
      this.refs.startPanelBody.innerHTML = `<div class="action-dock__waiting">Connecting to Court Server…</div>`;
      return;
    }

    const config = room.config;
    const seats = config.seats || [];
    const isHost = room.hostClientId === room.yourClientId;
    const humans = seats.filter((s) => s.kind === "human").length;
    const bots = seats.filter((s) => s.kind === "bot").length;
    const total = seats.length;

    // Remember most recent bot difficulty for newly added bots
    const sampleBot = seats.find((s) => s.kind === "bot");
    if (sampleBot?.botDifficulty) {
      this.defaultBotDifficulty = sampleBot.botDifficulty;
    }

    this._renderCompositionSection(room, humans, bots, total, isHost);
    this._renderRosterSection(room, humans, bots, isHost, registeredAccounts);
    this._renderRulesSection(room, total, isHost);
    this._renderSidebarSection(room, humans, bots, total, isHost, connStatus, currentAccount);
  }

  _applyMatrixChange(room, nextHumans, nextBots, forcedMode = null) {
    const clampedH = Math.max(0, Math.min(6, nextHumans));
    const clampedB = Math.max(Math.max(0, 2 - clampedH), Math.min(6 - clampedH, nextBots));
    const currentMode = room.config.playMode;
    const nextMode = forcedMode || resolveModeForCounts(clampedH, currentMode);
    const nextSeats = buildNextSeats(
      room.config.seats,
      clampedH,
      clampedB,
      this.defaultBotDifficulty,
      this.callbacks.getSavedName() || "Sovereign",
    );

    const patch = {
      playMode: nextMode,
      seats: nextSeats,
    };

    // Sensible timer defaults when entering/leaving Pass & Play
    if (nextMode === "pass_and_play" && currentMode !== "pass_and_play") {
      patch.responseTimerSec = 0;
    } else if (nextMode !== "pass_and_play" && currentMode === "pass_and_play" && room.config.responseTimerSec === 0) {
      patch.responseTimerSec = 30;
    }

    soundFX.playClick();
    this.callbacks.onUpdateConfig(patch);
  }

  _renderCompositionSection(room, humans, bots, total, isHost) {
    const host = this.refs.compBody;
    host.innerHTML = "";

    const matrixBlock = document.createElement("div");
    matrixBlock.className = "section-block matrix-config";

    // Steppers row
    const steppers = document.createElement("div");
    steppers.className = "matrix-steppers";

    // Human stepper
    const humanCard = document.createElement("div");
    humanCard.className = "stepper-card";

    const humanInfo = document.createElement("div");
    humanInfo.className = "stepper-card__info";
    humanInfo.innerHTML = `
      <span class="stepper-card__title">
        <span class="stepper-card__dot stepper-card__dot--human"></span>
        Human Players
      </span>
      <span class="stepper-card__hint">0–6 seats (auto-balances table)</span>
    `;

    const humanCtrl = document.createElement("div");
    humanCtrl.className = "stepper-control";

    const hMinus = document.createElement("button");
    hMinus.type = "button";
    hMinus.className = "stepper-btn";
    hMinus.textContent = "−";
    hMinus.setAttribute("aria-label", "Decrease human players");
    hMinus.disabled = !isHost || humans <= 0;
    hMinus.addEventListener("click", () => {
      const nextH = humans - 1;
      const nextB = Math.max(bots, 2 - nextH);
      this._applyMatrixChange(room, nextH, nextB);
    });

    const hVal = document.createElement("span");
    hVal.className = "stepper-value";
    hVal.textContent = String(humans);

    const hPlus = document.createElement("button");
    hPlus.type = "button";
    hPlus.className = "stepper-btn";
    hPlus.textContent = "+";
    hPlus.setAttribute("aria-label", "Increase human players");
    hPlus.disabled = !isHost || humans >= 6;
    hPlus.addEventListener("click", () => {
      const nextH = humans + 1;
      const nextB = nextH + bots > 6 ? Math.max(0, 6 - nextH) : bots;
      this._applyMatrixChange(room, nextH, nextB);
    });

    humanCtrl.append(hMinus, hVal, hPlus);
    humanCard.append(humanInfo, humanCtrl);

    // Bot stepper
    const botCard = document.createElement("div");
    botCard.className = "stepper-card";

    const botInfo = document.createElement("div");
    botInfo.className = "stepper-card__info";
    botInfo.innerHTML = `
      <span class="stepper-card__title">
        <span class="stepper-card__dot stepper-card__dot--bot"></span>
        AI Court Bots
      </span>
      <span class="stepper-card__hint">Easy, Mid &amp; Bayesian Expert</span>
    `;

    const botCtrl = document.createElement("div");
    botCtrl.className = "stepper-control";

    const bMinus = document.createElement("button");
    bMinus.type = "button";
    bMinus.className = "stepper-btn";
    bMinus.textContent = "−";
    bMinus.setAttribute("aria-label", "Decrease AI bots");
    bMinus.disabled = !isHost || bots <= 0;
    bMinus.addEventListener("click", () => {
      const nextB = bots - 1;
      const nextH = Math.max(humans, 2 - nextB);
      this._applyMatrixChange(room, nextH, nextB);
    });

    const bVal = document.createElement("span");
    bVal.className = "stepper-value";
    bVal.textContent = String(bots);

    const bPlus = document.createElement("button");
    bPlus.type = "button";
    bPlus.className = "stepper-btn";
    bPlus.textContent = "+";
    bPlus.setAttribute("aria-label", "Increase AI bots");
    bPlus.disabled = !isHost || bots >= 6;
    bPlus.addEventListener("click", () => {
      const nextB = bots + 1;
      const nextH = humans + nextB > 6 ? Math.max(0, 6 - nextB) : humans;
      this._applyMatrixChange(room, nextH, nextB);
    });

    botCtrl.append(bMinus, bVal, bPlus);
    botCard.append(botInfo, botCtrl);

    steppers.append(humanCard, botCard);

    // 6-Seat Occupancy Bar
    const occ = document.createElement("div");
    occ.className = "seat-occupancy";

    const occTop = document.createElement("div");
    occTop.className = "seat-occupancy__top";
    occTop.innerHTML = `
      <div class="seat-occupancy__legend">
        <span class="legend-item"><span class="legend-swatch legend-swatch--human"></span>${humans} Human${humans === 1 ? "" : "s"}</span>
        <span class="legend-item"><span class="legend-swatch legend-swatch--bot"></span>${bots} Bot${bots === 1 ? "" : "s"}</span>
        <span class="legend-item"><span class="legend-swatch legend-swatch--empty"></span>${6 - total} Open</span>
      </div>
      <span class="seat-total-pill">${total} / 6 Players</span>
    `;

    const meter = document.createElement("div");
    meter.className = "seat-meter";
    meter.setAttribute("aria-label", `${total} of 6 seats configured`);
    for (let i = 0; i < 6; i++) {
      const seg = document.createElement("div");
      seg.className = "seat-meter__seg";
      if (i < humans) seg.classList.add("is-human");
      else if (i < humans + bots) seg.classList.add("is-bot");
      meter.appendChild(seg);
    }

    occ.append(occTop, meter);

    // Quick Preset Pills
    const presetRow = document.createElement("div");
    presetRow.className = "preset-row";

    for (const preset of QUICK_PRESETS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-pill";
      const isActive =
        humans === preset.humans &&
        bots === preset.bots &&
        room.config.playMode === preset.playMode;
      if (isActive) btn.classList.add("is-active");
      btn.disabled = !isHost;

      const labelSpan = document.createElement("span");
      labelSpan.textContent = preset.label;
      const tagSpan = document.createElement("span");
      tagSpan.className = "preset-pill__tag";
      tagSpan.textContent = preset.tag;

      btn.append(labelSpan, tagSpan);
      btn.addEventListener("click", () => {
        this._applyMatrixChange(room, preset.humans, preset.bots, preset.playMode);
      });
      presetRow.appendChild(btn);
    }

    matrixBlock.append(steppers, occ, presetRow);

    /* --- Play Mode Selector Block --- */
    const modeBlock = document.createElement("div");
    modeBlock.className = "section-block";

    const modeLabel = document.createElement("div");
    modeLabel.className = "section-label";
    modeLabel.textContent = "Play Mode";

    const modeGrid = document.createElement("div");
    modeGrid.className = "mode-selector";

    for (const mode of PLAY_MODE_CARDS) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "mode-card";
      if (room.config.playMode === mode.id) card.classList.add("is-active");
      card.disabled = !isHost;

      const iconEl = document.createElement("span");
      iconEl.className = "mode-card__icon";
      iconEl.textContent = mode.icon;

      const titleEl = document.createElement("span");
      titleEl.className = "mode-card__title";
      titleEl.textContent = mode.title;

      const descEl = document.createElement("span");
      descEl.className = "mode-card__desc";
      descEl.textContent = mode.desc;

      card.append(iconEl, titleEl, descEl);

      card.addEventListener("click", () => {
        if (!isHost) return;
        if (mode.id === "spectator") {
          this._applyMatrixChange(room, 0, Math.max(2, total), "spectator");
        } else if (mode.id === "solo") {
          this._applyMatrixChange(room, 1, Math.max(1, total - 1), "solo");
        } else if (mode.id === "pass_and_play") {
          const nextH = humans >= 2 ? humans : 2;
          const nextB = Math.max(0, Math.min(6 - nextH, total - nextH));
          this._applyMatrixChange(room, nextH, nextB, "pass_and_play");
        } else if (mode.id === "online") {
          const nextH = humans >= 1 ? humans : 2;
          const nextB = Math.max(Math.max(0, 2 - nextH), Math.min(6 - nextH, total - nextH));
          this._applyMatrixChange(room, nextH, nextB, "online");
        }
      });

      modeGrid.appendChild(card);
    }

    modeBlock.append(modeLabel, modeGrid);
    host.append(matrixBlock, modeBlock);
  }

  _renderRosterSection(room, humans, bots, isHost, registeredAccounts = []) {
    const seats = room.config.seats || [];
    this.refs.rosterTitle.textContent = `Seat Roster (${seats.length} Seats)`;

    // Global "Set All Bots" bar
    const globalHost = this.refs.botGlobalHost;
    globalHost.innerHTML = "";
    if (bots > 0 && isHost) {
      const bar = document.createElement("div");
      bar.className = "bot-global-bar";

      const label = document.createElement("span");
      label.className = "bot-global-bar__label";
      label.textContent = "Set All Bots";

      const seg = document.createElement("div");
      seg.className = "skill-segmented";

      const botSeats = seats.filter((s) => s.kind === "bot");
      const allSameDiff =
        botSeats.length > 0 &&
        botSeats.every((b) => b.botDifficulty === botSeats[0].botDifficulty)
          ? botSeats[0].botDifficulty
          : null;

      for (const diff of DIFFICULTIES) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `skill-pill skill-pill--${diff.id}`;
        if (allSameDiff === diff.id) btn.classList.add("is-active");
        btn.textContent = diff.label;
        btn.addEventListener("click", () => {
          this.defaultBotDifficulty = diff.id;
          const updatedSeats = seats.map((s) =>
            s.kind === "bot" ? { ...s, botDifficulty: diff.id } : { ...s },
          );
          soundFX.playClick();
          this.callbacks.onUpdateConfig({ seats: updatedSeats });
        });
        seg.appendChild(btn);
      }

      bar.append(label, seg);
      globalHost.appendChild(bar);
    }

    // Preserve focused name input if user is mid-edit
    const activeEl = document.activeElement;
    const focusedSeatAttr =
      activeEl instanceof HTMLInputElement && activeEl.classList.contains("seat-name-input")
        ? activeEl.dataset.seatIndex
        : null;
    const focusedValue = focusedSeatAttr != null ? activeEl.value : null;
    const focusedSelStart = focusedSeatAttr != null ? activeEl.selectionStart : null;
    const focusedSelEnd = focusedSeatAttr != null ? activeEl.selectionEnd : null;

    const grid = this.refs.rosterGrid;
    grid.innerHTML = "";

    for (const seat of seats) {
      const isOwnSeat =
        seat.kind === "human" && seat.occupiedByClientId === room.yourClientId;
      const canEditSeat =
        isHost || isOwnSeat;
      const crest = getAvatarCrest(seat.avatarId);

      const card = document.createElement("div");
      card.className = `seat-card seat-card--${seat.kind}`;
      if (isOwnSeat) card.classList.add("is-you");

      /* Top row: Crest + Name input + Meta badges */
      const top = document.createElement("div");
      top.className = "seat-card__top";

      const crestBtn = document.createElement("button");
      crestBtn.type = "button";
      crestBtn.className = "crest-btn";
      crestBtn.style.setProperty("--crest-color", crest.color);
      crestBtn.style.setProperty("--crest-bright", crest.bright);
      crestBtn.style.setProperty("--crest-deep", crest.deep);
      crestBtn.innerHTML = crest.sigilSvg;
      crestBtn.disabled = !canEditSeat;
      crestBtn.title = canEditSeat
        ? `${crest.name} — Click to cycle House Crest`
        : crest.name;
      crestBtn.setAttribute("aria-label", `Change crest for ${seat.name}`);
      crestBtn.addEventListener("click", () => {
        soundFX.playClick();
        this.callbacks.onUpdateSeat(seat.seatIndex, {
          avatarId: (seat.avatarId + 1) % AVATAR_CRESTS.length,
        });
      });

      const identity = document.createElement("div");
      identity.className = "seat-card__identity";

      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.className = "seat-name-input";
      nameInput.maxLength = 24;
      nameInput.dataset.seatIndex = String(seat.seatIndex);
      nameInput.value =
        focusedSeatAttr === String(seat.seatIndex) && focusedValue !== null
          ? focusedValue
          : seat.name;
      nameInput.disabled = !canEditSeat;
      nameInput.setAttribute("aria-label", `Seat ${seat.seatIndex + 1} name`);

      const commitName = () => {
        const cleaned = nameInput.value.trim();
        if (!cleaned || cleaned === seat.name) {
          nameInput.value = seat.name;
          return;
        }
        this.callbacks.onUpdateSeat(seat.seatIndex, { name: cleaned });
        if (isOwnSeat || (room.config.playMode === "pass_and_play" && seat.isHost)) {
          this.callbacks.onSavePlayerName(cleaned);
        }
      };

      nameInput.addEventListener("change", commitName);
      nameInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          nameInput.blur();
        }
      });

      const meta = document.createElement("div");
      meta.className = "seat-card__meta";

      const seatTag = document.createElement("span");
      seatTag.className = "badge badge-muted";
      seatTag.textContent = `Seat ${seat.seatIndex + 1}`;
      meta.appendChild(seatTag);

      if (seat.kind === "human") {
        if (seat.isHost) {
          const hostBadge = document.createElement("span");
          hostBadge.className = "badge badge-gold";
          hostBadge.textContent = "Host";
          meta.appendChild(hostBadge);
        }
        if (isOwnSeat) {
          const youBadge = document.createElement("span");
          youBadge.className = "badge badge-emerald";
          youBadge.textContent = "You";
          meta.appendChild(youBadge);
        }

        if (seat.accountUsername) {
          const accBadge = document.createElement("button");
          accBadge.type = "button";
          accBadge.className = "badge badge-gold";
          accBadge.style.cursor = "pointer";
          accBadge.style.border = "1px solid rgba(243, 217, 139, 0.56)";
          accBadge.style.background =
            "linear-gradient(135deg, rgba(212, 175, 55, 0.22), rgba(139, 105, 20, 0.16))";
          accBadge.style.color = "var(--gold-100)";
          accBadge.textContent = `@${seat.accountUsername}`;
          accBadge.title = `Inspect @${seat.accountUsername}'s Career Dossier`;
          accBadge.addEventListener("click", () => {
            soundFX.playClick();
            this.callbacks.onInspectAccount?.(seat.accountUsername);
          });
          meta.appendChild(accBadge);
        }

        const statusEl = document.createElement("span");
        if (room.config.playMode === "pass_and_play") {
          statusEl.className = "seat-status seat-status--joined";
          statusEl.innerHTML = `<span class="seat-status__dot"></span>Local Hotseat`;
        } else if (seat.occupiedByClientId) {
          statusEl.className = seat.connected
            ? "seat-status seat-status--joined"
            : "seat-status seat-status--waiting";
          statusEl.innerHTML = `<span class="seat-status__dot"></span>${seat.connected ? "Joined" : "Reconnecting"}`;
        } else {
          statusEl.className = "seat-status seat-status--waiting";
          statusEl.innerHTML = `<span class="seat-status__dot"></span>Open Seat`;
        }
        meta.appendChild(statusEl);
      } else {
        const botBadge = document.createElement("span");
        botBadge.className = "badge badge-duke";
        botBadge.textContent = "AI Bot";
        meta.appendChild(botBadge);
      }

      identity.append(nameInput, meta);
      top.append(crestBtn, identity);

      /* Bottom row: Bot skill switcher OR Claim/Swap actions */
      const bottom = document.createElement("div");
      bottom.className = "seat-card__bottom";

      if (seat.kind === "bot") {
        const seg = document.createElement("div");
        seg.className = "skill-segmented";

        for (const diff of DIFFICULTIES) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `skill-pill skill-pill--${diff.id}`;
          if (seat.botDifficulty === diff.id) btn.classList.add("is-active");
          btn.disabled = !isHost;
          btn.textContent = diff.label;
          btn.addEventListener("click", () => {
            soundFX.playClick();
            this.defaultBotDifficulty = diff.id;
            this.callbacks.onUpdateSeat(seat.seatIndex, { botDifficulty: diff.id });
          });
          seg.appendChild(btn);
        }
        bottom.appendChild(seg);

        if (isHost && room.config.playMode !== "spectator") {
          const swapBtn = document.createElement("button");
          swapBtn.type = "button";
          swapBtn.className = "btn btn-ghost btn-sm";
          swapBtn.textContent = "→ Human";
          swapBtn.title = "Switch this seat to a Human player";
          swapBtn.addEventListener("click", () => {
            soundFX.playClick();
            const nextSeats = seats.map((s) =>
              s.seatIndex === seat.seatIndex
                ? {
                    ...s,
                    kind: "human",
                    name: DEFAULT_HUMAN_NAMES[s.seatIndex] || `Player ${s.seatIndex + 1}`,
                    occupiedByClientId: null,
                    connected: room.config.playMode === "pass_and_play",
                  }
                : { ...s },
            );
            const nextHumans = nextSeats.filter((s) => s.kind === "human").length;
            const nextMode = resolveModeForCounts(nextHumans, room.config.playMode);
            this.callbacks.onUpdateConfig({ playMode: nextMode, seats: nextSeats });
          });
          bottom.appendChild(swapBtn);
        }
      } else {
        // Human seat bottom controls
        const leftNote = document.createElement("span");
        leftNote.className = "panel-subtitle";
        leftNote.textContent = crest.name;
        bottom.appendChild(leftNote);

        const btnGroup = document.createElement("div");
        btnGroup.style.display = "flex";
        btnGroup.style.gap = "6px";

        const canClaim =
          !isOwnSeat &&
          !seat.occupiedByClientId &&
          (room.config.playMode === "online" || room.config.playMode === "solo");

        if (canClaim) {
          const claimBtn = document.createElement("button");
          claimBtn.type = "button";
          claimBtn.className = "btn btn-gold btn-sm";
          claimBtn.textContent = "Claim Seat";
          claimBtn.addEventListener("click", () => {
            soundFX.playClick();
            this.callbacks.onClaimSeat(
              seat.seatIndex,
              this.callbacks.getSavedName() || undefined,
            );
          });
          btnGroup.appendChild(claimBtn);
        }

        if (isHost && !isOwnSeat) {
          const toBotBtn = document.createElement("button");
          toBotBtn.type = "button";
          toBotBtn.className = "btn btn-ghost btn-sm";
          toBotBtn.textContent = "→ Bot";
          toBotBtn.title = "Convert this seat into an AI Bot";
          toBotBtn.addEventListener("click", () => {
            soundFX.playClick();
            const used = new Set(seats.filter((s) => s.kind === "bot").map((s) => s.name));
            const botName =
              BOT_NAMES.find((n) => !used.has(n)) ||
              BOT_NAMES[seat.seatIndex % BOT_NAMES.length];
            const nextSeats = seats.map((s) =>
              s.seatIndex === seat.seatIndex
                ? {
                    ...s,
                    kind: "bot",
                    name: botName,
                    botDifficulty: this.defaultBotDifficulty,
                    occupiedByClientId: null,
                    connected: true,
                    isHost: false,
                  }
                : { ...s },
            );
            const nextHumans = nextSeats.filter((s) => s.kind === "human").length;
            const nextMode = resolveModeForCounts(nextHumans, room.config.playMode);
            this.callbacks.onUpdateConfig({ playMode: nextMode, seats: nextSeats });
          });
          btnGroup.appendChild(toBotBtn);
        }

        bottom.appendChild(btnGroup);
      }

      // Pass & Play Court Account Linking Select (Host only)
      let accountLinkRow = null;
      if (
        seat.kind === "human" &&
        room.config.playMode === "pass_and_play" &&
        isHost &&
        Array.isArray(registeredAccounts) &&
        registeredAccounts.length > 0
      ) {
        const linkedByOtherSeats = new Set(
          seats
            .filter((s) => s.seatIndex !== seat.seatIndex && s.accountId)
            .map((s) => s.accountId),
        );

        accountLinkRow = document.createElement("div");
        accountLinkRow.className = "seat-account-link-row";
        accountLinkRow.style.display = "flex";
        accountLinkRow.style.alignItems = "center";
        accountLinkRow.style.gap = "8px";
        accountLinkRow.style.padding = "5px 8px";
        accountLinkRow.style.borderRadius = "var(--radius-sm)";
        accountLinkRow.style.background = "rgba(6, 9, 14, 0.58)";
        accountLinkRow.style.border = "1px solid rgba(212, 175, 55, 0.18)";

        const linkLabel = document.createElement("span");
        linkLabel.style.fontFamily = "var(--font-mono)";
        linkLabel.style.fontSize = "0.64rem";
        linkLabel.style.fontWeight = "700";
        linkLabel.style.letterSpacing = "0.08em";
        linkLabel.style.textTransform = "uppercase";
        linkLabel.style.color = "var(--gold-300)";
        linkLabel.style.flexShrink = "0";
        linkLabel.textContent = "Account";

        const select = document.createElement("select");
        select.setAttribute("aria-label", "Link Court Account");
        select.style.flex = "1";
        select.style.minWidth = "0";
        select.style.background = "rgba(15, 20, 29, 0.92)";
        select.style.border = "1px solid rgba(212, 175, 55, 0.28)";
        select.style.borderRadius = "var(--radius-sm)";
        select.style.color = "var(--text-ivory)";
        select.style.fontFamily = "var(--font-mono)";
        select.style.fontSize = "0.72rem";
        select.style.padding = "4px 8px";
        select.style.cursor = "pointer";

        const guestOpt = document.createElement("option");
        guestOpt.value = "";
        guestOpt.textContent = "Guest (Not Tracked)";
        guestOpt.style.background = "#0f141d";
        guestOpt.style.color = "#f3efe6";
        select.appendChild(guestOpt);

        for (const acc of registeredAccounts) {
          if (!acc || !acc.id) continue;
          const opt = document.createElement("option");
          opt.value = acc.id;
          opt.textContent = `@${acc.username} · Lv.${Number(acc.level) || 1}`;
          opt.style.background = "#0f141d";
          opt.style.color = "#f3efe6";
          if (linkedByOtherSeats.has(acc.id)) {
            opt.disabled = true;
          }
          select.appendChild(opt);
        }

        select.value = seat.accountId || "";
        select.addEventListener("change", () => {
          soundFX.playClick();
          this.callbacks.onLinkSeatAccount?.(seat.seatIndex, select.value || null);
        });

        accountLinkRow.append(linkLabel, select);
      }

      if (accountLinkRow) {
        card.append(top, accountLinkRow, bottom);
      } else {
        card.append(top, bottom);
      }
      grid.appendChild(card);

      if (focusedSeatAttr === String(seat.seatIndex)) {
        nameInput.focus();
        if (focusedSelStart !== null && focusedSelEnd !== null) {
          try {
            nameInput.setSelectionRange(focusedSelStart, focusedSelEnd);
          } catch {
            // Ignore selection errors
          }
        }
      }
    }
  }

  _renderRulesSection(room, total, isHost) {
    const body = this.refs.rulesBody;
    body.innerHTML = "";
    const config = room.config;

    // 1. 2-Player Variant Row (visible only when total === 2)
    const twoPRow = document.createElement("div");
    twoPRow.className = `rule-row rule-row--highlight${total === 2 ? "" : " is-hidden"}`;

    const twoPCopy = document.createElement("div");
    twoPCopy.className = "rule-row__copy";
    twoPCopy.innerHTML = `
      <span class="rule-row__title">2-Player Duel Setup</span>
      <span class="rule-row__desc">Official Variant drafts 1 of 5 unique roles secretly; Player 1 starts with 1 coin.</span>
    `;

    const twoPSeg = document.createElement("div");
    twoPSeg.className = "segmented-group";

    const variants = [
      { id: "standard", label: "Standard (2 Random · 2 Coins)" },
      { id: "official_draft", label: "Official Draft (1 of 5 · P1 1 Coin)" },
    ];

    for (const v of variants) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "segmented-btn";
      if (config.twoPlayerVariant === v.id) btn.classList.add("is-active");
      btn.disabled = !isHost;
      btn.textContent = v.label;
      btn.addEventListener("click", () => {
        soundFX.playClick();
        this.callbacks.onUpdateConfig({ twoPlayerVariant: v.id });
      });
      twoPSeg.appendChild(btn);
    }

    twoPRow.append(twoPCopy, twoPSeg);

    // 2. Response Timer Row
    const timerRow = document.createElement("div");
    timerRow.className = "rule-row";

    const timerCopy = document.createElement("div");
    timerCopy.className = "rule-row__copy";
    timerCopy.innerHTML = `
      <span class="rule-row__title">Response Window Timer</span>
      <span class="rule-row__desc">Time allowed to Challenge or Block before auto-passing.</span>
    `;

    const timerSeg = document.createElement("div");
    timerSeg.className = "segmented-group";

    for (const opt of TIMER_OPTIONS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "segmented-btn";
      if (config.responseTimerSec === opt.value) btn.classList.add("is-active");
      btn.disabled = !isHost;
      btn.textContent = opt.label;
      btn.addEventListener("click", () => {
        soundFX.playClick();
        this.callbacks.onUpdateConfig({ responseTimerSec: opt.value });
      });
      timerSeg.appendChild(btn);
    }

    timerRow.append(timerCopy, timerSeg);

    // 3. Court Card Tracker Toggle Row
    const trackerRow = document.createElement("div");
    trackerRow.className = "rule-row";

    const trackerCopy = document.createElement("div");
    trackerCopy.className = "rule-row__copy";
    trackerCopy.innerHTML = `
      <span class="rule-row__title">Court Card Tracker (Ledger)</span>
      <span class="rule-row__desc">Display live revealed role counts (out of 3 copies) in the side drawer.</span>
    `;

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = `toggle-switch${config.showCardTracker ? " is-on" : ""}`;
    toggleBtn.setAttribute("role", "switch");
    toggleBtn.setAttribute("aria-checked", String(Boolean(config.showCardTracker)));
    toggleBtn.setAttribute("aria-label", "Toggle Court Card Tracker");
    toggleBtn.disabled = !isHost;
    toggleBtn.innerHTML = `<span class="toggle-switch__thumb"></span>`;
    toggleBtn.addEventListener("click", () => {
      soundFX.playClick();
      this.callbacks.onUpdateConfig({ showCardTracker: !config.showCardTracker });
    });

    trackerRow.append(trackerCopy, toggleBtn);

    body.append(twoPRow, timerRow, trackerRow);
  }

  _renderSidebarSection(room, humans, bots, total, isHost, connStatus, currentAccount = null) {
    const body = this.refs.startPanelBody;
    body.innerHTML = "";
    const config = room.config;
    const seats = config.seats || [];
    const openHumanCount =
      config.playMode === "online"
        ? seats.filter((s) => s.kind === "human" && s.occupiedByClientId === null).length
        : 0;

    // Room Code & Invite Box
    const codeBox = document.createElement("div");
    codeBox.className = "room-code-box";

    const codeLabel = document.createElement("span");
    codeLabel.className = "room-code-box__label";
    codeLabel.textContent = "Room Access Code";

    const codeDisplay = document.createElement("div");
    codeDisplay.className = "room-code-display";
    codeDisplay.textContent = room.roomCode;

    const inviteActions = document.createElement("div");
    inviteActions.className = "room-invite-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-ghost btn-sm";
    copyBtn.innerHTML = `${COPY_SVG}<span>Copy Invite Link</span>`;
    copyBtn.addEventListener("click", () => {
      soundFX.playClick();
      this.callbacks.onCopyInviteLink(room.roomCode);
    });

    const openTabBtn = document.createElement("button");
    openTabBtn.type = "button";
    openTabBtn.className = "btn btn-ghost btn-sm";
    openTabBtn.innerHTML = `${TAB_SVG}<span>Open Seat in New Tab</span>`;
    openTabBtn.title = "Open a 2nd browser tab directly into this room";
    openTabBtn.addEventListener("click", () => {
      soundFX.playClick();
      const url = `${window.location.origin}/?room=${encodeURIComponent(room.roomCode)}&guest=1`;
      window.open(url, "_blank");
    });

    inviteActions.append(copyBtn, openTabBtn);
    codeBox.append(codeLabel, codeDisplay, inviteActions);

    // Match Summary Rows
    const summary = document.createElement("div");
    summary.className = "match-summary";

    const rows = [
      { key: "Total Players", val: `${total} Seats` },
      { key: "Composition", val: `${humans}H · ${bots}B` },
      ...(bots > 0 ? [{ key: "Bot Intelligence", val: summarizeBots(seats) }] : []),
      { key: "Play Mode", val: playModeLabel(config.playMode) },
      { key: "Response Timer", val: config.responseTimerSec > 0 ? `${config.responseTimerSec}s` : "Off" },
      ...(total === 2
        ? [{
            key: "2P Setup",
            val: config.twoPlayerVariant === "official_draft" ? "Official Draft" : "Standard",
          }]
        : []),
    ];

    for (const r of rows) {
      const row = document.createElement("div");
      row.className = "summary-row";
      const k = document.createElement("span");
      k.className = "summary-row__key";
      k.textContent = r.key;
      const v = document.createElement("span");
      v.className = "summary-row__val";
      v.textContent = r.val;
      row.append(k, v);
      summary.appendChild(row);
    }

    // Waiting Notice when Online mode has open human seats
    const waitingNotice = document.createElement("div");
    waitingNotice.className = `waiting-notice${openHumanCount > 0 ? "" : " is-hidden"}`;

    if (openHumanCount > 0) {
      const msg = document.createElement("p");
      msg.textContent =
        `Waiting for ${openHumanCount} human player${openHumanCount === 1 ? "" : "s"} to join — share Room Code ${room.roomCode}, switch to Pass & Play, or fill seats with Bots.`;
      waitingNotice.appendChild(msg);

      if (isHost) {
        const quickRow = document.createElement("div");
        quickRow.style.display = "flex";
        quickRow.style.flexWrap = "wrap";
        quickRow.style.gap = "6px";

        const fillBotsBtn = document.createElement("button");
        fillBotsBtn.type = "button";
        fillBotsBtn.className = "btn btn-gold btn-sm";
        fillBotsBtn.textContent = "Fill Empty Seats with Bots";
        fillBotsBtn.addEventListener("click", () => {
          soundFX.playClick();
          const used = new Set(seats.filter((s) => s.kind === "bot").map((s) => s.name));
          const filled = seats.map((s) => {
            if (s.kind === "human" && s.occupiedByClientId === null) {
              const bName =
                BOT_NAMES.find((n) => !used.has(n)) ||
                BOT_NAMES[s.seatIndex % BOT_NAMES.length];
              used.add(bName);
              return {
                ...s,
                kind: "bot",
                name: bName,
                botDifficulty: this.defaultBotDifficulty,
                occupiedByClientId: null,
                connected: true,
                isHost: false,
              };
            }
            return { ...s };
          });
          const remainingHumans = filled.filter((s) => s.kind === "human").length;
          const nextMode = remainingHumans === 0
            ? "spectator"
            : remainingHumans === 1
            ? "solo"
            : "online";
          this.callbacks.onUpdateConfig({ playMode: nextMode, seats: filled });
        });

        const pnpBtn = document.createElement("button");
        pnpBtn.type = "button";
        pnpBtn.className = "btn btn-ghost btn-sm";
        pnpBtn.textContent = "Switch to Pass & Play";
        pnpBtn.addEventListener("click", () => {
          soundFX.playClick();
          this.callbacks.onUpdateConfig({
            playMode: "pass_and_play",
            responseTimerSec: 0,
          });
        });

        quickRow.append(fillBotsBtn, pnpBtn);
        waitingNotice.appendChild(quickRow);
      }
    }

    // Start Match CTA (Host vs Guest)
    const ctaWrap = document.createElement("div");
    ctaWrap.style.display = "flex";
    ctaWrap.style.flexDirection = "column";
    ctaWrap.style.gap = "8px";

    if (isHost) {
      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = "btn btn-gold btn-lg start-match-btn";
      startBtn.textContent =
        config.playMode === "spectator" ? "Launch AI Arena" : "Start Match";
      startBtn.disabled = connStatus !== "connected" || openHumanCount > 0;
      startBtn.addEventListener("click", () => {
        soundFX.playClick();
        this.callbacks.onStartGame();
      });
      ctaWrap.appendChild(startBtn);
    } else {
      const guestStatus = document.createElement("div");
      guestStatus.className = "action-dock__waiting";
      guestStatus.style.fontSize = "0.88rem";
      guestStatus.textContent = "Waiting for Host to start the match…";

      const leaveBtn = document.createElement("button");
      leaveBtn.type = "button";
      leaveBtn.className = "btn btn-ghost btn-sm btn-block";
      leaveBtn.textContent = "Leave & Host Own Room";
      leaveBtn.addEventListener("click", () => {
        soundFX.playClick();
        this.callbacks.onCreateFreshRoom();
      });

      ctaWrap.append(guestStatus, leaveBtn);
    }

    let accountHintBanner = null;
    if (!currentAccount) {
      accountHintBanner = document.createElement("div");
      accountHintBanner.className = "lobby-account-hint";
      accountHintBanner.style.display = "flex";
      accountHintBanner.style.flexDirection = "column";
      accountHintBanner.style.gap = "8px";
      accountHintBanner.style.marginTop = "10px";
      accountHintBanner.style.padding = "10px 12px";
      accountHintBanner.style.borderRadius = "var(--radius-md)";
      accountHintBanner.style.background =
        "linear-gradient(150deg, rgba(212, 175, 55, 0.12) 0%, rgba(11, 15, 23, 0.9) 100%)";
      accountHintBanner.style.border = "1px solid rgba(243, 217, 139, 0.34)";

      const hintCopy = document.createElement("p");
      hintCopy.style.margin = "0";
      hintCopy.style.fontSize = "0.75rem";
      hintCopy.style.lineHeight = "1.45";
      hintCopy.style.color = "var(--text-parchment)";
      hintCopy.textContent =
        "Sign in or create an account to track your lifetime Win %, Bluff %, XP & Court Honors.";

      const hintBtn = document.createElement("button");
      hintBtn.type = "button";
      hintBtn.className = "btn btn-ghost btn-sm btn-block";
      hintBtn.style.borderColor = "rgba(243, 217, 139, 0.48)";
      hintBtn.style.color = "var(--gold-100)";
      hintBtn.textContent = "Sign In / Register";
      hintBtn.addEventListener("click", () => {
        soundFX.playClick();
        this.callbacks.onOpenAuth?.("register");
      });

      accountHintBanner.append(hintCopy, hintBtn);
    }

    const footnote = document.createElement("p");
    footnote.className = "sidebar-footnote";
    footnote.textContent =
      "Click any fanned portrait above or press ? to open the Rules & Card Gallery.";

    if (accountHintBanner) {
      body.append(codeBox, summary, waitingNotice, ctaWrap, accountHintBanner, footnote);
    } else {
      body.append(codeBox, summary, waitingNotice, ctaWrap, footnote);
    }
  }
}

export default LobbyView;
