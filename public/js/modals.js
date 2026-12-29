/**
 * COUP: SOVEREIGN COURT — Interactive Game Modals, Victory Debrief & Pass-and-Play Curtain
 * Pure ES Module (zero external dependencies)
 */

import {
  ROLE_CATALOG,
  createCoupCardElement,
  getAvatarCrest,
  updateCoupCardState,
} from "./cardRenderer.js";
import { createDebriefCareerCard } from "./accounts.js";
import { soundFX } from "./sound.js";

const CROWN_SVG = `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M3 17.5L4.8 8.5L9.2 12.2L12 6L14.8 12.2L19.2 8.5L21 17.5H3Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>
  <path d="M4.2 20H19.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <circle cx="12" cy="4.2" r="1.2" fill="currentColor"/>
  <circle cx="4.5" cy="7" r="1" fill="currentColor"/>
  <circle cx="19.5" cy="7" r="1" fill="currentColor"/>
</svg>`;

const TROPHY_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4.5H16.5V9.5C16.5 12.3 14.5 14.5 12 14.5C9.5 14.5 7.5 12.3 7.5 9.5V4.5Z" fill="currentColor" fill-opacity="0.2"/><path d="M7.5 6.5H4.5V8.8C4.5 10.6 5.8 11.8 7.5 12"/><path d="M16.5 6.5H19.5V8.8C19.5 10.6 18.2 11.8 16.5 12"/><path d="M12 14.5V18.5M8.5 19.5H15.5"/></svg>`;

let activeModalSignature = null;
let activeCurtainSignature = null;

function findPlayerName(state, playerId, fallback = "A courtier") {
  if (!state || !playerId) return fallback;
  const found = state.players?.find((p) => p.id === playerId);
  return found ? found.name : fallback;
}

function describeInfluenceLossReason(state) {
  const loss = state?.pendingLoss;
  if (!loss) {
    return "Select one of your face-down influence cards to reveal and exile permanently.";
  }
  const causer = findPlayerName(state, loss.causedByPlayerId, "An opponent");
  switch (loss.reason) {
    case "coup":
      return `${causer} launched an unblockable Coup against you! Choose which influence to exile permanently.`;
    case "assassinate":
      return `${causer}'s Assassination struck home! Choose which influence to exile permanently.`;
    case "failed_action_bluff":
      return `${causer} challenged and exposed your bluff! Choose which influence to exile.`;
    case "failed_action_challenge":
      return `Your challenge failed — ${causer} proved their role! Choose which influence to exile.`;
    case "failed_block_bluff":
      return `${causer} exposed your block bluff! Choose which influence to exile.`;
    case "failed_block_challenge":
      return `Your block challenge failed — ${causer} proved their defense! Choose which influence to exile.`;
    default:
      return "Choose one of your remaining influence cards to reveal and exile permanently.";
  }
}

/**
 * Clears all game modals from `#modal-root`.
 * @param {HTMLElement | null} container
 */
export function clearModalRoot(container) {
  activeModalSignature = null;
  if (container) {
    container.innerHTML = "";
  }
}

/**
 * Clears the Pass-and-Play privacy curtain from `#curtain-root`.
 * @param {HTMLElement | null} container
 */
export function clearPrivacyCurtain(container) {
  activeCurtainSignature = null;
  if (container) {
    container.innerHTML = "";
  }
}

/**
 * Renders the Influence Loss selection modal (when viewer has 2 live cards and must exile 1).
 *
 * @param {HTMLElement} container
 * @param {object} state - PublicGameState
 * @param {string} viewerPlayerId
 * @param {(cardId: string) => void} onSelectCard
 */
export function renderInfluenceLossModal(container, state, viewerPlayerId, onSelectCard) {
  if (!container || !state) return;
  const viewer = state.players.find((p) => p.id === viewerPlayerId);
  const liveCards = (viewer?.cards || []).filter((c) => !c.revealed && c.role);
  if (liveCards.length === 0) {
    clearModalRoot(container);
    return;
  }

  let selectedCardId = null;
  let submitted = false;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop loss-modal";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "loss-modal-title");

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";

  // Header
  const header = document.createElement("div");
  header.className = "modal-header";
  const titleWrap = document.createElement("div");
  titleWrap.className = "modal-title-wrap";

  const eyebrow = document.createElement("div");
  eyebrow.className = "modal-eyebrow";
  eyebrow.textContent = "Influence Exile Required";

  const title = document.createElement("h2");
  title.id = "loss-modal-title";
  title.className = "modal-title";
  title.textContent = "Choose an Influence to Lose";

  const subtitle = document.createElement("p");
  subtitle.className = "modal-subtitle";
  subtitle.textContent = describeInfluenceLossReason(state);

  titleWrap.append(eyebrow, title, subtitle);
  header.appendChild(titleWrap);

  // Body
  const body = document.createElement("div");
  body.className = "modal-body";

  const stage = document.createElement("div");
  stage.className = "modal-card-stage";

  /** @type {Array<{ id: string, cardEl: HTMLElement, badgeEl: HTMLElement }>} */
  const entries = [];

  const confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = "btn btn-crimson btn-lg";
  confirmBtn.textContent = "Exile Selected Influence";
  confirmBtn.disabled = true;

  const updateSelectionUI = () => {
    for (const entry of entries) {
      const isSelected = entry.id === selectedCardId;
      updateCoupCardState(entry.cardEl, { selected: isSelected });
      entry.badgeEl.className = isSelected
        ? "exchange-badge badge-crimson"
        : "exchange-badge";
      entry.badgeEl.textContent = isSelected ? "✕ Exile This Card" : "Click to Select";
    }
    confirmBtn.disabled = !selectedCardId || submitted;
  };

  for (const card of liveCards) {
    const slot = document.createElement("div");
    slot.className = "exchange-card-slot";

    const cardEl = createCoupCardElement({
      role: card.role,
      size: "md",
      selectable: true,
      selected: false,
      interactiveTilt: true,
      cardId: card.id,
      onClick: () => {
        if (submitted) return;
        soundFX.playClick();
        selectedCardId = selectedCardId === card.id ? null : card.id;
        updateSelectionUI();
      },
    });

    const badgeEl = document.createElement("span");
    badgeEl.className = "exchange-badge";
    badgeEl.textContent = "Click to Select";

    entries.push({ id: card.id, cardEl, badgeEl });
    slot.append(cardEl, badgeEl);
    stage.appendChild(slot);
  }

  body.appendChild(stage);

  // Footer
  const footer = document.createElement("div");
  footer.className = "modal-footer";

  confirmBtn.addEventListener("click", () => {
    if (!selectedCardId || submitted) return;
    submitted = true;
    confirmBtn.disabled = true;
    confirmBtn.textContent = "Exiling…";
    soundFX.playClick();
    onSelectCard(selectedCardId);
  });

  footer.appendChild(confirmBtn);
  dialog.append(header, body, footer);
  backdrop.appendChild(dialog);

  container.innerHTML = "";
  container.appendChild(backdrop);
}

