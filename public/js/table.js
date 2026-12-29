/**
 * COUP: SOVEREIGN COURT — Interactive Council Table, HUD, Command Deck & Side Drawer
 * Pure ES Module (zero external dependencies)
 */

import {
  ACTION_CATALOG,
  ALL_ROLES,
  ROLE_CATALOG,
  createCoupCardElement,
  getAvatarCrest,
  getRoleEmblemSvg,
  updateCoupCardState,
} from "./cardRenderer.js";
import { createAccountPillElement } from "./accounts.js";
import { fxEngine } from "./animations.js";
import { openRulesModal } from "./rulesGuide.js";
import { soundFX } from "./sound.js";

const CROWN_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M3 17.5L4.8 8.5L9.2 12.2L12 6L14.8 12.2L19.2 8.5L21 17.5H3Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M4.2 20H19.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>
</svg>`;

const SPEAKER_ON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const SPEAKER_OFF_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
const EYE_OPEN_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;
const DRAWER_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="15" y1="3" x2="15" y2="21"/></svg>`;
const TROPHY_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4.5H16.5V9.5C16.5 12.3 14.5 14.5 12 14.5C9.5 14.5 7.5 12.3 7.5 9.5V4.5Z" fill="currentColor" fill-opacity="0.2"/><path d="M7.5 6.5H4.5V8.8C4.5 10.6 5.8 11.8 7.5 12"/><path d="M16.5 6.5H19.5V8.8C19.5 10.6 18.2 11.8 16.5 12"/><path d="M12 14.5V18.5M8.5 19.5H15.5"/></svg>`;

const GENERAL_ACTIONS = ["income", "foreign_aid", "coup"];
const CHARACTER_ACTIONS = ["tax", "assassinate", "steal", "exchange"];

const COURT_TAUNTS = [
  "Bold claim…",
  "I don't buy it.",
  "Prove it!",
  "Nicely played.",
  "Careful with those coins.",
  "Pure bluff!",
];

const SPECTATOR_SPEEDS = [
  { label: "0.5×", ms: 1800 },
  { label: "1×", ms: 950 },
  { label: "2×", ms: 450 },
  { label: "4×", ms: 200 },
];

const PHASE_META = {
  LOBBY: { label: "Lobby", cls: "" },
  DRAFT_2P: { label: "2P Draft", cls: "" },
  AWAITING_ACTION: { label: "Action Phase", cls: "" },
  AWAITING_ACTION_RESPONSE: { label: "Challenge Window", cls: "phase-pill--danger" },
  AWAITING_BLOCK: { label: "Block Window", cls: "phase-pill--block" },
  AWAITING_BLOCK_CHALLENGE: { label: "Block Challenge", cls: "phase-pill--danger" },
  CHOOSING_INFLUENCE_LOSS: { label: "Exile Influence", cls: "phase-pill--danger" },
  CHOOSING_EXCHANGE: { label: "Court Exchange", cls: "" },
  GAME_OVER: { label: "Match Complete", cls: "" },
};