/**
 * Renders the Ambassador Exchange selection modal (pick `keepCount` cards from 3 or 4 options).
 *
 * @param {HTMLElement} container
 * @param {object} state - PublicGameState
 * @param {string} viewerPlayerId
 * @param {(keepCardIds: string[]) => void} onConfirmKeep
 */
export function renderExchangeModal(container, state, viewerPlayerId, onConfirmKeep) {
  if (!container || !state?.pendingExchange) return;
  const { keepCount, options } = state.pendingExchange;
  if (!Array.isArray(options) || options.length === 0) {
    clearModalRoot(container);
    return;
  }

  /** @type {string[]} */
  const selectedIds = [];
  let submitted = false;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "exchange-modal-title");

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog modal-dialog--wide";

  // Header
  const header = document.createElement("div");
  header.className = "modal-header";
  const titleWrap = document.createElement("div");
  titleWrap.className = "modal-title-wrap";

  const eyebrow = document.createElement("div");
  eyebrow.className = "modal-eyebrow";
  eyebrow.textContent = "Ambassador Decree · Court Deck Exchange";

  const title = document.createElement("h2");
  title.id = "exchange-modal-title";
  title.className = "modal-title";
  title.textContent = `Choose ${keepCount} Influence${keepCount === 1 ? "" : "s"} to Keep`;

  const subtitle = document.createElement("p");
  subtitle.className = "modal-subtitle";
  subtitle.textContent =
    `Select ${keepCount} card${keepCount === 1 ? "" : "s"} to hold in your hand. The remaining ${options.length - keepCount} will be shuffled secretly back into the Court Deck.`;

  titleWrap.append(eyebrow, title, subtitle);
  header.appendChild(titleWrap);

  // Body
  const body = document.createElement("div");
  body.className = "modal-body";

  const stage = document.createElement("div");
  stage.className = "modal-card-stage";

  const countPill = document.createElement("span");
  countPill.className = "pill pill-gold";

  const confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = "btn btn-gold btn-lg";
  confirmBtn.textContent = "Confirm Exchange";
  confirmBtn.disabled = true;

  /** @type {Array<{ id: string, cardEl: HTMLElement, badgeEl: HTMLElement }>} */
  const entries = [];

  const updateSelectionUI = () => {
    for (const entry of entries) {
      const isKept = selectedIds.includes(entry.id);
      updateCoupCardState(entry.cardEl, { selected: isKept });
      entry.badgeEl.className = isKept ? "exchange-badge is-keep" : "exchange-badge";
      entry.badgeEl.textContent = isKept ? "✓ KEEP IN HAND" : "↩ RETURN TO DECK";
    }
    countPill.textContent = `${selectedIds.length} / ${keepCount} Kept`;
    confirmBtn.disabled = selectedIds.length !== keepCount || submitted;
  };

  for (const card of options) {
    const slot = document.createElement("div");
    slot.className = "exchange-card-slot";

    const cardEl = createCoupCardElement({
      role: card.role,
      size: "md",
      selectable: true,
      selected: false,
      interactiveTilt: true,
      cardId: card.id,
      onClick: () => {
        if (submitted) return;
        soundFX.playClick();
        const existingIdx = selectedIds.indexOf(card.id);
        if (existingIdx >= 0) {
          selectedIds.splice(existingIdx, 1);
        } else {
          if (selectedIds.length >= keepCount) {
            selectedIds.shift();
          }
          selectedIds.push(card.id);
        }
        updateSelectionUI();
      },
    });

    const badgeEl = document.createElement("span");
    badgeEl.className = "exchange-badge";
    badgeEl.textContent = "↩ RETURN TO DECK";

    entries.push({ id: card.id, cardEl, badgeEl });
    slot.append(cardEl, badgeEl);
    stage.appendChild(slot);
  }

  updateSelectionUI();
  body.appendChild(stage);

  // Footer
  const footer = document.createElement("div");
  footer.className = "modal-footer";

  confirmBtn.addEventListener("click", () => {
    if (selectedIds.length !== keepCount || submitted) return;
    submitted = true;
    confirmBtn.disabled = true;
    confirmBtn.textContent = "Exchanging…";
    soundFX.playCardFlip();
    onConfirmKeep([...selectedIds]);
  });

  footer.append(countPill, confirmBtn);
  dialog.append(header, body, footer);
  backdrop.appendChild(dialog);

  container.innerHTML = "";
  container.appendChild(backdrop);
}

/**
 * Renders the Official 2-Player Variant starting draft modal (pick 1 of 5 unique roles).
 *
 * @param {HTMLElement} container
 * @param {object} state - PublicGameState
 * @param {string} viewerPlayerId
 * @param {(cardId: string) => void} onPickCard
 */
export function renderDraft2PModal(container, state, viewerPlayerId, onPickCard) {
  if (!container || !state?.draft2p?.myOptions) return;
  const options = state.draft2p.myOptions;
  if (!Array.isArray(options) || options.length === 0) {
    clearModalRoot(container);
    return;
  }

  let selectedCardId = null;
  let submitted = false;

  const viewer = state.players.find((p) => p.id === viewerPlayerId);
  const isFirstPlayer = viewer && viewer.seatIndex === 0;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "draft-modal-title");

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog modal-dialog--xl";

  // Header
  const header = document.createElement("div");
  header.className = "modal-header";
  const titleWrap = document.createElement("div");
  titleWrap.className = "modal-title-wrap";

  const eyebrow = document.createElement("div");
  eyebrow.className = "modal-eyebrow";
  eyebrow.textContent = "Official 2-Player Duel Variant";

  const title = document.createElement("h2");
  title.id = "draft-modal-title";
  title.className = "modal-title";
  title.textContent = "Secretly Draft Your Starting Influence";

  const subtitle = document.createElement("p");
  subtitle.className = "modal-subtitle";
  subtitle.textContent =
    `Choose 1 of the 5 unique Court roles. Your 2nd card will be dealt secretly from the 5-card Court Deck. ` +
    (isFirstPlayer
      ? "You move first and begin with 1 coin; your opponent begins with 2 coins."
      : "Player 1 begins with 1 coin; you begin with 2 coins.");

  titleWrap.append(eyebrow, title, subtitle);
  header.appendChild(titleWrap);

  // Body
  const body = document.createElement("div");
  body.className = "modal-body";

  const fan = document.createElement("div");
  fan.className = "draft-fan";

  const confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = "btn btn-gold btn-lg";
  confirmBtn.textContent = "Lock In Starting Influence";
  confirmBtn.disabled = true;

  /** @type {Array<{ id: string, role: string, cardEl: HTMLElement, badgeEl: HTMLElement }>} */
  const entries = [];

  const updateSelectionUI = () => {
    for (const entry of entries) {
      const isSelected = entry.id === selectedCardId;
      updateCoupCardState(entry.cardEl, { selected: isSelected });
      entry.badgeEl.className = isSelected ? "exchange-badge is-keep" : "exchange-badge";
      entry.badgeEl.textContent = isSelected ? "✓ STARTING CARD" : "Select";
    }
    confirmBtn.disabled = !selectedCardId || submitted;
  };

  for (const card of options) {
    const slot = document.createElement("div");
    slot.className = "exchange-card-slot";

    const cardEl = createCoupCardElement({
      role: card.role,
      size: "md",
      selectable: true,
      selected: false,
      interactiveTilt: true,
      cardId: card.id,
      onClick: () => {
        if (submitted) return;
        soundFX.playClick();
        selectedCardId = card.id;
        updateSelectionUI();
      },
    });

    const badgeEl = document.createElement("span");
    badgeEl.className = "exchange-badge";
    badgeEl.textContent = "Select";

    entries.push({ id: card.id, role: card.role, cardEl, badgeEl });
    slot.append(cardEl, badgeEl);
    fan.appendChild(slot);
  }

  body.appendChild(fan);

  // Footer
  const footer = document.createElement("div");
  footer.className = "modal-footer";

  confirmBtn.addEventListener("click", () => {
    if (!selectedCardId || submitted) return;
    submitted = true;
    confirmBtn.disabled = true;
    confirmBtn.textContent = "Locking In…";
    soundFX.playCardDeal();
    onPickCard(selectedCardId);
  });

  footer.appendChild(confirmBtn);
  dialog.append(header, body, footer);
  backdrop.appendChild(dialog);

  container.innerHTML = "";
  container.appendChild(backdrop);
}

/**
 * Renders the celebratory Victory & Full Match Debrief Modal.
 *
 * Supports both `(root, state, room, options)` and legacy
 * `(root, state, isHost, onRematch, onLobby, options)` call signatures.
 *
 * @param {HTMLElement} container
 * @param {object} state - PublicGameState
 * @param {object | boolean} roomOrIsHost - RoomSnapshot or boolean isHost
 * @param {object | (() => void)} [optionsOrOnRematch]
 * @param {() => void} [legacyOnLobby]
 * @param {object} [legacyOptions]
 */