function formatShortTime(ts) {
  try {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function findPlayer(state, playerId) {
  if (!state || !playerId) return null;
  return state.players.find((p) => p.id === playerId) || null;
}

function getActionLabel(actionType) {
  return ACTION_CATALOG[actionType]?.label || String(actionType || "Action");
}

function nearestSpeedMs(currentMs) {
  let best = SPECTATOR_SPEEDS[1].ms;
  let bestDiff = Infinity;
  for (const s of SPECTATOR_SPEEDS) {
    const diff = Math.abs(s.ms - currentMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = s.ms;
    }
  }
  return best;
}

export class TableView {
  /**
   * @param {object} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.rootEl = null;
    this.refs = {};

    this.state = null;
    this.room = null;

    // Persistent interactive UI state
    this.activeTab = "chronicle";
    this.drawerCollapsed = typeof window !== "undefined" && window.innerWidth <= 1180;
    this.hideHand = false;
    /** @type {string | null} */
    this.pendingTargetAction = null;
    this.unreadChatCount = 0;

    // Incremental rendering caches
    this.renderedMatchId = null;
    this.renderedEventSeq = 0;
    this.renderedChatIds = new Set();
    this.knownRevealedCardIds = new Set();
    this.localHandSignature = "";
    this.localHandCardNodes = [];
    this.lastTelemetryCount = -1;
    this.currentAccount = null;
    this.lastAccountSignature = null;

    // Smooth timer loop
    this.timerInterval = null;
    this.deadlineMs = null;
    this.deadlineTotalMs = 15000;
    this.isPaused = false;
  }

  /**
   * Resets match-scoped caches when starting a new match or rematch.
   */
  resetForMatch() {
    this.pendingTargetAction = null;
    this.hideHand = false;
    this.renderedMatchId = null;
    this.renderedEventSeq = 0;
    this.knownRevealedCardIds.clear();
    this.localHandSignature = "";
    this.localHandCardNodes = [];
    this.lastTelemetryCount = -1;
    if (this.refs.chroniclePane) {
      this.refs.chroniclePane.innerHTML = "";
    }
    if (this.refs.mindsPane) {
      this.refs.mindsPane.innerHTML = "";
    }
  }

  /**
   * Cancels active target selection mode if armed.
   * @returns {boolean} True if targeting was cancelled
   */
  cancelTargeting() {
    if (!this.pendingTargetAction) return false;
    this.pendingTargetAction = null;
    soundFX.playClick();
    if (this.state && this.room) {
      this._renderSeatsRing(this.state);
      this._renderActionDock(this.state);
    }
    return true;
  }

  /**
   * Returns DOM lookup callbacks used by `fxEngine.processGameEvents`.
   */
  getFxContext() {
    return {
      getSeatEl: (playerId) => {
        if (!this.rootEl || !playerId) return null;
        const safeId =
          typeof CSS !== "undefined" && typeof CSS.escape === "function"
            ? CSS.escape(playerId)
            : String(playerId).replace(/"/g, '\\"');
        return this.rootEl.querySelector(`[data-player-id="${safeId}"]`);
      },
      getTreasuryEl: () => this.refs.treasuryEl || null,
      getDeckEl: () => this.refs.deckEl || null,
      getPlayerName: (playerId) => findPlayer(this.state, playerId)?.name || "Courtier",
      viewerPlayerId: this.state?.viewerPlayerId ?? null,
    };
  }

  /**
   * Mounts the persistent Tabletop DOM shell inside `container`.
   * @param {HTMLElement} container
   */
  mount(container) {
    if (this.rootEl && this.rootEl.parentElement === container) {
      this.rootEl.classList.remove("is-hidden");
      this._startTimerLoop();
      return;
    }

    const app = document.createElement("div");
    app.className = "table-app";

    const embers = document.createElement("div");
    embers.className = "table-embers";
    embers.setAttribute("aria-hidden", "true");
    app.appendChild(embers);

    /* =====================================================================
       Top Bar (52px HUD)
       ===================================================================== */
    const topbar = document.createElement("header");
    topbar.className = "topbar";

    const topLeft = document.createElement("div");
    topLeft.className = "topbar__left";

    const brand = document.createElement("div");
    brand.className = "topbar__brand";
    brand.innerHTML = `<span class="topbar__crest">${CROWN_SVG}</span><span class="topbar__title">COUP</span>`;

    const roomPill = document.createElement("button");
    roomPill.type = "button";
    roomPill.className = "room-pill";
    roomPill.title = "Click to copy invite link";
    roomPill.textContent = "ROOM ----";
    roomPill.addEventListener("click", () => {
      soundFX.playClick();
      if (this.room?.roomCode) {
        this.callbacks.onCopyInviteLink(this.room.roomCode);
      }
    });

    topLeft.append(brand, roomPill);

    const topCenter = document.createElement("div");
    topCenter.className = "topbar__center";

    const turnPill = document.createElement("span");
    turnPill.className = "turn-pill";
    turnPill.textContent = "Turn #1";

    const phasePill = document.createElement("span");
    phasePill.className = "phase-pill";
    phasePill.textContent = "Action Phase";

    // Spectator Control Bar
    const specBar = document.createElement("div");
    specBar.className = "spectator-bar is-hidden";

    const specTag = document.createElement("span");
    specTag.className = "spectator-bar__tag";
    specTag.textContent = "AI Arena";

    const specPauseBtn = document.createElement("button");
    specPauseBtn.type = "button";
    specPauseBtn.className = "topbar-btn";
    specPauseBtn.style.height = "26px";
    specPauseBtn.textContent = "Pause";
    specPauseBtn.addEventListener("click", () => {
      if (!this.room) return;
      soundFX.playClick();
      this.callbacks.onSpectatorControl({ paused: !this.room.spectatorPaused });
    });

    const speedGroup = document.createElement("div");
    speedGroup.className = "speed-group";
    const speedButtons = new Map();
    for (const sp of SPECTATOR_SPEEDS) {
      const sBtn = document.createElement("button");
      sBtn.type = "button";
      sBtn.className = "speed-btn";
      sBtn.textContent = sp.label;
      sBtn.addEventListener("click", () => {
        soundFX.playClick();
        this.callbacks.onSpectatorControl({ speedMs: sp.ms });
      });
      speedButtons.set(sp.ms, sBtn);
      speedGroup.appendChild(sBtn);
    }

    const specRevealBtn = document.createElement("button");
    specRevealBtn.type = "button";
    specRevealBtn.className = "topbar-btn";
    specRevealBtn.style.height = "26px";
    specRevealBtn.textContent = "Reveal Hands";
    specRevealBtn.addEventListener("click", () => {
      if (!this.room) return;
      soundFX.playClick();
      this.callbacks.onSpectatorControl({ revealAll: !this.room.spectatorRevealAll });
    });

    specBar.append(specTag, specPauseBtn, speedGroup, specRevealBtn);
    topCenter.append(turnPill, phasePill, specBar);

    const topRight = document.createElement("div");
    topRight.className = "topbar__right";
    topRight.style.flexShrink = "0";
    topRight.style.gap = "6px";

    const debriefReopenBtn = document.createElement("button");
    debriefReopenBtn.type = "button";
    debriefReopenBtn.className = "btn btn-gold btn-sm";
    debriefReopenBtn.style.display = "none";
    debriefReopenBtn.textContent = "Debrief";
    debriefReopenBtn.addEventListener("click", () => {
      soundFX.playClick();
      this.callbacks.onReopenVictoryModal();
    });

    const ranksBtn = document.createElement("button");
    ranksBtn.type = "button";
    ranksBtn.className = "topbar-btn";
    ranksBtn.title = "Court Leaderboard";
    ranksBtn.setAttribute("aria-label", "Open Court Leaderboard");
    ranksBtn.innerHTML = `${TROPHY_SVG}<span>Ranks</span>`;
    ranksBtn.addEventListener("click", () => {
      soundFX.playClick();
      this.callbacks.onOpenLeaderboard?.();
    });

    const muteBtn = document.createElement("button");
    muteBtn.type = "button";
    muteBtn.className = "topbar-btn topbar-btn--icon";
    muteBtn.setAttribute("aria-label", "Toggle audio");
    muteBtn.addEventListener("click", () => {
      soundFX.toggleMute();
      this._syncMuteButton();
    });

    const rulesBtn = document.createElement("button");
    rulesBtn.type = "button";
    rulesBtn.className = "topbar-btn";
    rulesBtn.textContent = "? Rules";
    rulesBtn.title = "Open Rules & Card Gallery (?)";
    rulesBtn.addEventListener("click", () => {
      openRulesModal(this.state?.revealedRoleCounts ?? null, "gallery");
    });

    const drawerToggleBtn = document.createElement("button");
    drawerToggleBtn.type = "button";
    drawerToggleBtn.className = "topbar-btn";
    drawerToggleBtn.innerHTML = `${DRAWER_SVG}<span>Log</span>`;
    const drawerUnreadDot = document.createElement("span");
    drawerUnreadDot.className = "topbar-btn__dot";
    drawerUnreadDot.style.display = "none";
    drawerToggleBtn.appendChild(drawerUnreadDot);
    drawerToggleBtn.addEventListener("click", () => {
      soundFX.playClick();
      this.drawerCollapsed = !this.drawerCollapsed;
      if (!this.drawerCollapsed && this.activeTab === "chat") {
        this.unreadChatCount = 0;
      }
      this._syncDrawerVisibility();
    });

    const lobbyBtn = document.createElement("button");
    lobbyBtn.type = "button";
    lobbyBtn.className = "topbar-btn";
    lobbyBtn.textContent = "Lobby";
    lobbyBtn.addEventListener("click", () => {
      soundFX.playClick();
      this.callbacks.onExitToLobby();
    });

    const accountSlot = document.createElement("div");
    accountSlot.className = "topbar-account-slot";
    accountSlot.style.display = "inline-flex";
    accountSlot.style.alignItems = "center";
    accountSlot.style.flexShrink = "0";

    topRight.append(
      debriefReopenBtn,
      ranksBtn,
      muteBtn,
      rulesBtn,
      drawerToggleBtn,
      lobbyBtn,
      accountSlot,
    );
    topbar.append(topLeft, topCenter, topRight);

    /* =====================================================================
       Main Workspace (Council Stage + Bottom Dock + Right Drawer)
       ===================================================================== */
    const workspace = document.createElement("div");
    workspace.className = "table-workspace";

    const mainCol = document.createElement("div");
    mainCol.className = "table-main-col";

    // Stage & Elliptical Felt Council Table
    const stage = document.createElement("div");
    stage.className = "table-stage";

    const councilTable = document.createElement("div");
    councilTable.className = "council-table";

    const seatsRing = document.createElement("div");
    seatsRing.className = "seats-ring";

    // Center Arena: Deck + Spotlight + Treasury
    const tableCenter = document.createElement("div");
    tableCenter.className = "table-center";

    // Court Deck
    const deckEl = document.createElement("div");
    deckEl.className = "court-deck";
    deckEl.dataset.fx = "deck";
    deckEl.innerHTML = `
      <div class="court-deck__stack"></div>
      <div class="court-deck__meta">
        <span class="arena-label">Court Deck</span>
        <span class="arena-count" data-deck-count>15 cards</span>
      </div>
    `;
    const deckCountEl = deckEl.querySelector("[data-deck-count]");

    // Spotlight Banner
    const spotlight = document.createElement("div");
    spotlight.className = "spotlight-banner";

    const spotEyebrow = document.createElement("div");
    spotEyebrow.className = "spotlight-banner__eyebrow";

    const spotHeadline = document.createElement("div");
    spotHeadline.className = "spotlight-banner__headline";

    const spotSub = document.createElement("div");
    spotSub.className = "spotlight-banner__sub";

    const timerBar = document.createElement("div");
    timerBar.className = "timer-bar is-hidden";
    const timerFill = document.createElement("div");
    timerFill.className = "timer-bar__fill";
    timerBar.appendChild(timerFill);

    const timerLabel = document.createElement("div");
    timerLabel.className = "timer-label";
    timerLabel.style.display = "none";

    const responseBar = document.createElement("div");
    responseBar.className = "response-bar is-hidden";

    spotlight.append(spotEyebrow, spotHeadline, spotSub, timerBar, timerLabel, responseBar);

    // Royal Treasury Vault
    const treasuryEl = document.createElement("div");
    treasuryEl.className = "treasury-vault";
    treasuryEl.dataset.fx = "treasury";
    treasuryEl.innerHTML = `
      <div class="treasury-vault__emblem">
        <div class="treasury-coins">
          <span class="treasury-coin"></span>
          <span class="treasury-coin"></span>
          <span class="treasury-coin"></span>
        </div>
      </div>
      <div class="treasury-vault__meta">
        <span class="arena-label">Treasury</span>
        <span class="arena-count" data-treasury-count>50 coins</span>
      </div>
    `;
    const treasuryCountEl = treasuryEl.querySelector("[data-treasury-count]");

    const vaultsStrip = document.createElement("div");
    vaultsStrip.className = "table-center__vaults";
    vaultsStrip.append(deckEl, treasuryEl);

    tableCenter.append(vaultsStrip, spotlight);
    councilTable.append(seatsRing, tableCenter);
    stage.appendChild(councilTable);

    // Bottom Local Player Dock
    const playerDock = document.createElement("section");
    playerDock.className = "player-dock";

    const localZone = document.createElement("div");
    localZone.className = "local-player-zone";

    const localPlate = document.createElement("div");
    localPlate.className = "local-plate";

    const localHand = document.createElement("div");
    localHand.className = "local-hand";

    localZone.append(localPlate, localHand);

    const actionDock = document.createElement("div");
    actionDock.className = "action-dock";

    playerDock.append(localZone, actionDock);
    mainCol.append(stage, playerDock);

    /* =====================================================================
       Collapsible Right Side Drawer (Chronicle · Ledger · Chat · Bot Minds)
       ===================================================================== */
    const sideDrawer = document.createElement("aside");
    sideDrawer.className = "side-drawer";

    const drawerTabs = document.createElement("div");
    drawerTabs.className = "drawer-tabs";
    drawerTabs.setAttribute("role", "tablist");

    const tabDefs = [
      { id: "chronicle", label: "Chronicle" },
      { id: "ledger", label: "Ledger" },
      { id: "chat", label: "Chat" },
      { id: "minds", label: "Bot Minds" },
    ];

    const tabBtns = {};
    for (const td of tabDefs) {
      const tBtn = document.createElement("button");
      tBtn.type = "button";
      tBtn.className = "drawer-tab";
      tBtn.setAttribute("role", "tab");
      tBtn.dataset.tab = td.id;
      tBtn.textContent = td.label;
      tBtn.addEventListener("click", () => {
        soundFX.playClick();
        this.setActiveTab(td.id);
      });
      tabBtns[td.id] = tBtn;
      drawerTabs.appendChild(tBtn);
    }

    const drawerBody = document.createElement("div");
    drawerBody.className = "drawer-body";

    // Pane 1: Chronicle
    const chroniclePane = document.createElement("div");
    chroniclePane.className = "drawer-pane";
    chroniclePane.dataset.pane = "chronicle";

    // Pane 2: Ledger
    const ledgerPane = document.createElement("div");
    ledgerPane.className = "drawer-pane";
    ledgerPane.dataset.pane = "ledger";

    // Pane 3: Chat (persistent form so input is never reset!)
    const chatPane = document.createElement("div");
    chatPane.className = "drawer-pane chat-pane";
    chatPane.dataset.pane = "chat";

    const chatMessages = document.createElement("div");
    chatMessages.className = "chat-messages";

    const tauntBar = document.createElement("div");
    tauntBar.className = "taunt-bar";
    for (const taunt of COURT_TAUNTS) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "taunt-chip";
      chip.textContent = taunt;
      chip.addEventListener("click", () => {
        soundFX.playClick();
        this.callbacks.onSendChat(taunt, true);
      });
      tauntBar.appendChild(chip);
    }

    const chatForm = document.createElement("form");
    chatForm.className = "chat-form";

    const chatInput = document.createElement("input");
    chatInput.type = "text";
    chatInput.className = "chat-input";
    chatInput.maxLength = 240;
    chatInput.placeholder = "Whisper to the Court…";
    chatInput.setAttribute("aria-label", "Send chat message");

    const chatSendBtn = document.createElement("button");
    chatSendBtn.type = "submit";
    chatSendBtn.className = "btn btn-gold btn-sm";
    chatSendBtn.textContent = "Send";

    chatForm.append(chatInput, chatSendBtn);
    chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) return;
      soundFX.playClick();
      this.callbacks.onSendChat(text, false);
      chatInput.value = "";
    });

    chatPane.append(chatMessages, tauntBar, chatForm);

    // Pane 4: Bot Minds
    const mindsPane = document.createElement("div");
    mindsPane.className = "drawer-pane";
    mindsPane.dataset.pane = "minds";

    drawerBody.append(chroniclePane, ledgerPane, chatPane, mindsPane);
    sideDrawer.append(drawerTabs, drawerBody);

    workspace.append(mainCol, sideDrawer);
    app.append(topbar, workspace);

    container.innerHTML = "";
    container.appendChild(app);

    fxEngine.spawnEmbers(embers, 14);

    this.rootEl = app;
    this.lastAccountSignature = null;
    this.refs = {
      roomPill,
      turnPill,
      phasePill,
      specBar,
      specPauseBtn,
      speedButtons,
      specRevealBtn,
      debriefReopenBtn,
      ranksBtn,
      muteBtn,
      drawerToggleBtn,
      drawerUnreadDot,
      lobbyBtn,
      accountSlot,
      seatsRing,
      deckEl,
      deckCountEl,
      treasuryEl,
      treasuryCountEl,
      spotlight,
      spotEyebrow,
      spotHeadline,
      spotSub,
      timerBar,
      timerFill,
      timerLabel,
      responseBar,
      playerDock,
      localPlate,
      localHand,
      actionDock,
      sideDrawer,
      drawerTabs,
      tabBtns,
      chroniclePane,
      ledgerPane,
      chatPane,
      chatMessages,
      mindsPane,
    };

    this._syncMuteButton();
    this._syncAccountSlot(this.currentAccount);
    this._syncDrawerVisibility();
    this.setActiveTab(this.activeTab);
    this._startTimerLoop();
  }

  unmount() {
    this._stopTimerLoop();
    if (this.rootEl) {
      this.rootEl.remove();
      this.rootEl = null;
    }
    this.refs = {};
    this.renderedChatIds.clear();
    this.renderedEventSeq = 0;
    this.localHandSignature = "";
    this.localHandCardNodes = [];
    this.lastTelemetryCount = -1;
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

  setActiveTab(tabId) {
    this.activeTab = tabId;
    if (tabId === "chat") {
      this.unreadChatCount = 0;
      this._syncUnreadIndicators();
    }
    const { tabBtns, chroniclePane, ledgerPane, chatPane, mindsPane } = this.refs;
    if (!tabBtns) return;
    for (const [id, btn] of Object.entries(tabBtns)) {
      const active = id === tabId;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
    chroniclePane?.classList.toggle("is-active", tabId === "chronicle");
    ledgerPane?.classList.toggle("is-active", tabId === "ledger");
    chatPane?.classList.toggle("is-active", tabId === "chat");
    mindsPane?.classList.toggle("is-active", tabId === "minds");

    if (tabId === "chat" && this.refs.chatMessages) {
      this.refs.chatMessages.scrollTop = this.refs.chatMessages.scrollHeight;
    }
  }

  _syncDrawerVisibility() {
    if (!this.refs.sideDrawer) return;
    this.refs.sideDrawer.classList.toggle("is-collapsed", this.drawerCollapsed);
    this.refs.drawerToggleBtn?.classList.toggle("is-active", !this.drawerCollapsed);
    this._syncUnreadIndicators();
  }

  _syncUnreadIndicators() {
    if (this.refs.drawerUnreadDot) {
      this.refs.drawerUnreadDot.style.display =
        this.unreadChatCount > 0 && (this.drawerCollapsed || this.activeTab !== "chat")
          ? "block"
          : "none";
    }
    const chatTab = this.refs.tabBtns?.chat;
    if (chatTab) {
      chatTab.textContent =
        this.unreadChatCount > 0 && this.activeTab !== "chat"
          ? `Chat (${Math.min(9, this.unreadChatCount)})`
          : "Chat";
    }
  }

  _syncMuteButton() {
    const btn = this.refs.muteBtn;
    if (!btn) return;
    const muted = soundFX.isMuted();
    btn.innerHTML = muted ? SPEAKER_OFF_SVG : SPEAKER_ON_SVG;
    btn.setAttribute("aria-pressed", String(muted));
    btn.title = muted ? "Unmute sound effects" : "Mute sound effects";
  }

  /**
   * Appends a single incoming live chat message cleanly without rebuilding the board.
   * @param {object} msg - ChatMessage
   */
  appendChatMessage(msg) {
    if (!msg || !msg.id || this.renderedChatIds.has(msg.id)) return;
    this.renderedChatIds.add(msg.id);

    const list = this.refs.chatMessages;
    if (!list) return;

    const wasNearBottom =
      list.scrollHeight - list.scrollTop - list.clientHeight < 64;

    list.appendChild(this._buildChatNode(msg));

    if (wasNearBottom) {
      list.scrollTop = list.scrollHeight;
    }

    if (this.drawerCollapsed || this.activeTab !== "chat") {
      this.unreadChatCount += 1;
      this._syncUnreadIndicators();
    }
  }

  /**
   * Appends a single incoming BotThoughtTelemetry card smoothly.
   * @param {object} telemetry - BotThoughtTelemetry
   */
  appendBotTelemetry(telemetry) {
    if (!telemetry || !this.refs.mindsPane) return;
    const emptyNote = this.refs.mindsPane.querySelector(".ledger-hidden-note");
    if (emptyNote) emptyNote.remove();
    const card = this._buildMindCard(telemetry);
    this.refs.mindsPane.prepend(card);
    while (this.refs.mindsPane.childElementCount > 36) {
      this.refs.mindsPane.lastElementChild?.remove();
    }
    if (this.room?.botTelemetry) {
      this.lastTelemetryCount = this.room.botTelemetry.length;
    }
  }

  /**
   * Full targeted update of the Council Table from the latest `PublicGameState` & `RoomSnapshot`.
   *
   * @param {object} state - PublicGameState
   * @param {object} room - RoomSnapshot
   * @param {{ victoryMinimized?: boolean, currentAccount?: object | null }} [opts]
   */
  render(state, room, opts = {}) {
    if (!this.rootEl || !state || !room) return;

    const currentAccount = opts?.currentAccount ?? null;
    this.currentAccount = currentAccount;

    // Reset incremental trackers on a fresh match
    if (this.renderedMatchId !== state.matchId) {
      this.resetForMatch();
      this.renderedMatchId = state.matchId;
      for (const p of state.players) {
        for (const c of p.cards || []) {
          if (c.revealed) this.knownRevealedCardIds.add(c.id);
        }
      }
      if (state.config.playMode === "spectator") {
        this.setActiveTab("minds");
      }
    }

    this.state = state;
    this.room = room;

    // Auto-clear targeting if phase or turn moved on
    if (
      this.pendingTargetAction &&
      (state.phase !== "AWAITING_ACTION" ||
        !state.legalMoves?.canDeclareAction ||
        !state.legalMoves.allowedActions.includes(this.pendingTargetAction))
    ) {
      this.pendingTargetAction = null;
    }

    const isFullEllipse =
      state.config.playMode === "spectator" || state.viewerPlayerId === null;
    this.rootEl.classList.toggle("is-spectator", isFullEllipse);
    this.refs.playerDock.classList.toggle("is-hidden", isFullEllipse);

    // Update timer metadata (actual bar animation ticks smoothly in interval!)
    this.isPaused =
      state.config.playMode === "spectator" && Boolean(room.spectatorPaused);
    this.deadlineMs = state.phaseDeadlineMs ?? null;
    const cfgSec = state.config.responseTimerSec || 15;
    this.deadlineTotalMs = Math.max(2000, cfgSec * 1000);
    this._tickTimerBar();

    this._renderTopBar(state, room, Boolean(opts.victoryMinimized), currentAccount);
    this._renderSeatsRing(state);
    this._renderCenterArena(state);

    if (!isFullEllipse) {
      this._renderLocalPlayerZone(state);
      this._renderActionDock(state);
    }

    this._renderDrawerTabs(state);
    this._renderChronicle(state);
    this._renderLedger(state);
    this._renderChatHistory(room);
    this._renderBotMinds(state, room);
  }

  /* ========================================================================
     Smooth 100ms Countdown Timer Loop (Zero Full-DOM Re-Render)
     ======================================================================== */

  _startTimerLoop() {
    if (this.timerInterval !== null) return;
    this.timerInterval = window.setInterval(() => {
      this._tickTimerBar();
    }, 100);
  }

  _stopTimerLoop() {
    if (this.timerInterval !== null) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  _tickTimerBar() {
    const { timerBar, timerFill, timerLabel } = this.refs;
    if (!timerBar || !timerFill || !timerLabel) return;

    if (!this.deadlineMs || this.isPaused) {
      timerBar.classList.add("is-hidden");
      timerLabel.style.display = "none";
      return;
    }

    const remainingMs = Math.max(0, this.deadlineMs - Date.now());
    const pct = Math.max(0, Math.min(100, (remainingMs / this.deadlineTotalMs) * 100));

    timerBar.classList.remove("is-hidden");
    timerFill.style.width = `${pct.toFixed(1)}%`;
    timerFill.classList.toggle("is-warning", pct < 45 && pct >= 25);
    timerFill.classList.toggle("is-urgent", pct < 25);

    const secText = (remainingMs / 1000).toFixed(remainingMs < 5000 ? 1 : 0);
    timerLabel.style.display = "block";
    timerLabel.textContent = `${secText}s to respond`;
    timerLabel.classList.toggle("is-urgent", remainingMs < 4000);
  }

  /* ========================================================================
     Region Renderers
     ======================================================================== */

  _renderTopBar(state, room, victoryMinimized, currentAccount = null) {
    const {
      roomPill,
      turnPill,
      phasePill,
      specBar,
      specPauseBtn,
      speedButtons,
      specRevealBtn,
      debriefReopenBtn,
      lobbyBtn,
    } = this.refs;

    roomPill.textContent = `ROOM ${room.roomCode}`;
    turnPill.textContent = `Turn #${state.turnNumber}`;

    const meta = PHASE_META[state.phase] || { label: state.phase, cls: "" };
    phasePill.className = `phase-pill${meta.cls ? ` ${meta.cls}` : ""}`;
    phasePill.textContent = meta.label;

    const isSpectator = state.config.playMode === "spectator";
    const isHost = room.hostClientId === room.yourClientId;
    specBar.classList.toggle("is-hidden", !isSpectator);

    if (isSpectator) {
      specPauseBtn.textContent = room.spectatorPaused ? "▶ Resume" : "⏸ Pause";
      specPauseBtn.classList.toggle("is-active", Boolean(room.spectatorPaused));
      specPauseBtn.disabled = !isHost;

      const activeSpeed = nearestSpeedMs(state.config.botSpeedMs ?? 950);
      for (const [ms, btn] of speedButtons.entries()) {
        btn.classList.toggle("is-active", ms === activeSpeed);
        btn.disabled = !isHost;
      }

      specRevealBtn.textContent = room.spectatorRevealAll ? "Hide Hands" : "Reveal Hands";
      specRevealBtn.classList.toggle("is-active", Boolean(room.spectatorRevealAll));
      specRevealBtn.disabled = !isHost;
    }

    debriefReopenBtn.style.display =
      state.phase === "GAME_OVER" && victoryMinimized ? "inline-flex" : "none";

    lobbyBtn.textContent = isHost ? "Lobby" : "Leave";
    this._syncMuteButton();
    this._syncAccountSlot(currentAccount);
  }

  _renderSeatsRing(state) {
    const ring = this.refs.seatsRing;
    ring.innerHTML = "";

    const players = state.players || [];
    const viewerId = state.viewerPlayerId;
    const isFullEllipse =
      state.config.playMode === "spectator" || viewerId === null;

    let seatsToRender = [];
    if (isFullEllipse) {
      ring.classList.add("is-spectator");
      ring.removeAttribute("data-opponent-count");
      ring.dataset.playerCount = String(players.length);
      seatsToRender = players;
    } else {
      ring.classList.remove("is-spectator");
      ring.removeAttribute("data-player-count");
      const vIdx = players.findIndex((p) => p.id === viewerId);
      const start = vIdx >= 0 ? vIdx : 0;
      for (let offset = 1; offset < players.length; offset++) {
        seatsToRender.push(players[(start + offset) % players.length]);
      }
      ring.dataset.opponentCount = String(seatsToRender.length);
    }

    const cardSize = isFullEllipse
      ? players.length >= 5 ? "xs" : "sm"
      : seatsToRender.length >= 4 ? "xs" : "sm";

    const validTargets =
      this.pendingTargetAction && state.legalMoves?.validTargetIdsByAction
        ? state.legalMoves.validTargetIdsByAction[this.pendingTargetAction] || []
        : [];
    const targetActionLabel = this.pendingTargetAction
      ? getActionLabel(this.pendingTargetAction)
      : "";

    const pa = state.pendingAction;

    seatsToRender.forEach((player, slotIdx) => {
      const pod = document.createElement("div");
      pod.className = "seat-pod";
      pod.dataset.playerId = player.id;
      pod.dataset.seatSlot = String(slotIdx);

      const isActiveTurn =
        state.currentTurnPlayerId === player.id &&
        state.phase !== "GAME_OVER" &&
        state.phase !== "DRAFT_2P";

      if (isActiveTurn) pod.classList.add("is-active-turn");
      if (player.eliminated) pod.classList.add("is-eliminated");

      const isTargetable =
        Boolean(this.pendingTargetAction) && validTargets.includes(player.id);
      if (isTargetable) {
        pod.classList.add("is-targetable");
        pod.setAttribute("role", "button");
        pod.tabIndex = 0;
        pod.setAttribute("aria-label", `${targetActionLabel} ${player.name}`);
        const fireStrike = () => {
          const action = this.pendingTargetAction;
          if (!action) return;
          this.pendingTargetAction = null;
          soundFX.playClick();
          this.callbacks.onDeclareAction(action, player.id);
        };
        pod.addEventListener("click", fireStrike);
        pod.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fireStrike();
          }
        });
      }

      // Header: Crest + Name + Coins
      const header = document.createElement("div");
      header.className = "seat-pod__header";

      const crest = getAvatarCrest(player.avatarId);
      pod.style.setProperty("--seat-color", crest.color);
      pod.style.setProperty("--seat-bright", crest.bright);
      const crestEl = document.createElement("div");
      crestEl.className = "seat-crest";
      crestEl.style.setProperty("--crest-color", crest.color);
      crestEl.style.setProperty("--crest-bright", crest.bright);
      crestEl.style.setProperty("--crest-deep", crest.deep);
      crestEl.innerHTML = crest.sigilSvg;

      const info = document.createElement("div");
      info.className = "seat-pod__info";

      const nameRow = document.createElement("div");
      nameRow.className = "seat-name-row";

      const nameEl = document.createElement("span");
      nameEl.className = "seat-name";
      nameEl.textContent = player.name;

      const dotEl = document.createElement("span");
      dotEl.className = `online-dot${player.connected ? "" : " is-offline"}`;
      dotEl.title = player.connected ? "Connected" : "Disconnected";

      nameRow.append(nameEl, dotEl);

      const subRow = document.createElement("div");
      subRow.className = "seat-subrow";

      if (player.eliminated) {
        const exTag = document.createElement("span");
        exTag.className = "seat-exiled-tag";
        exTag.textContent = "Exiled";
        subRow.appendChild(exTag);
      } else if (player.kind === "bot") {
        const diff = player.botDifficulty || "intermediate";
        const tierBadge = document.createElement("span");
        tierBadge.className = `bot-tier-badge bot-tier-badge--${diff}`;
        tierBadge.textContent = diff === "intermediate" ? "MID" : diff.toUpperCase();
        subRow.appendChild(tierBadge);
      } else {
        const humanTag = document.createElement("span");
        humanTag.className = "seat-exiled-tag";
        humanTag.style.color = "var(--gold-300)";
        humanTag.textContent = "Human";
        subRow.appendChild(humanTag);
      }

      const coinPill = document.createElement("span");
      coinPill.className = "coin-pill";
      if (!player.eliminated && player.coins >= 10) {
        coinPill.classList.add("is-coup-mandatory");
      } else if (!player.eliminated && player.coins >= 7) {
        coinPill.classList.add("is-coup-ready");
      }
      coinPill.innerHTML = `<span class="coin-pill__disc"></span><span>${player.coins}</span>`;
      subRow.appendChild(coinPill);

      info.append(nameRow, subRow);
      header.append(crestEl, info);

      // Cards Row
      const cardsRow = document.createElement("div");
      cardsRow.className = "seat-cards";

      for (const card of player.cards || []) {
        const isNewlyRevealed =
          card.revealed && !this.knownRevealedCardIds.has(card.id);
        if (isNewlyRevealed) {
          this.knownRevealedCardIds.add(card.id);
        }

        const isVisibleFaceUp = card.revealed || Boolean(card.role);

        const cardEl = createCoupCardElement({
          role: card.role || null,
          faceDown: isNewlyRevealed ? true : !isVisibleFaceUp,
          revealed: isNewlyRevealed ? false : Boolean(card.revealed),
          eliminated: isNewlyRevealed ? false : Boolean(card.revealed),
          size: cardSize,
          interactiveTilt: false,
          cardId: card.id,
        });

        if (isNewlyRevealed) {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              updateCoupCardState(cardEl, {
                faceDown: false,
                revealed: true,
                eliminated: true,
              });
              cardEl.classList.add("anim-card-flip-pop");
            });
          });
        }

        cardsRow.appendChild(cardEl);
      }

      pod.append(header, cardsRow);

      // Passed Indicator Pill during response windows
      const hasPassed =
        !player.eliminated &&
        pa &&
        (((state.phase === "AWAITING_ACTION_RESPONSE" ||
          state.phase === "AWAITING_BLOCK") &&
          pa.passedPlayerIds?.includes(player.id)) ||
          (state.phase === "AWAITING_BLOCK_CHALLENGE" &&
            pa.blockPassedPlayerIds?.includes(player.id)));

      if (hasPassed) {
        const passPill = document.createElement("span");
        passPill.className = "seat-passed-pill";
        passPill.textContent = "✓ Passed";
        pod.appendChild(passPill);
      }

      // Speech Bubble (Active Claim / Block / Challenge)
      if (pa && !player.eliminated) {
        let speechText = null;
        let speechClass = "seat-speech";
        let speechAccent = null;

        if (pa.blockerId === player.id && pa.blockRole) {
          speechText = `BLOCKS · ${pa.blockRole}!`;
          speechClass = "seat-speech seat-speech--block";
        } else if (pa.challengerId === player.id) {
          speechText = "CHALLENGES!";
          speechClass = "seat-speech seat-speech--challenge";
        } else if (pa.actorId === player.id) {
          const actLabel = getActionLabel(pa.type).toUpperCase();
          const targetName = pa.targetId ? findPlayer(state, pa.targetId)?.name : null;
          if (pa.claimedRole) {
            speechText = targetName
              ? `${actLabel} (${pa.claimedRole}) → ${targetName}`
              : `${actLabel} · ${pa.claimedRole}!`;
            speechAccent = ROLE_CATALOG[pa.claimedRole]?.accent || null;
          } else {
            speechText = targetName ? `${actLabel} → ${targetName}` : `${actLabel}!`;
          }
        }

        if (speechText) {
          const speechEl = document.createElement("div");
          speechEl.className = speechClass;
          if (speechAccent) {
            speechEl.style.setProperty("--speech-accent", speechAccent);
          }
          speechEl.textContent = speechText;
          pod.appendChild(speechEl);
        }
      }

      // Target Reticle Pill
      if (isTargetable) {
        const tBadge = document.createElement("span");
        tBadge.className = "seat-target-badge";
        tBadge.textContent = `Strike · ${targetActionLabel}`;
        pod.appendChild(tBadge);
      }

      ring.appendChild(pod);
    });
  }

  _renderCenterArena(state) {
    const {
      deckCountEl,
      treasuryCountEl,
      spotlight,
      spotEyebrow,
      spotHeadline,
      spotSub,
      responseBar,
    } = this.refs;

    deckCountEl.textContent = `${state.courtDeckCount} card${state.courtDeckCount === 1 ? "" : "s"}`;
    treasuryCountEl.textContent = `${state.treasury} coin${state.treasury === 1 ? "" : "s"}`;

    spotlight.classList.toggle(
      "is-challenge-window",
      state.phase === "AWAITING_ACTION_RESPONSE" ||
        state.phase === "AWAITING_BLOCK_CHALLENGE",
    );
    spotlight.classList.toggle("is-block-window", state.phase === "AWAITING_BLOCK");

    const viewerId = state.viewerPlayerId;
    const pa = state.pendingAction;
    const moves = state.legalMoves || {};

    let eyebrow = "Sovereign Court";
    let headline = "";
    let sub = "";

    switch (state.phase) {
      case "DRAFT_2P": {
        eyebrow = "Official 2-Player Draft";
        const waitingNames = (state.draft2p?.waitingForPlayerIds || [])
          .map((id) => findPlayer(state, id)?.name || "Player")
          .join(" & ");
        headline = state.draft2p?.myChoiceCardId
          ? "Starting Influence Locked In"
          : "Draft Your Starting Influence";
        sub = waitingNames
          ? `Waiting for ${waitingNames} to choose 1 of 5 roles…`
          : "Preparing opening hands…";
        break;
      }

      case "AWAITING_ACTION": {
        const cur = findPlayer(state, state.currentTurnPlayerId);
        const isMyTurn = viewerId && state.currentTurnPlayerId === viewerId;
        if (isMyTurn) {
          eyebrow = moves.mustCoup ? "Mandatory Decree · 10+ Coins" : "Your Turn";
          headline = moves.mustCoup
            ? "Launch a Coup Against a Rival!"
            : "Declare Your Action Below";
          sub = moves.mustCoup
            ? "Imperial law requires spending 7 coins on a Coup when holding 10+ coins."
            : "Take a general action or claim any character role — truthfully or as a bluff.";
        } else {
          eyebrow = `Turn #${state.turnNumber}`;
          headline = `${cur?.name || "Courtier"}'s Turn`;
          sub = cur?.kind === "bot"
            ? "Deliberating at the council table…"
            : "Waiting for them to declare an action…";
        }
        break;
      }

      case "AWAITING_ACTION_RESPONSE": {
        const actor = findPlayer(state, pa?.actorId);
        const target = pa?.targetId ? findPlayer(state, pa.targetId) : null;
        const actLabel = getActionLabel(pa?.type);
        eyebrow = pa?.claimedRole
          ? `Role Claim · ${pa.claimedRole.toUpperCase()}`
          : "Response Window";
        headline = target
          ? `${actor?.name || "Player"} targets ${target.name} with ${actLabel}`
          : `${actor?.name || "Player"} declares ${actLabel}`;
        if (moves.canBlockWithRoles?.length > 0 && moves.canChallenge) {
          sub = `Claiming ${pa?.claimedRole} — Challenge the bluff, Block as Target, or Allow?`;
        } else if (moves.canChallenge) {
          sub = `Claiming ${pa?.claimedRole} — Call their bluff or allow the decree?`;
        } else {
          sub = `Waiting for the Court to Challenge or Allow ${actor?.name}'s ${pa?.claimedRole} claim…`;
        }
        break;
      }

      case "AWAITING_BLOCK": {
        const actor = findPlayer(state, pa?.actorId);
        const target = pa?.targetId ? findPlayer(state, pa.targetId) : null;
        const actLabel = getActionLabel(pa?.type);
        eyebrow = "Counter-Action Window";
        headline = target
          ? `${actor?.name || "Player"} uses ${actLabel} on ${target.name}`
          : `${actor?.name || "Player"} requests ${actLabel}`;
        if (pa?.type === "foreign_aid") {
          sub = "Any player claiming Duke may block Foreign Aid (+2 coins).";
        } else if (pa?.type === "assassinate") {
          sub = `${target?.name || "Target"} may block with Contessa, or allow the strike.`;
        } else if (pa?.type === "steal") {
          sub = `${target?.name || "Target"} may block with Captain or Ambassador.`;
        } else {
          sub = "Waiting for counter-action decision…";
        }
        break;
      }

      case "AWAITING_BLOCK_CHALLENGE": {
        const blocker = findPlayer(state, pa?.blockerId);
        const actor = findPlayer(state, pa?.actorId);
        const actLabel = getActionLabel(pa?.type);
        eyebrow = `Counter-Action · ${pa?.blockRole?.toUpperCase() || "BLOCK"}`;
        headline = `${blocker?.name || "Player"} BLOCKS with ${pa?.blockRole || "Counter-Action"}!`;
        sub = `Blocking ${actor?.name || "Player"}'s ${actLabel} — any player may challenge this block.`;
        break;
      }

      case "CHOOSING_INFLUENCE_LOSS": {
        const victim = findPlayer(state, state.pendingLoss?.playerId);
        eyebrow = "Influence Exile";
        headline = `${victim?.name || "Player"} must exile an Influence`;
        sub = state.pendingLoss?.playerId === viewerId
          ? "Select one of your cards in the dialog to reveal permanently."
          : "Waiting for them to reveal a lost influence card…";
        break;
      }

      case "CHOOSING_EXCHANGE": {
        const exPlayer = findPlayer(state, state.pendingExchange?.playerId);
        eyebrow = "Ambassador Exchange";
        headline = `${exPlayer?.name || "Player"} consults the Court Deck`;
        sub = state.pendingExchange?.playerId === viewerId
          ? "Choose which cards to keep in the Ambassador dialog."
          : "Drawing 2 hidden cards and reshuffling…";
        break;
      }

      case "GAME_OVER": {
        const winner = findPlayer(state, state.winnerId);
        eyebrow = "Sovereign Crowned";
        headline = `${winner?.name || "Victory"} Claims the Sovereign Court!`;
        sub = `Concluded on Turn #${state.turnNumber} · Inspect final hands & Bot Minds telemetry.`;
        break;
      }

      default:
        headline = "Sovereign Court";
        break;
    }

    const activeTurnPlayer = findPlayer(state, state.currentTurnPlayerId);
    if (activeTurnPlayer && state.phase !== "GAME_OVER" && state.phase !== "DRAFT_2P") {
      const activeCrest = getAvatarCrest(activeTurnPlayer.avatarId);
      spotlight.style.borderTopColor = activeCrest.color;
      spotlight.style.borderTopWidth = "3px";
      spotEyebrow.style.color = activeCrest.bright;
    } else {
      spotlight.style.borderTopColor = "";
      spotlight.style.borderTopWidth = "";
      spotEyebrow.style.color = "";
    }

    spotEyebrow.textContent = eyebrow;
    spotHeadline.textContent = headline;
    spotSub.textContent = sub;

    // Inline Response Action Bar (Challenge / Block / Pass)
    responseBar.innerHTML = "";
    const canRespond =
      Boolean(moves.canChallenge) ||
      (Array.isArray(moves.canBlockWithRoles) && moves.canBlockWithRoles.length > 0) ||
      Boolean(moves.canPass);

    const viewerPassed =
      Boolean(viewerId) &&
      Boolean(pa) &&
      (((state.phase === "AWAITING_ACTION_RESPONSE" ||
        state.phase === "AWAITING_BLOCK") &&
        pa.passedPlayerIds?.includes(viewerId)) ||
        (state.phase === "AWAITING_BLOCK_CHALLENGE" &&
          pa.blockPassedPlayerIds?.includes(viewerId)));

    if (canRespond) {
      responseBar.classList.remove("is-hidden");

      if (moves.canChallenge) {
        const chalBtn = document.createElement("button");
        chalBtn.type = "button";
        chalBtn.className = "btn btn-crimson response-btn";
        chalBtn.textContent = "⚔ Challenge!";
        chalBtn.addEventListener("click", () => {
          soundFX.playClick();
          this.callbacks.onChallenge();
        });
        responseBar.appendChild(chalBtn);
      }

      for (const role of moves.canBlockWithRoles || []) {
        const isOwned = (moves.ownedLiveRoles || []).includes(role);
        const blockBtn = document.createElement("button");
        blockBtn.type = "button";
        blockBtn.className = "btn response-btn";
        const accent = ROLE_CATALOG[role]?.accent || "var(--gold-400)";
        blockBtn.style.borderColor = accent;

        const iconSpan = document.createElement("span");
        iconSpan.style.display = "inline-flex";
        iconSpan.style.color = ROLE_CATALOG[role]?.bright || "var(--gold-200)";
        iconSpan.innerHTML = getRoleEmblemSvg(role, 16);

        const lbl = document.createElement("span");
        lbl.textContent = `Block as ${role}`;

        const tag = document.createElement("span");
        tag.className = isOwned ? "truth-tag" : "bluff-tag";
        tag.textContent = isOwned ? "IN HAND" : "BLUFF";

        blockBtn.append(iconSpan, lbl, tag);
        blockBtn.addEventListener("click", () => {
          soundFX.playClick();
          this.callbacks.onBlock(role);
        });
        responseBar.appendChild(blockBtn);
      }

      if (moves.canPass) {
        const passBtn = document.createElement("button");
        passBtn.type = "button";
        passBtn.className = "btn btn-emerald response-btn";
        passBtn.textContent = "✓ Allow / Pass";
        passBtn.addEventListener("click", () => {
          soundFX.playClick();
          this.callbacks.onPass();
        });
        responseBar.appendChild(passBtn);
      }
    } else if (viewerPassed) {
      responseBar.classList.remove("is-hidden");
      const passedNote = document.createElement("span");
      passedNote.className = "pill pill-emerald";
      passedNote.textContent = "✓ You passed — waiting for remaining courtiers…";
      responseBar.appendChild(passedNote);
    } else {
      responseBar.classList.add("is-hidden");
    }
  }

  _renderLocalPlayerZone(state) {
    const viewer = findPlayer(state, state.viewerPlayerId);
    if (!viewer) return;

    const { localPlate, localHand } = this.refs;
    const isMyTurn =
      state.currentTurnPlayerId === viewer.id &&
      state.phase !== "GAME_OVER" &&
      state.phase !== "DRAFT_2P";

    localPlate.dataset.playerId = viewer.id;
    localPlate.classList.toggle("is-active-turn", isMyTurn);

    const crest = getAvatarCrest(viewer.avatarId);
    localPlate.style.setProperty("--seat-color", crest.color);
    localPlate.style.setProperty("--seat-bright", crest.bright);

    localPlate.innerHTML = "";

    const top = document.createElement("div");
    top.className = "local-plate__top";

    const crestEl = document.createElement("div");
    crestEl.className = "seat-crest";
    crestEl.style.width = "36px";
    crestEl.style.height = "36px";
    crestEl.style.setProperty("--crest-color", crest.color);
    crestEl.style.setProperty("--crest-bright", crest.bright);
    crestEl.style.setProperty("--crest-deep", crest.deep);
    crestEl.innerHTML = crest.sigilSvg;

    const nameBlock = document.createElement("div");
    nameBlock.style.minWidth = "0";

    const nameEl = document.createElement("div");
    nameEl.className = "local-plate__name";
    nameEl.textContent = viewer.name;

    const tagEl = document.createElement("div");
    tagEl.className = "local-plate__role-tag";
    tagEl.textContent = viewer.eliminated
      ? "Exiled from Court"
      : isMyTurn
      ? "Your Turn · Active"
      : crest.name;

    nameBlock.append(nameEl, tagEl);
    top.append(crestEl, nameBlock);

    const statsRow = document.createElement("div");
    statsRow.className = "local-plate__stats";

    const coinPill = document.createElement("span");
    coinPill.className = "coin-pill";
    if (!viewer.eliminated && viewer.coins >= 10) {
      coinPill.classList.add("is-coup-mandatory");
    } else if (!viewer.eliminated && viewer.coins >= 7) {
      coinPill.classList.add("is-coup-ready");
    }
    coinPill.innerHTML = `<span class="coin-pill__disc"></span><span>${viewer.coins}</span>`;

    const privacyBtn = document.createElement("button");
    privacyBtn.type = "button";
    privacyBtn.className = `hand-privacy-btn${this.hideHand ? " is-hidden-hand" : ""}`;
    privacyBtn.innerHTML = this.hideHand
      ? `${EYE_OPEN_SVG}<span>Show</span>`
      : `${EYE_OFF_SVG}<span>Hide</span>`;
    privacyBtn.title = this.hideHand
      ? "Reveal your cards on screen"
      : "Temporarily flip your hand face-down for privacy";
    privacyBtn.addEventListener("click", () => {
      soundFX.playCardFlip();
      this.hideHand = !this.hideHand;
      this._renderLocalPlayerZone(this.state);
    });

    statsRow.append(coinPill, privacyBtn);
    localPlate.append(top, statsRow);

    // Local Player's 2 Large 3D Collectible Cards (reused when unchanged to preserve tilt & flip!)
    const cards = viewer.cards || [];
    const sig = `${viewer.id}|${cards.map((c) => `${c.id}:${c.role || ""}:${c.revealed ? 1 : 0}`).join(",")}`;

    if (sig !== this.localHandSignature) {
      this.localHandSignature = sig;
      localHand.innerHTML = "";
      this.localHandCardNodes = [];

      for (const card of cards) {
        const isLiveHidden = !card.revealed && this.hideHand;
        const cardEl = createCoupCardElement({
          role: card.role || null,
          faceDown: !card.role || isLiveHidden,
          revealed: Boolean(card.revealed),
          eliminated: Boolean(card.revealed),
          size: "lg",
          interactiveTilt: true,
          cardId: card.id,
        });
        this.localHandCardNodes.push({ card, el: cardEl });
        localHand.appendChild(cardEl);
      }
    } else {
      // Smoothly flip existing DOM cards when Hide/Show Hand toggles!
      for (const entry of this.localHandCardNodes) {
        const shouldBeFaceDown =
          !entry.card.role || (!entry.card.revealed && this.hideHand);
        updateCoupCardState(entry.el, {
          faceDown: shouldBeFaceDown,
          revealed: Boolean(entry.card.revealed),
          eliminated: Boolean(entry.card.revealed),
        });
      }
    }
  }

  _renderActionDock(state) {
    const dock = this.refs.actionDock;
    dock.innerHTML = "";

    const viewer = findPlayer(state, state.viewerPlayerId);
    if (!viewer) return;

    if (viewer.eliminated) {
      const elimBox = document.createElement("div");
      elimBox.className = "action-dock__waiting";
      elimBox.textContent =
        "Your House has been exiled from the Court — observing the remaining contenders…";
      dock.appendChild(elimBox);
      return;
    }

    const moves = state.legalMoves || {};
    const canAct = Boolean(moves.canDeclareAction);
    const allowedSet = new Set(moves.allowedActions || []);
    const ownedRoles = new Set(moves.ownedLiveRoles || []);

    // Mandatory Coup Banner (10+ Coins)
    if (canAct && moves.mustCoup && !this.pendingTargetAction) {
      const mandBanner = document.createElement("div");
      mandBanner.className = "target-banner";
      mandBanner.innerHTML = `
        <span class="target-banner__label">⚔ 10+ Coins Held — You MUST launch a Coup!</span>
      `;
      dock.appendChild(mandBanner);
    }

    // Active Target Selection Banner
    if (this.pendingTargetAction && canAct) {
      const def = ACTION_CATALOG[this.pendingTargetAction];
      const targetIds = moves.validTargetIdsByAction?.[this.pendingTargetAction] || [];

      const banner = document.createElement("div");
      banner.className = "target-banner";

      const label = document.createElement("span");
      label.className = "target-banner__label";
      label.textContent = `Choose Target for ${def?.label || this.pendingTargetAction}:`;

      const pills = document.createElement("div");
      pills.className = "target-banner__pills";

      for (const tid of targetIds) {
        const target = findPlayer(state, tid);
        if (!target) continue;
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "target-pill";
        const nameSpan = document.createElement("span");
        nameSpan.textContent = target.name;
        const coinSpan = document.createElement("span");
        coinSpan.className = "target-pill__coins";
        coinSpan.textContent = `${target.coins}c · ${target.liveCardCount}♥`;
        pill.append(nameSpan, coinSpan);
        pill.addEventListener("click", () => {
          const action = this.pendingTargetAction;
          this.pendingTargetAction = null;
          soundFX.playClick();
          this.callbacks.onDeclareAction(action, target.id);
        });
        pills.appendChild(pill);
      }

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn btn-ghost btn-sm";
      cancelBtn.textContent = "Cancel";
      cancelBtn.addEventListener("click", () => {
        this.cancelTargeting();
      });
      pills.appendChild(cancelBtn);

      banner.append(label, pills);
      dock.appendChild(banner);
    }

    const buildActionButton = (actionType) => {
      const def = ACTION_CATALOG[actionType];
      const isAllowed = canAct && allowedSet.has(actionType);
      const isArmed = this.pendingTargetAction === actionType;
      const isMandatoryCoup = actionType === "coup" && canAct && moves.mustCoup;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "action-btn";
      btn.dataset.action = actionType;
      if (def.claimedRole) btn.dataset.role = def.claimedRole;
      if (isArmed) btn.classList.add("is-armed");
      if (isMandatoryCoup) btn.classList.add("is-mandatory");
      btn.disabled = !isAllowed;
      btn.title = def.description;

      const topRow = document.createElement("div");
      topRow.className = "action-btn__top";

      const COMPACT_ACTION_SUB = {
        income: "+1 Coin",
        foreign_aid: "+2 Coins",
        coup: "-7 · Exile",
        tax: "+3 Coins",
        assassinate: "-3 · Kill",
        steal: "Take 2",
        exchange: "Swap 2",
      };

      const titleWrap = document.createElement("div");
      titleWrap.className = "action-btn__title-wrap";

      const iconEl = document.createElement("span");
      iconEl.className = "action-btn__icon";
      iconEl.innerHTML = def.iconSvg;

      const nameEl = document.createElement("span");
      nameEl.className = "action-btn__name";
      nameEl.textContent = def.label;

      titleWrap.append(iconEl, nameEl);
      topRow.appendChild(titleWrap);

      if (actionType === "coup" && isMandatoryCoup) {
        const reqTag = document.createElement("span");
        reqTag.className = "badge badge-gold";
        reqTag.style.fontSize = "0.54rem";
        reqTag.style.padding = "1px 5px";
        reqTag.textContent = "MUST";
        topRow.appendChild(reqTag);
      }

      const bottomRow = document.createElement("div");
      bottomRow.className = "action-btn__bottom";

      const subEl = document.createElement("span");
      subEl.className = "action-btn__sub";
      subEl.textContent = COMPACT_ACTION_SUB[actionType] || def.shortLabel;
      bottomRow.appendChild(subEl);

      if (def.claimedRole) {
        const isOwned = ownedRoles.has(def.claimedRole);
        const tag = document.createElement("span");
        tag.className = isOwned ? "truth-tag" : "bluff-tag";
        tag.textContent = isOwned ? "IN HAND" : "BLUFF";
        bottomRow.appendChild(tag);
      }

      btn.append(topRow, bottomRow);

      btn.addEventListener("click", () => {
        if (!isAllowed) return;
        soundFX.playClick();
        if (def.requiresTarget) {
          this.pendingTargetAction =
            this.pendingTargetAction === actionType ? null : actionType;
          this._renderSeatsRing(this.state);
          this._renderActionDock(this.state);
        } else {
          this.pendingTargetAction = null;
          this.callbacks.onDeclareAction(actionType, null);
        }
      });

      return btn;
    };

    const rowGeneral = document.createElement("div");
    rowGeneral.className = "action-row action-row--general";
    for (const a of GENERAL_ACTIONS) {
      rowGeneral.appendChild(buildActionButton(a));
    }

    const rowChar = document.createElement("div");
    rowChar.className = "action-row action-row--character";
    for (const a of CHARACTER_ACTIONS) {
      rowChar.appendChild(buildActionButton(a));
    }

    dock.append(rowGeneral, rowChar);
  }

  /* ========================================================================
     Side Drawer Renderers (Chronicle, Ledger, Chat, Bot Minds)
     ======================================================================== */

  _renderDrawerTabs(state) {
    const { drawerTabs, tabBtns } = this.refs;
    const showLedger = Boolean(state.config.showCardTracker);
    const showMinds =
      state.config.playMode === "spectator" || state.phase === "GAME_OVER";

    tabBtns.ledger.classList.toggle("is-hidden", !showLedger);
    tabBtns.minds.classList.toggle("is-hidden", !showMinds);

    const visibleCount = 2 + (showLedger ? 1 : 0) + (showMinds ? 1 : 0);
    drawerTabs.style.gridTemplateColumns = `repeat(${visibleCount}, 1fr)`;

    if (
      (this.activeTab === "ledger" && !showLedger) ||
      (this.activeTab === "minds" && !showMinds)
    ) {
      this.setActiveTab("chronicle");
    }
  }

  _renderChronicle(state) {
    const pane = this.refs.chroniclePane;
    const events = state.events || [];

    const wasNearBottom =
      pane.scrollHeight - pane.scrollTop - pane.clientHeight < 64;

    let added = false;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (typeof ev.seq === "number" && ev.seq <= this.renderedEventSeq) {
        continue;
      }
      if (typeof ev.seq === "number") {
        this.renderedEventSeq = ev.seq;
      }

      // Skip pure FX-mirror coins_transferred lines when an adjacent action_resolved narrates the same payout
      if (
        ev.type === "coins_transferred" &&
        (ev.action === "income" ||
          ev.action === "foreign_aid" ||
          ev.action === "tax" ||
          ev.action === "steal")
      ) {
        const nextEv = events[i + 1];
        if (nextEv && nextEv.type === "action_resolved" && nextEv.action === ev.action) {
          continue;
        }
      }

      const item = document.createElement("div");
      const hl = ev.highlight || "neutral";
      item.className = `chronicle-item chronicle-item--${hl}`;

      const meta = document.createElement("div");
      meta.className = "chronicle-item__meta";
      const seqEl = document.createElement("span");
      seqEl.textContent = `#${ev.seq}`;
      const timeEl = document.createElement("span");
      timeEl.textContent = formatShortTime(ev.timestamp);
      meta.append(seqEl, timeEl);

      const textEl = document.createElement("div");
      textEl.textContent = ev.message;

      item.append(meta, textEl);
      pane.appendChild(item);
      added = true;
    }

    if (added && wasNearBottom) {
      pane.scrollTop = pane.scrollHeight;
    }
  }

  _renderLedger(state) {
    const pane = this.refs.ledgerPane;
    pane.innerHTML = "";

    if (!state.config.showCardTracker) {
      const note = document.createElement("div");
      note.className = "ledger-hidden-note";
      note.textContent = "Court Card Tracker is disabled in this match's rules.";
      pane.appendChild(note);
      return;
    }

    const counts = state.revealedRoleCounts || {};
    const viewer = findPlayer(state, state.viewerPlayerId);
    const heldByRole = {};
    if (viewer) {
      for (const c of viewer.cards || []) {
        if (!c.revealed && c.role) {
          heldByRole[c.role] = (heldByRole[c.role] || 0) + 1;
        }
      }
    }

    const list = document.createElement("div");
    list.className = "ledger-list";

    for (const role of ALL_ROLES) {
      const meta = ROLE_CATALOG[role];
      const revealed = Math.max(0, Math.min(3, counts[role] || 0));
      const unseen = 3 - revealed;
      const held = heldByRole[role] || 0;

      const row = document.createElement("div");
      row.className = "ledger-row";

      const left = document.createElement("div");
      left.className = "ledger-row__left";

      const emblem = document.createElement("div");
      emblem.className = "ledger-row__emblem";
      emblem.style.setProperty("--role-color", meta.accent);
      emblem.innerHTML = getRoleEmblemSvg(role, 16);

      const copy = document.createElement("div");
      const title = document.createElement("div");
      title.className = "ledger-row__title";
      title.textContent = meta.title;

      const sub = document.createElement("div");
      sub.className = "ledger-row__sub";
      sub.textContent =
        `${revealed}/3 Exiled · ${unseen} Unseen` +
        (held > 0 ? ` (You: ${held})` : "");

      copy.append(title, sub);
      left.append(emblem, copy);

      const pips = document.createElement("div");
      pips.className = "ledger-pips";
      pips.setAttribute("aria-label", `${revealed} of 3 ${role} revealed`);
      for (let i = 0; i < 3; i++) {
        const pip = document.createElement("span");
        pip.className = `ledger-pip${i < revealed ? " is-revealed" : ""}`;
        pips.appendChild(pip);
      }

      row.append(left, pips);
      list.appendChild(row);
    }

    pane.appendChild(list);
  }

  _buildChatNode(msg) {
    const el = document.createElement("div");
    el.className = "chat-msg";
    if (msg.isEmote) el.classList.add("chat-msg--emote");
    if (msg.isSystem) el.classList.add("chat-msg--system");

    if (!msg.isSystem) {
      const head = document.createElement("div");
      head.className = "chat-msg__head";
      const sender = document.createElement("span");
      sender.className = "chat-msg__sender";
      sender.textContent = msg.senderName || "Courtier";
      const time = document.createElement("span");
      time.className = "chat-msg__time";
      time.textContent = formatShortTime(msg.timestamp);
      head.append(sender, time);
      el.appendChild(head);
    }

    const body = document.createElement("div");
    body.textContent = msg.text;
    el.appendChild(body);
    return el;
  }

  _renderChatHistory(room) {
    const list = this.refs.chatMessages;
    const chat = room.chat || [];
    const wasNearBottom =
      list.scrollHeight - list.scrollTop - list.clientHeight < 64;

    let added = false;
    for (const msg of chat) {
      if (!msg?.id || this.renderedChatIds.has(msg.id)) continue;
      this.renderedChatIds.add(msg.id);
      list.appendChild(this._buildChatNode(msg));
      added = true;
    }

    if (added && wasNearBottom) {
      list.scrollTop = list.scrollHeight;
    }
  }

  _buildMindCard(t) {
    const card = document.createElement("div");
    card.className = "mind-card";

    const head = document.createElement("div");
    head.className = "mind-card__head";

    const botEl = document.createElement("span");
    botEl.className = "mind-card__bot";
    botEl.textContent = t.botName || "Bot";

    const diff = t.difficulty || "intermediate";
    const badge = document.createElement("span");
    badge.className = `bot-tier-badge bot-tier-badge--${diff}`;
    badge.textContent = diff === "intermediate" ? "MID" : diff.toUpperCase();

    head.append(botEl, badge);

    const confPct = Math.round(Math.max(0, Math.min(1, Number(t.confidence) || 0)) * 100);
    const decEl = document.createElement("div");
    decEl.className = "mind-card__decision";
    decEl.textContent = `${t.decision} · ${confPct}% conf`;

    const reasonEl = document.createElement("div");
    reasonEl.className = "mind-card__reason";
    reasonEl.textContent = t.reasoning || "";

    card.append(head, decEl, reasonEl);

    if (t.roleBeliefs && typeof t.roleBeliefs === "object") {
      const oppIds = Object.keys(t.roleBeliefs);
      if (oppIds.length > 0) {
        const beliefGrid = document.createElement("div");
        beliefGrid.className = "belief-grid";

        // Display up to 2 most relevant opponents per card to keep drawer scannable
        for (const oppId of oppIds.slice(0, 2)) {
          const beliefs = t.roleBeliefs[oppId];
          if (!beliefs || typeof beliefs !== "object") continue;

          const oppName = findPlayer(this.state, oppId)?.name || oppId;
          const targetHead = document.createElement("div");
          targetHead.className = "belief-target-name";
          targetHead.textContent = `Belief · ${oppName}`;
          beliefGrid.appendChild(targetHead);

          // Show top 3 most probable roles for this opponent
          const ranked = ALL_ROLES
            .map((r) => ({ role: r, prob: Math.max(0, Math.min(1, Number(beliefs[r]) || 0)) }))
            .sort((a, b) => b.prob - a.prob)
            .slice(0, 3);

          for (const item of ranked) {
            const pct = Math.round(item.prob * 100);
            const row = document.createElement("div");
            row.className = "belief-row";

            const rName = document.createElement("span");
            rName.textContent = item.role;

            const bar = document.createElement("div");
            bar.className = "belief-bar";
            const fill = document.createElement("div");
            fill.className = "belief-fill";
            fill.style.width = `${pct}%`;
            fill.style.setProperty(
              "--belief-color",
              ROLE_CATALOG[item.role]?.accent || "var(--gold-400)",
            );
            bar.appendChild(fill);

            const pctEl = document.createElement("span");
            pctEl.style.textAlign = "right";
            pctEl.textContent = `${pct}%`;

            row.append(rName, bar, pctEl);
            beliefGrid.appendChild(row);
          }
        }

        if (beliefGrid.childElementCount > 0) {
          card.appendChild(beliefGrid);
        }
      }
    }

    return card;
  }

  _renderBotMinds(state, room) {
    const pane = this.refs.mindsPane;
    const showMinds =
      state.config.playMode === "spectator" || state.phase === "GAME_OVER";
    if (!showMinds) return;

    const items = room.botTelemetry || [];
    if (items.length === this.lastTelemetryCount && pane.childElementCount > 0) {
      return;
    }
    this.lastTelemetryCount = items.length;
    pane.innerHTML = "";

    if (items.length === 0) {
      const note = document.createElement("div");
      note.className = "ledger-hidden-note";
      note.textContent = "Awaiting bot decisions and Bayesian belief updates…";
      pane.appendChild(note);
      return;
    }

    // Newest first
    for (let i = items.length - 1; i >= 0; i--) {
      pane.appendChild(this._buildMindCard(items[i]));
    }
  }
}

export default TableView;