export function renderVictoryModal(
  container,
  state,
  roomOrIsHost,
  optionsOrOnRematch = {},
  legacyOnLobby = undefined,
  legacyOptions = undefined,
) {
  if (!container || !state) return;

  let isHost = false;
  let onRematch = null;
  let onLobby = null;
  let options = {};

  if (typeof roomOrIsHost === "object" && roomOrIsHost !== null) {
    isHost = roomOrIsHost.hostClientId === roomOrIsHost.yourClientId;
    options =
      optionsOrOnRematch && typeof optionsOrOnRematch === "object"
        ? optionsOrOnRematch
        : {};
    onRematch = options.onRematch || null;
    onLobby = options.onReturnToLobby || options.onLobby || null;
  } else {
    isHost = Boolean(roomOrIsHost);
    onRematch = typeof optionsOrOnRematch === "function" ? optionsOrOnRematch : null;
    onLobby = typeof legacyOnLobby === "function" ? legacyOnLobby : null;
    options = legacyOptions && typeof legacyOptions === "object" ? legacyOptions : {};
  }

  const matchProgressDeltas = Array.isArray(options.matchProgressDeltas)
    ? options.matchProgressDeltas
    : [];
  const currentAccount = options.currentAccount ?? null;
  const onOpenAuth = typeof options.onOpenAuth === "function" ? options.onOpenAuth : null;
  const onOpenProfile =
    typeof options.onOpenProfile === "function" ? options.onOpenProfile : null;
  const onOpenLeaderboard =
    typeof options.onOpenLeaderboard === "function" ? options.onOpenLeaderboard : null;
  const onInspectAccount =
    typeof options.onInspectAccount === "function" ? options.onInspectAccount : null;

  const winner = state.players.find((p) => p.id === state.winnerId) || state.players[0];

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "victory-modal-title");

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog modal-dialog--wide";

  // Header
  const header = document.createElement("div");
  header.className = "modal-header";
  const titleWrap = document.createElement("div");
  titleWrap.className = "modal-title-wrap";
  const eyebrow = document.createElement("div");
  eyebrow.className = "modal-eyebrow";
  eyebrow.textContent = "Court Decree · Match Concluded";
  const title = document.createElement("h2");
  title.id = "victory-modal-title";
  title.className = "modal-title";
  title.textContent = "Sovereign Court Debrief";
  titleWrap.append(eyebrow, title);
  header.appendChild(titleWrap);

  if (typeof options.onInspect === "function") {
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "modal-close";
    closeBtn.setAttribute("aria-label", "Inspect final table");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => {
      soundFX.playClick();
      options.onInspect();
    });
    header.appendChild(closeBtn);
  }

  // Body
  const body = document.createElement("div");
  body.className = "modal-body";

  // Hero celebration
  const hero = document.createElement("div");
  hero.className = "victory-hero";

  const crown = document.createElement("div");
  crown.className = "victory-crown";
  crown.innerHTML = CROWN_SVG;

  const heroEyebrow = document.createElement("div");
  heroEyebrow.className = "modal-eyebrow";
  heroEyebrow.textContent = "Sovereign of the Court";

  const winnerNameEl = document.createElement("div");
  winnerNameEl.className = "victory-winner-name";
  winnerNameEl.textContent = winner ? winner.name : "Victory";

  const heroSub = document.createElement("p");
  heroSub.className = "modal-subtitle";
  if (winner) {
    const infLabel = winner.liveCardCount === 1 ? "influence" : "influences";
    heroSub.textContent =
      `Seized the throne on Turn ${state.turnNumber} with ${winner.coins} coin${winner.coins === 1 ? "" : "s"} and ${winner.liveCardCount} ${infLabel} remaining.`;
  }

  hero.append(crown, heroEyebrow, winnerNameEl, heroSub);
  body.appendChild(hero);

  // Career Progression Card(s) OR Guest Sign-Up Invite Strip
  if (matchProgressDeltas.length > 0) {
    const isPassAndPlay = state.config?.playMode === "pass_and_play";
    let deltasToShow = [];

    if (isPassAndPlay) {
      const sorted = [...matchProgressDeltas].sort((a, b) => {
        const aIsMe = currentAccount?.id && a.accountId === currentAccount.id ? 0 : 1;
        const bIsMe = currentAccount?.id && b.accountId === currentAccount.id ? 0 : 1;
        if (aIsMe !== bIsMe) return aIsMe - bIsMe;
        if (Boolean(a.won) !== Boolean(b.won)) return a.won ? -1 : 1;
        return (Number(b.xpEarned) || 0) - (Number(a.xpEarned) || 0);
      });
      deltasToShow = sorted.slice(0, 4);
    } else {
      const ownDelta = currentAccount?.id
        ? matchProgressDeltas.find((d) => d.accountId === currentAccount.id)
        : null;
      const viewerDelta =
        !ownDelta && state.viewerPlayerId
          ? matchProgressDeltas.find((d) => d.playerId === state.viewerPlayerId)
          : null;
      const chosen = ownDelta || viewerDelta || matchProgressDeltas[0];
      if (chosen) deltasToShow = [chosen];
    }

    for (const delta of deltasToShow) {
      const careerCard = createDebriefCareerCard(delta);
      const isOwnDelta = Boolean(currentAccount?.id && delta.accountId === currentAccount.id);
      const clickTarget = careerCard.querySelector(".debrief-xp-row__left");
      if (clickTarget && (isOwnDelta ? onOpenProfile : onInspectAccount)) {
        clickTarget.style.cursor = "pointer";
        clickTarget.title = isOwnDelta
          ? "Open your full Career Dossier"
          : `Inspect @${delta.username}'s Career Dossier`;
        clickTarget.addEventListener("click", () => {
          soundFX.playClick();
          if (isOwnDelta && onOpenProfile) {
            onOpenProfile();
          } else if (onInspectAccount && (delta.username || delta.accountId)) {
            onInspectAccount(delta.username || delta.accountId);
          }
        });
      }
      body.appendChild(careerCard);
    }
  } else if (!currentAccount && state.config?.playMode !== "spectator") {
    const inviteStrip = document.createElement("div");
    inviteStrip.className = "debrief-account-invite";
    inviteStrip.style.display = "flex";
    inviteStrip.style.alignItems = "center";
    inviteStrip.style.justifyContent = "space-between";
    inviteStrip.style.flexWrap = "wrap";
    inviteStrip.style.gap = "12px";
    inviteStrip.style.marginBottom = "18px";
    inviteStrip.style.padding = "12px 16px";
    inviteStrip.style.borderRadius = "var(--radius-lg)";
    inviteStrip.style.background =
      "linear-gradient(145deg, rgba(212, 175, 55, 0.14) 0%, rgba(12, 17, 26, 0.92) 100%)";
    inviteStrip.style.border = "1px solid rgba(243, 217, 139, 0.42)";
    inviteStrip.style.boxShadow =
      "0 6px 20px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 248, 224, 0.14)";

    const inviteText = document.createElement("span");
    inviteText.style.fontSize = "0.84rem";
    inviteText.style.color = "var(--gold-100)";
    inviteText.style.fontWeight = "500";
    inviteText.textContent = "Want to save your Win %, Bluff % & Rank progression?";

    const createBtn = document.createElement("button");
    createBtn.type = "button";
    createBtn.className = "btn btn-gold btn-sm";
    createBtn.textContent = "Create Free Account";
    createBtn.addEventListener("click", () => {
      soundFX.playClick();
      onOpenAuth?.("register");
    });

    inviteStrip.append(inviteText, createBtn);
    body.appendChild(inviteStrip);
  }

  // Debrief Stats Table
  const tableWrap = document.createElement("div");
  tableWrap.className = "debrief-table-wrap";

  const table = document.createElement("table");
  table.className = "debrief-table";

  const thead = document.createElement("thead");
  thead.innerHTML = `
    <tr>
      <th>Player</th>
      <th>Status</th>
      <th>Final Hand</th>
      <th>Bluff %</th>
      <th>Bluff Win</th>
      <th>Challenges</th>
      <th>Exiles</th>
      <th>Coins</th>
    </tr>
  `;

  const tbody = document.createElement("tbody");

  const sortedPlayers = [...state.players].sort((a, b) => {
    if (a.id === state.winnerId) return -1;
    if (b.id === state.winnerId) return 1;
    const elimDiff = (b.stats?.eliminationsScored || 0) - (a.stats?.eliminationsScored || 0);
    if (elimDiff !== 0) return elimDiff;
    return a.seatIndex - b.seatIndex;
  });

  for (const player of sortedPlayers) {
    const tr = document.createElement("tr");
    const isWinner = player.id === state.winnerId;
    if (isWinner) tr.className = "is-winner";

    // Player column (with subtle @username if linked)
    const tdName = document.createElement("td");
    const nameWrap = document.createElement("span");
    nameWrap.style.display = "inline-flex";
    nameWrap.style.alignItems = "center";
    nameWrap.style.gap = "8px";
    const crest = getAvatarCrest(player.avatarId);
    const crestDot = document.createElement("span");
    crestDot.className = "seat-crest";
    crestDot.style.width = "24px";
    crestDot.style.height = "24px";
    crestDot.style.setProperty("--crest-color", crest.color);
    crestDot.style.setProperty("--crest-bright", crest.bright);
    crestDot.style.setProperty("--crest-deep", crest.deep);
    crestDot.innerHTML = crest.sigilSvg;

    const identityStack = document.createElement("span");
    identityStack.style.display = "inline-flex";
    identityStack.style.flexDirection = "column";
    identityStack.style.lineHeight = "1.2";

    const nameText = document.createElement("span");
    nameText.textContent = player.name;
    identityStack.appendChild(nameText);

    if (player.accountUsername) {
      const isMe = Boolean(currentAccount?.id && player.accountId === currentAccount.id);
      const handleEl = document.createElement(
        isMe ? (onOpenProfile ? "button" : "span") : onInspectAccount ? "button" : "span",
      );
      if (handleEl.tagName === "BUTTON") {
        handleEl.type = "button";
        handleEl.style.background = "none";
        handleEl.style.border = "none";
        handleEl.style.padding = "0";
        handleEl.style.textAlign = "left";
        handleEl.style.cursor = "pointer";
        handleEl.title = isMe
          ? "Open your Career Dossier"
          : `Inspect @${player.accountUsername}'s Career Dossier`;
        handleEl.addEventListener("click", () => {
          soundFX.playClick();
          if (isMe && onOpenProfile) onOpenProfile();
          else if (onInspectAccount) onInspectAccount(player.accountUsername);
        });
      }
      handleEl.style.fontFamily = "var(--font-mono)";
      handleEl.style.fontSize = "0.66rem";
      handleEl.style.color = "var(--gold-300)";
      handleEl.style.opacity = "0.86";
      handleEl.textContent = `@${player.accountUsername}`;
      identityStack.appendChild(handleEl);
    }

    nameWrap.append(crestDot, identityStack);

    if (player.kind === "bot" && player.botDifficulty) {
      const botPill = document.createElement("span");
      botPill.className = `bot-tier-badge bot-tier-badge--${player.botDifficulty}`;
      botPill.textContent =
        player.botDifficulty === "intermediate" ? "MID" : player.botDifficulty.toUpperCase();
      nameWrap.appendChild(botPill);
    }
    tdName.appendChild(nameWrap);

    // Status column
    const tdStatus = document.createElement("td");
    const statusBadge = document.createElement("span");
    statusBadge.className = isWinner ? "badge badge-gold" : "badge badge-crimson";
    statusBadge.textContent = isWinner ? "Sovereign" : "Exiled";
    tdStatus.appendChild(statusBadge);

    // Final Hand column
    const tdCards = document.createElement("td");
    const cardRow = document.createElement("span");
    cardRow.style.display = "inline-flex";
    cardRow.style.gap = "5px";
    for (const c of player.cards || []) {
      const role = c.role || "Unknown";
      const badge = document.createElement("span");
      badge.className = ROLE_CATALOG[role]
        ? `badge badge-${role.toLowerCase()}`
        : "badge badge-muted";
      badge.textContent = role;
      if (c.revealed) {
        badge.style.opacity = "0.55";
        badge.style.textDecoration = "line-through";
      }
      cardRow.appendChild(badge);
    }
    tdCards.appendChild(cardRow);

    // Stats columns
    const st = player.stats || {};
    const roleClaimsMade = Number(st.roleClaimsMade) || 0;
    const bluffsAttempted = Number(st.bluffsAttempted) || 0;
    const bluffsSucceeded = Number(st.bluffsSucceeded) || 0;
    const challengesMade = Number(st.challengesMade) || 0;
    const challengesWon = Number(st.challengesWon) || 0;

    const tdBluffPct = document.createElement("td");
    tdBluffPct.style.fontFamily = "var(--font-mono)";
    tdBluffPct.textContent =
      roleClaimsMade > 0
        ? `${Math.round((bluffsAttempted / roleClaimsMade) * 100)}%`
        : "0%";
    tdBluffPct.title = `${bluffsAttempted}/${roleClaimsMade} claims`;

    const tdBluffWin = document.createElement("td");
    tdBluffWin.style.fontFamily = "var(--font-mono)";
    tdBluffWin.textContent = `${bluffsSucceeded}/${bluffsAttempted}`;

    const tdChallenges = document.createElement("td");
    tdChallenges.style.fontFamily = "var(--font-mono)";
    tdChallenges.textContent = `${challengesWon}/${challengesMade}`;

    const tdElims = document.createElement("td");
    tdElims.style.fontFamily = "var(--font-mono)";
    tdElims.textContent = String(st.eliminationsScored || 0);

    const tdCoins = document.createElement("td");
    tdCoins.style.fontFamily = "var(--font-mono)";
    tdCoins.textContent = String(st.coinsEarned || 0);

    tr.append(
      tdName,
      tdStatus,
      tdCards,
      tdBluffPct,
      tdBluffWin,
      tdChallenges,
      tdElims,
      tdCoins,
    );
    tbody.appendChild(tr);
  }

  table.append(thead, tbody);
  tableWrap.appendChild(table);
  body.appendChild(tableWrap);

  // Footer
  const footer = document.createElement("div");
  footer.className = "modal-footer";
  footer.style.justifyContent = "space-between";
  footer.style.flexWrap = "wrap";

  const leftActions = document.createElement("div");
  leftActions.style.display = "flex";
  leftActions.style.flexWrap = "wrap";
  leftActions.style.gap = "8px";

  if (typeof options.onInspect === "function") {
    const inspectBtn = document.createElement("button");
    inspectBtn.type = "button";
    inspectBtn.className = "btn btn-ghost";
    inspectBtn.textContent = "Inspect Board & Bot Minds";
    inspectBtn.addEventListener("click", () => {
      soundFX.playClick();
      options.onInspect();
    });
    leftActions.appendChild(inspectBtn);
  }

  if (onOpenLeaderboard) {
    const lbBtn = document.createElement("button");
    lbBtn.type = "button";
    lbBtn.className = "btn btn-ghost";
    lbBtn.innerHTML = `${TROPHY_SVG}<span>Leaderboard</span>`;
    lbBtn.addEventListener("click", () => {
      soundFX.playClick();
      onOpenLeaderboard();
    });
    leftActions.appendChild(lbBtn);
  }

  const rightActions = document.createElement("div");
  rightActions.style.display = "flex";
  rightActions.style.alignItems = "center";
  rightActions.style.gap = "10px";

  if (isHost) {
    const lobbyBtn = document.createElement("button");
    lobbyBtn.type = "button";
    lobbyBtn.className = "btn btn-ghost";
    lobbyBtn.textContent = "Return to Lobby";
    lobbyBtn.addEventListener("click", () => {
      soundFX.playClick();
      onLobby?.();
    });

    const rematchBtn = document.createElement("button");
    rematchBtn.type = "button";
    rematchBtn.className = "btn btn-gold btn-lg";
    rematchBtn.textContent = "Play Again (Rematch)";
    rematchBtn.addEventListener("click", () => {
      soundFX.playClick();
      onRematch?.();
    });

    rightActions.append(lobbyBtn, rematchBtn);
  } else {
    const waitNote = document.createElement("span");
    waitNote.className = "pill pill-gold";
    waitNote.textContent = "Waiting for Host to rematch or return to lobby…";
    rightActions.appendChild(waitNote);

    if (typeof options.onLeave === "function") {
      const leaveBtn = document.createElement("button");
      leaveBtn.type = "button";
      leaveBtn.className = "btn btn-ghost";
      leaveBtn.textContent = "Leave Room";
      leaveBtn.addEventListener("click", () => {
        soundFX.playClick();
        options.onLeave();
      });
      rightActions.appendChild(leaveBtn);
    }
  }

  footer.append(leftActions, rightActions);
  dialog.append(header, body, footer);
  backdrop.appendChild(dialog);

  container.innerHTML = "";
  container.appendChild(backdrop);
}

/**
 * Renders the full-screen Velvet Obsidian Privacy Curtain for Pass-and-Play mode.
 *
 * @param {HTMLElement} container
 * @param {object} nextPlayer - PublicPlayerState
 * @param {string} reasonText
 * @param {() => void} onReveal
 */
export function renderPrivacyCurtain(container, nextPlayer, reasonText, onReveal) {
  if (!container || !nextPlayer) return;
  const sig = `${nextPlayer.id}|${nextPlayer.name}|${nextPlayer.avatarId}|${reasonText}`;
  if (activeCurtainSignature === sig && container.childElementCount > 0) {
    return;
  }
  activeCurtainSignature = sig;

  const crest = getAvatarCrest(nextPlayer.avatarId);

  const curtain = document.createElement("div");
  curtain.className = "privacy-curtain";
  curtain.setAttribute("role", "dialog");
  curtain.setAttribute("aria-modal", "true");
  curtain.setAttribute("aria-label", `Pass the device to ${nextPlayer.name}`);

  const card = document.createElement("div");
  card.className = "privacy-curtain__card";

  const crestWrap = document.createElement("div");
  crestWrap.className = "privacy-curtain__crest";
  crestWrap.style.setProperty("--crest-color", crest.color);
  crestWrap.style.setProperty("--crest-bright", crest.bright);
  crestWrap.style.setProperty("--crest-deep", crest.deep);
  crestWrap.innerHTML = crest.sigilSvg;

  const eyebrow = document.createElement("div");
  eyebrow.className = "modal-eyebrow";
  eyebrow.textContent = `Pass & Play · ${crest.name}`;

  const title = document.createElement("h2");
  title.className = "privacy-curtain__title";
  title.textContent = `Pass the Device to ${nextPlayer.name}`;

  const desc = document.createElement("p");
  desc.className = "privacy-curtain__desc";
  desc.textContent = reasonText || "Ensure other players look away before revealing your cards.";

  const revealBtn = document.createElement("button");
  revealBtn.type = "button";
  revealBtn.className = "btn btn-gold btn-lg btn-block";
  revealBtn.textContent = `I am ${nextPlayer.name} — Reveal My Hand`;
  revealBtn.addEventListener("click", () => {
    soundFX.playCardFlip();
    activeCurtainSignature = null;
    container.innerHTML = "";
    onReveal();
  });

  card.append(crestWrap, eyebrow, title, desc, revealBtn);
  curtain.appendChild(card);

  container.innerHTML = "";
  container.appendChild(curtain);
  revealBtn.focus();
}

/**
 * Renders the Lobby "Join Existing Room" modal dialog.
 *
 * @param {HTMLElement} container
 * @param {{ defaultName?: string, initialCode?: string }} defaults
 * @param {(roomCode: string, playerName: string) => void} onSubmit
 * @param {() => void} onCancel
 */
export function renderJoinRoomModal(container, defaults, onSubmit, onCancel) {
  if (!container) return;
  activeModalSignature = "join-room-modal";

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "join-modal-title");

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) {
      soundFX.playClick();
      clearModalRoot(container);
      onCancel();
    }
  });

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog modal-dialog--sm";

  const header = document.createElement("div");
  header.className = "modal-header";
  const titleWrap = document.createElement("div");
  titleWrap.className = "modal-title-wrap";
  const eyebrow = document.createElement("div");
  eyebrow.className = "modal-eyebrow";
  eyebrow.textContent = "Online Court Entry";
  const title = document.createElement("h2");
  title.id = "join-modal-title";
  title.className = "modal-title";
  title.textContent = "Join Existing Room";
  titleWrap.append(eyebrow, title);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "modal-close";
  closeBtn.setAttribute("aria-label", "Cancel joining room");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => {
    soundFX.playClick();
    clearModalRoot(container);
    onCancel();
  });
  header.append(titleWrap, closeBtn);

  const body = document.createElement("div");
  body.className = "modal-body";

  const form = document.createElement("form");
  form.className = "join-form";

  const codeGroup = document.createElement("div");
  codeGroup.className = "field-group";
  const codeLabel = document.createElement("label");
  codeLabel.className = "field-label";
  codeLabel.htmlFor = "join-room-code-input";
  codeLabel.textContent = "4-Character Room Code";
  const codeInput = document.createElement("input");
  codeInput.id = "join-room-code-input";
  codeInput.type = "text";
  codeInput.className = "field-input field-input--code";
  codeInput.placeholder = "VEX4";
  codeInput.maxLength = 10;
  codeInput.autocomplete = "off";
  codeInput.required = true;
  codeInput.value = (defaults?.initialCode || "").toUpperCase();
  codeGroup.append(codeLabel, codeInput);

  const nameGroup = document.createElement("div");
  nameGroup.className = "field-group";
  const nameLabel = document.createElement("label");
  nameLabel.className = "field-label";
  nameLabel.htmlFor = "join-player-name-input";
  nameLabel.textContent = "Your Court Name";
  const nameInput = document.createElement("input");
  nameInput.id = "join-player-name-input";
  nameInput.type = "text";
  nameInput.className = "field-input";
  nameInput.placeholder = "Challenger";
  nameInput.maxLength = 24;
  nameInput.value = defaults?.defaultName || "";
  nameGroup.append(nameLabel, nameInput);

  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.className = "btn btn-gold btn-lg btn-block";
  submitBtn.textContent = "Enter Sovereign Room";

  form.append(codeGroup, nameGroup, submitBtn);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const rawCode = codeInput.value.trim().toUpperCase();
    if (!rawCode) {
      codeInput.focus();
      return;
    }
    const cleanName = nameInput.value.trim() || "Challenger";
    soundFX.playClick();
    clearModalRoot(container);
    onSubmit(rawCode, cleanName);
  });

  body.appendChild(form);
  dialog.append(header, body);
  backdrop.appendChild(dialog);

  container.innerHTML = "";
  container.appendChild(backdrop);

  if (!codeInput.value) {
    codeInput.focus();
  } else {
    nameInput.focus();
    nameInput.select();
  }
}

/**
 * Synchronizes active in-game modals cleanly without tearing down selection state
 * during background updates (timer ticks, bot passes, chat updates).
 *
 * @param {HTMLElement} container
 * @param {object | null} state - PublicGameState
 * @param {object | null} room - RoomSnapshot
 * @param {object} callbacks
 */
export function syncGameModals(container, state, room, callbacks) {
  if (!container) return;
  if (!state || !room || !room.inGame) {
    if (activeModalSignature !== "join-room-modal") {
      clearModalRoot(container);
    }
    return;
  }

  const isHost = room.hostClientId === room.yourClientId;
  const viewerId = state.viewerPlayerId;

  // 1. Victory Debrief Modal
  if (state.phase === "GAME_OVER") {
    if (callbacks.victoryMinimized) {
      clearModalRoot(container);
      return;
    }
    const matchProgressDeltas = Array.isArray(callbacks.matchProgressDeltas)
      ? callbacks.matchProgressDeltas
      : [];
    const deltaSig = matchProgressDeltas
      .map(
        (d) =>
          `${d.accountId || ""}:${d.xpEarned || 0}:${d.newLevel || 0}:${d.newlyUnlockedAchievements?.length || 0}`,
      )
      .join(",");
    const accSig = callbacks.currentAccount?.id || "guest";
    const sig = `GAME_OVER:${state.matchId}:${state.winnerId}:${isHost ? 1 : 0}:${accSig}:${deltaSig}`;
    if (activeModalSignature === sig) return;
    activeModalSignature = sig;
    renderVictoryModal(container, state, room, {
      onRematch: callbacks.onRematch,
      onReturnToLobby: callbacks.onReturnToLobby,
      onInspect: callbacks.onInspectBoard,
      onLeave: callbacks.onLeaveRoom,
      matchProgressDeltas,
      currentAccount: callbacks.currentAccount ?? null,
      onOpenAuth: callbacks.onOpenAuth,
      onOpenProfile: callbacks.onOpenProfile,
      onOpenLeaderboard: callbacks.onOpenLeaderboard,
      onInspectAccount: callbacks.onInspectAccount,
    });
    return;
  }

  // 2. Influence Loss Modal
  if (
    state.phase === "CHOOSING_INFLUENCE_LOSS" &&
    state.legalMoves?.canChooseInfluenceLoss &&
    viewerId
  ) {
    const viewer = state.players.find((p) => p.id === viewerId);
    const liveIds = (viewer?.cards || [])
      .filter((c) => !c.revealed)
      .map((c) => c.id)
      .join(",");
    const sig = `LOSS:${state.matchId}:${state.turnNumber}:${viewerId}:${state.pendingLoss?.reason}:${liveIds}`;
    if (activeModalSignature === sig) return;
    activeModalSignature = sig;
    renderInfluenceLossModal(container, state, viewerId, callbacks.onChooseInfluenceLoss);
    return;
  }

  // 3. Ambassador Exchange Modal
  if (
    state.phase === "CHOOSING_EXCHANGE" &&
    state.legalMoves?.canChooseExchange &&
    viewerId &&
    state.pendingExchange?.options
  ) {
    const optIds = state.pendingExchange.options.map((c) => c.id).join(",");
    const sig = `EXCHANGE:${state.matchId}:${state.turnNumber}:${viewerId}:${state.pendingExchange.keepCount}:${optIds}`;
    if (activeModalSignature === sig) return;
    activeModalSignature = sig;
    renderExchangeModal(container, state, viewerId, callbacks.onChooseExchange);
    return;
  }

  // 4. Official 2P Draft Modal
  if (
    state.phase === "DRAFT_2P" &&
    state.legalMoves?.canDraftPick &&
    viewerId &&
    state.draft2p?.myOptions
  ) {
    const optIds = state.draft2p.myOptions.map((c) => c.id).join(",");
    const sig = `DRAFT2P:${state.matchId}:${viewerId}:${optIds}`;
    if (activeModalSignature === sig) return;
    activeModalSignature = sig;
    renderDraft2PModal(container, state, viewerId, callbacks.onDraftPick);
    return;
  }

  // No active game modal needed
  clearModalRoot(container);
}
