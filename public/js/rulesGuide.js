/**
 * COUP: SOVEREIGN COURT — Interactive Rules & Collector's Card Encyclopedia
 * Pure ES Module (zero external dependencies)
 */

import {
  ALL_ROLES,
  ROLE_CATALOG,
  ACTION_CATALOG,
  createCoupCardElement,
  getRoleEmblemSvg,
} from "./cardRenderer.js";
import { soundFX } from "./sound.js";

const COPIES_PER_ROLE = 3;

const MODAL_ID = "coup-rules-modal";

let activeBackdropEl = null;
let activeEscHandler = null;
let currentSelectedRole = "Duke";
let currentRevealedCounts = null;
let lastTriggerEl = null;

/**
 * Formats live or default deck copy counts for a role.
 * @param {string} role
 * @param {Record<string, number> | null | undefined} revealedRoleCounts
 */
function formatRoleDeckStatus(role, revealedRoleCounts) {
  if (revealedRoleCounts && typeof revealedRoleCounts[role] === "number") {
    const revealed = Math.max(0, Math.min(COPIES_PER_ROLE, revealedRoleCounts[role]));
    const unseen = COPIES_PER_ROLE - revealed;
    return {
      isLive: true,
      revealed,
      unseen,
      shortText: `${revealed}/${COPIES_PER_ROLE} Revealed`,
      fullText: `${revealed} of ${COPIES_PER_ROLE} Revealed · ${unseen} Unseen in Play/Deck`,
    };
  }
  return {
    isLive: false,
    revealed: 0,
    unseen: COPIES_PER_ROLE,
    shortText: `${COPIES_PER_ROLE} Copies in Deck`,
    fullText: `${COPIES_PER_ROLE} Copies in the 15-Card Court Deck`,
  };
}

/**
 * Builds the detailed collector's dossier panel for a selected character role.
 * @param {string} role
 * @param {Record<string, number> | null} revealedRoleCounts
 * @returns {HTMLElement}
 */
function buildRoleDetailPanel(role, revealedRoleCounts) {
  const meta = ROLE_CATALOG[role] || ROLE_CATALOG.Duke;
  const deckInfo = formatRoleDeckStatus(meta.role, revealedRoleCounts);

  const detail = document.createElement("div");
  detail.className = "gallery-detail";
  detail.dataset.role = meta.role;
  detail.style.setProperty("--detail-accent", meta.accent);

  const emblemWrap = document.createElement("div");
  emblemWrap.className = "gallery-detail__emblem";
  emblemWrap.innerHTML = getRoleEmblemSvg(meta.role, 30);

  const content = document.createElement("div");
  content.className = "gallery-detail__content";

  // Header row: Title + Epithet + Deck status badge
  const head = document.createElement("div");
  head.className = "gallery-detail__head";

  const titleGroup = document.createElement("div");
  const titleEl = document.createElement("h3");
  titleEl.className = "gallery-detail__title";
  titleEl.textContent = meta.title;

  const epithetEl = document.createElement("div");
  epithetEl.className = "gallery-detail__epithet";
  epithetEl.textContent = meta.epithet;
  titleGroup.append(titleEl, epithetEl);

  const deckBadge = document.createElement("span");
  deckBadge.className = deckInfo.isLive && deckInfo.revealed >= COPIES_PER_ROLE
    ? "badge badge-crimson"
    : "badge badge-gold";
  deckBadge.textContent = deckInfo.fullText;

  head.append(titleGroup, deckBadge);

  // Lore quote
  const loreEl = document.createElement("p");
  loreEl.className = "gallery-detail__lore";
  loreEl.textContent = `"${meta.lore}"`;

  // Action & Counter-Action boxes
  const abilities = document.createElement("div");
  abilities.className = "gallery-detail__abilities";

  const actionBox = document.createElement("div");
  actionBox.className = "ability-box";
  const actionLabel = document.createElement("div");
  actionLabel.className = "ability-box__label";
  actionLabel.textContent = "Turn Action";
  const actionText = document.createElement("div");
  actionText.className = "ability-box__text";
  actionText.textContent = meta.fullAction;
  actionBox.append(actionLabel, actionText);

  const blockBox = document.createElement("div");
  blockBox.className = "ability-box";
  const blockLabel = document.createElement("div");
  blockLabel.className = "ability-box__label";
  blockLabel.textContent = "Counter-Action (Block)";
  const blockText = document.createElement("div");
  blockText.className = "ability-box__text";
  blockText.textContent = meta.fullBlock;
  blockBox.append(blockLabel, blockText);

  abilities.append(actionBox, blockBox);

  // Strategic Bluffing Tip
  const tipEl = document.createElement("div");
  tipEl.className = "gallery-detail__tip";
  const tipPrefix = document.createElement("strong");
  tipPrefix.textContent = "Court Strategy & Bluffing Tip: ";
  const tipText = document.createTextNode(meta.bluffTip);
  tipEl.append(tipPrefix, tipText);

  content.append(head, loreEl, abilities, tipEl);
  detail.append(emblemWrap, content);

  return detail;
}

/**
 * Renders the interactive 5-card Collector's Gallery with full 3D pointer tilt and
 * clickable role dossier inspector into any container element (used inside the Rules Modal
 * and reusable directly from the Lobby).
 *
 * @param {HTMLElement} containerEl
 * @param {Record<string, number> | null} [revealedRoleCounts=null]
 * @param {{ initialRole?: string, showDetail?: boolean, size?: "md"|"lg"|"xl", onSelectRole?: (role: string) => void }} [options]
 */
export function renderCardGalleryGrid(
  containerEl,
  revealedRoleCounts = null,
  options = {},
) {
  if (!containerEl) return;
  containerEl.innerHTML = "";

  const size = options.size || "xl";
  const showDetail = options.showDetail !== false;
  let selectedRole =
    options.initialRole && ROLE_CATALOG[options.initialRole]
      ? options.initialRole
      : currentSelectedRole;

  const grid = document.createElement("div");
  grid.className = "gallery-grid";

  const detailHost = document.createElement("div");
  detailHost.className = "gallery-detail-host";

  /** @type {Map<string, HTMLElement>} */
  const cardNodes = new Map();

  const selectRole = (role, playAudio = false) => {
    selectedRole = role;
    currentSelectedRole = role;
    if (playAudio) soundFX.playClick();

    for (const [r, cardEl] of cardNodes.entries()) {
      const isActive = r === role;
      cardEl.classList.toggle("is-selected", isActive);
      cardEl.setAttribute("aria-pressed", String(isActive));
    }

    if (showDetail) {
      detailHost.innerHTML = "";
      detailHost.appendChild(buildRoleDetailPanel(role, revealedRoleCounts));
    }

    if (typeof options.onSelectRole === "function") {
      options.onSelectRole(role);
    }
  };

  for (const role of ALL_ROLES) {
    const slot = document.createElement("div");
    slot.className = "gallery-card-item";

    const cardEl = createCoupCardElement({
      role,
      size,
      selectable: true,
      selected: role === selectedRole,
      interactiveTilt: true,
      onClick: () => selectRole(role, true),
    });
    cardNodes.set(role, cardEl);

    const deckInfo = formatRoleDeckStatus(role, revealedRoleCounts);
    const pill = document.createElement("div");
    pill.className = "gallery-deck-pill";
    pill.textContent = deckInfo.shortText;
    if (deckInfo.isLive && deckInfo.revealed >= COPIES_PER_ROLE) {
      pill.style.borderColor = "rgba(248, 113, 113, 0.55)";
      pill.style.color = "#fecaca";
    }

    slot.append(cardEl, pill);
    grid.appendChild(slot);
  }

  containerEl.appendChild(grid);
  if (showDetail) {
    detailHost.appendChild(buildRoleDetailPanel(selectedRole, revealedRoleCounts));
    containerEl.appendChild(detailHost);
  }
}

/**
 * Builds Tab 2: Actions & Counter-Actions Reference Matrix + Coin Resolution Callouts.
 * @returns {HTMLElement}
 */
function buildActionsMatrixTab() {
  const panel = document.createElement("div");
  panel.className = "rules-panel";
  panel.dataset.rulesPanel = "actions";

  const tableWrap = document.createElement("div");
  tableWrap.className = "matrix-table-wrap";

  const rows = [
    {
      section: "General Actions (Always Available · No Role Claimed)",
    },
    {
      actionKey: "income",
      roleLabel: "Any Player",
      roleBadgeClass: "badge-muted",
      cost: "0 Coins",
      effect: "Take +1 Coin from the Treasury.",
      counter: "Cannot be blocked",
      challengeable: "No",
    },
    {
      actionKey: "foreign_aid",
      roleLabel: "Any Player",
      roleBadgeClass: "badge-muted",
      cost: "0 Coins",
      effect: "Take +2 Coins from the Treasury.",
      counter: "Blocked by Duke (anyone)",
      challengeable: "No",
    },
    {
      actionKey: "coup",
      roleLabel: "Mandatory at 10+",
      roleBadgeClass: "badge-crimson",
      cost: "7 Coins",
      effect: "Choose a player to immediately lose 1 Influence.",
      counter: "Unblockable",
      challengeable: "No",
    },
    {
      section: "Character Actions (Claim Role — Truthfully or as a Bluff)",
    },
    {
      actionKey: "tax",
      roleLabel: "Duke",
      roleBadgeClass: "badge-duke",
      cost: "0 Coins",
      effect: "Take +3 Coins from the Treasury.",
      counter: "Unblockable",
      challengeable: "Yes (anyone)",
    },
    {
      actionKey: "assassinate",
      roleLabel: "Assassin",
      roleBadgeClass: "badge-assassin",
      cost: "3 Coins",
      effect: "Pay 3 coins to force target player to lose 1 Influence.",
      counter: "Blocked by Contessa (target only)",
      challengeable: "Yes (anyone)",
    },
    {
      actionKey: "steal",
      roleLabel: "Captain",
      roleBadgeClass: "badge-captain",
      cost: "0 Coins",
      effect: "Steal up to 2 Coins from a target player.",
      counter: "Blocked by Captain or Ambassador (target only)",
      challengeable: "Yes (anyone)",
    },
    {
      actionKey: "exchange",
      roleLabel: "Ambassador",
      roleBadgeClass: "badge-ambassador",
      cost: "0 Coins",
      effect: "Draw 2 cards from Court Deck; return 2 cards & shuffle.",
      counter: "Unblockable",
      challengeable: "Yes (anyone)",
    },
  ];

  const table = document.createElement("table");
  table.className = "matrix-table";

  const thead = document.createElement("thead");
  thead.innerHTML = `
    <tr>
      <th>Action</th>
      <th>Claimed Role</th>
      <th>Cost</th>
      <th>Effect</th>
      <th>Counter-Action</th>
      <th>Challengeable</th>
    </tr>
  `;

  const tbody = document.createElement("tbody");

  for (const row of rows) {
    const tr = document.createElement("tr");
    if (row.section) {
      tr.className = "matrix-section-row";
      const td = document.createElement("td");
      td.colSpan = 6;
      td.textContent = row.section;
      tr.appendChild(td);
      tbody.appendChild(tr);
      continue;
    }

    const def = ACTION_CATALOG[row.actionKey];

    const tdAction = document.createElement("td");
    const actionCell = document.createElement("div");
    actionCell.className = "matrix-action-cell";
    const iconSpan = document.createElement("span");
    iconSpan.style.color = def?.accent || "var(--gold-300)";
    iconSpan.innerHTML = def?.iconSvg || "";
    const labelSpan = document.createElement("span");
    labelSpan.textContent = def?.label || row.actionKey;
    actionCell.append(iconSpan, labelSpan);
    tdAction.appendChild(actionCell);

    const tdRole = document.createElement("td");
    const roleBadge = document.createElement("span");
    roleBadge.className = `badge ${row.roleBadgeClass}`;
    roleBadge.textContent = row.roleLabel;
    tdRole.appendChild(roleBadge);

    const tdCost = document.createElement("td");
    tdCost.style.fontFamily = "var(--font-mono)";
    tdCost.textContent = row.cost;

    const tdEffect = document.createElement("td");
    tdEffect.textContent = row.effect;

    const tdCounter = document.createElement("td");
    tdCounter.textContent = row.counter;

    const tdChal = document.createElement("td");
    const chalBadge = document.createElement("span");
    chalBadge.className = row.challengeable.startsWith("Yes")
      ? "badge badge-gold"
      : "badge badge-muted";
    chalBadge.textContent = row.challengeable;
    tdChal.appendChild(chalBadge);

    tr.append(tdAction, tdRole, tdCost, tdEffect, tdCounter, tdChal);
    tbody.appendChild(tr);
  }

  table.append(thead, tbody);
  tableWrap.appendChild(table);

  // Critical Coin & Resolution Rules Strip
  const notesGrid = document.createElement("div");
  notesGrid.className = "rule-cards-grid";

  notesGrid.innerHTML = `
    <div class="rule-card rule-card--crimson">
      <div class="rule-card__eyebrow">Coin Cap Rule</div>
      <div class="rule-card__title">Mandatory Coup at 10+ Coins</div>
      <p class="rule-card__body">
        If you begin your turn holding <strong>10 or more coins</strong>, you
        <strong>must</strong> launch a <strong>Coup</strong> (7 coins). All other actions lock automatically until you spend down.
      </p>
    </div>
    <div class="rule-card rule-card--gold">
      <div class="rule-card__eyebrow">Assassination Escrow Rule</div>
      <div class="rule-card__title">Blocked = Lost · Bluff Caught = Refunded</div>
      <p class="rule-card__body">
        The 3 coins are escrowed when you declare Assassinate. If your target successfully
        <strong>blocks with Contessa</strong>, those 3 coins remain <strong>lost</strong>.
        If you are <strong>challenged &amp; caught bluffing</strong>, the 3 coins are <strong>refunded</strong> (while you lose 1 influence).
      </p>
    </div>
    <div class="rule-card rule-card--emerald">
      <div class="rule-card__eyebrow">Challenge Resolution</div>
      <div class="rule-card__title">Proving a Role Swaps Your Card</div>
      <p class="rule-card__body">
        If challenged and you actually hold the claimed card, you reveal it as proof,
        <strong>shuffle it back into the Court Deck</strong>, and draw a fresh hidden replacement. The challenger loses 1 influence!
      </p>
    </div>
  `;

  panel.append(tableWrap, notesGrid);
  return panel;
}

/**
 * Builds Tab 3: Who Can Block vs. Challenge?, Official 2P Variant & Bot Intelligence Tiers.
 * @returns {HTMLElement}
 */
function buildBlockingAndModesTab() {
  const panel = document.createElement("div");
  panel.className = "rules-panel";
  panel.dataset.rulesPanel = "rules";

  const distinctionGrid = document.createElement("div");
  distinctionGrid.className = "rule-cards-grid";
  distinctionGrid.innerHTML = `
    <div class="rule-card rule-card--gold">
      <div class="rule-card__eyebrow">Blocking Foreign Aid</div>
      <div class="rule-card__title">ANY Player May Block (Duke)</div>
      <p class="rule-card__body">
        When a player requests <strong>Foreign Aid (+2 coins)</strong>, <strong>any</strong>
        other active player at the table may claim <strong>Duke</strong> to block it —
        truthfully or as a bluff. That Duke block can then itself be challenged by anyone!
      </p>
    </div>
    <div class="rule-card rule-card--cobalt">
      <div class="rule-card__eyebrow">Blocking Targeted Attacks</div>
      <div class="rule-card__title">ONLY the Target May Block</div>
      <p class="rule-card__body">
        Only the targeted player may declare a block against <strong>Steal</strong>
        (claiming <strong>Captain</strong> or <strong>Ambassador</strong>) or against
        <strong>Assassinate</strong> (claiming <strong>Contessa</strong>). Bystanders cannot block for someone else.
      </p>
    </div>
    <div class="rule-card rule-card--crimson">
      <div class="rule-card__eyebrow">Calling a Bluff</div>
      <div class="rule-card__title">ANY Player May Challenge</div>
      <p class="rule-card__body">
        <strong>Any active player</strong> at the table may challenge <strong>any</strong>
        character action (Tax, Steal, Assassinate, Exchange) OR <strong>any</strong>
        character block — even when they are not the target! Beware <strong>Assassination Double-Jeopardy</strong>:
        losing a challenge costs 1 influence AND the assassination still resolves.
      </p>
    </div>
  `;

  const modesGrid = document.createElement("div");
  modesGrid.className = "rule-cards-grid rule-cards-grid--two";
  modesGrid.innerHTML = `
    <div class="rule-card rule-card--emerald">
      <div class="rule-card__eyebrow">Duel Ruleset (2 Players)</div>
      <div class="rule-card__title">Standard vs. Official 2-Player Draft</div>
      <p class="rule-card__body">
        <strong>Standard 2P:</strong> Both players start with 2 random cards from the 15-card Court Deck and 2 coins each.<br/><br/>
        <strong>Official 2P Variant:</strong> Each player secretly drafts <strong>1 card from a full set of all 5 unique roles</strong>,
        then receives <strong>1 random card</strong> from the remaining 5-card Court Deck. To balance first-move tempo,
        <strong>Player 1 starts with 1 coin</strong> while Player 2 starts with 2 coins.
      </p>
    </div>
    <div class="rule-card rule-card--duke">
      <div class="rule-card__eyebrow">Court AI Personalities</div>
      <div class="rule-card__title">Three Bot Difficulty Tiers</div>
      <div class="bot-tier-list">
        <div class="bot-tier-item">
          <span class="bot-tier-badge bot-tier-badge--easy">Easy</span>
          <span><strong>Novice:</strong> Mostly truthful play, occasional impulsive bluffs, rarely counts revealed cards.</span>
        </div>
        <div class="bot-tier-item">
          <span class="bot-tier-badge bot-tier-badge--intermediate">Mid</span>
          <span><strong>Courtier:</strong> Tracks public revealed cards, bluffs Duke/Contessa strategically, targets coin leaders.</span>
        </div>
        <div class="bot-tier-item">
          <span class="bot-tier-badge bot-tier-badge--expert">Expert</span>
          <span><strong>Sovereign:</strong> Full Bayesian belief tracker across all seats, exploits impossible 3-of-3 claims, leverages double-jeopardy assassinations &amp; endgame card deduction.</span>
        </div>
      </div>
    </div>
  `;

  panel.append(distinctionGrid, modesGrid);
  return panel;
}

/**
 * Closes the Rules & Card Encyclopedia modal if currently open.
 */
export function closeRulesModal() {
  if (activeEscHandler) {
    document.removeEventListener("keydown", activeEscHandler);
    activeEscHandler = null;
  }
  if (activeBackdropEl) {
    activeBackdropEl.remove();
    activeBackdropEl = null;
  }
  if (lastTriggerEl && typeof lastTriggerEl.focus === "function" && lastTriggerEl.isConnected) {
    lastTriggerEl.focus();
  }
  lastTriggerEl = null;
}

/**
 * Refreshes live revealed deck counts if the Rules Modal is currently open.
 * @param {Record<string, number> | null} revealedRoleCounts
 */
export function updateRulesModalCounts(revealedRoleCounts = null) {
  currentRevealedCounts = revealedRoleCounts;
  if (!activeBackdropEl) return;
  const galleryHost = activeBackdropEl.querySelector("[data-rules-gallery-host]");
  if (galleryHost) {
    renderCardGalleryGrid(galleryHost, revealedRoleCounts, {
      initialRole: currentSelectedRole,
    });
  }
}

/**
 * Opens the interactive Rules & Collector's Card Encyclopedia modal.
 *
 * @param {Record<string, number> | null} [revealedRoleCounts=null] - Live revealed role counts in match (or null in lobby)
 * @param {"gallery" | "actions" | "rules"} [initialTab="gallery"]
 * @param {string | null} [focusRole=null] - Optional role to pre-select in Card Gallery
 */
export function openRulesModal(
  revealedRoleCounts = null,
  initialTab = "gallery",
  focusRole = null,
) {
  if (typeof document === "undefined") return;

  lastTriggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  closeRulesModal();

  currentRevealedCounts = revealedRoleCounts;
  if (focusRole && ROLE_CATALOG[focusRole]) {
    currentSelectedRole = focusRole;
  }

  soundFX.playClick();

  const backdrop = document.createElement("div");
  backdrop.id = MODAL_ID;
  backdrop.className = "modal-backdrop rules-modal";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "rules-modal-title");

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) {
      soundFX.playClick();
      closeRulesModal();
    }
  });

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog modal-dialog--xl";

  // Header
  const header = document.createElement("div");
  header.className = "modal-header";

  const titleWrap = document.createElement("div");
  titleWrap.className = "modal-title-wrap";

  const eyebrow = document.createElement("div");
  eyebrow.className = "modal-eyebrow";
  eyebrow.textContent = "Sovereign Court Codex";

  const title = document.createElement("h2");
  title.id = "rules-modal-title";
  title.className = "modal-title";
  title.textContent = "Rules & Collector's Card Gallery";

  const subtitle = document.createElement("p");
  subtitle.className = "modal-subtitle";
  subtitle.textContent =
    "Inspect all five influence portraits, counter-action rulings, and tactical coin thresholds.";

  titleWrap.append(eyebrow, title, subtitle);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "modal-close";
  closeBtn.setAttribute("aria-label", "Close rules guide");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => {
    soundFX.playClick();
    closeRulesModal();
  });

  header.append(titleWrap, closeBtn);

  // Tab Strip
  const tabDefs = [
    { id: "gallery", label: "Character Card Gallery" },
    { id: "actions", label: "Actions & Counter-Actions" },
    { id: "rules", label: "Blocking, Challenging & Modes" },
  ];

  const tabBar = document.createElement("div");
  tabBar.className = "rules-tabs";
  tabBar.setAttribute("role", "tablist");

  const body = document.createElement("div");
  body.className = "modal-body";

  // Panel 1: Character Card Gallery
  const galleryPanel = document.createElement("div");
  galleryPanel.className = "rules-panel";
  galleryPanel.dataset.rulesPanel = "gallery";

  const galleryHost = document.createElement("div");
  galleryHost.dataset.rulesGalleryHost = "1";
  renderCardGalleryGrid(galleryHost, revealedRoleCounts, {
    initialRole: currentSelectedRole,
  });
  galleryPanel.appendChild(galleryHost);

  // Panel 2 & 3
  const actionsPanel = buildActionsMatrixTab();
  const rulesPanel = buildBlockingAndModesTab();

  const panels = new Map([
    ["gallery", galleryPanel],
    ["actions", actionsPanel],
    ["rules", rulesPanel],
  ]);

  /** @type {Map<string, HTMLButtonElement>} */
  const tabButtons = new Map();

  const activateTab = (tabId, playAudio = false) => {
    const resolved = panels.has(tabId) ? tabId : "gallery";
    if (playAudio) soundFX.playClick();

    for (const [id, btn] of tabButtons.entries()) {
      const isActive = id === resolved;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    }

    for (const [id, panelEl] of panels.entries()) {
      panelEl.classList.toggle("is-active", id === resolved);
    }

    body.scrollTop = 0;
  };

  for (const t of tabDefs) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "rules-tab";
    btn.setAttribute("role", "tab");
    btn.textContent = t.label;
    btn.addEventListener("click", () => activateTab(t.id, true));
    tabButtons.set(t.id, btn);
    tabBar.appendChild(btn);
  }

  body.append(galleryPanel, actionsPanel, rulesPanel);

  // Footer
  const footer = document.createElement("div");
  footer.className = "modal-footer";

  const doneBtn = document.createElement("button");
  doneBtn.type = "button";
  doneBtn.className = "btn btn-gold";
  doneBtn.textContent = "Return to Court";
  doneBtn.addEventListener("click", () => {
    soundFX.playClick();
    closeRulesModal();
  });
  footer.appendChild(doneBtn);

  dialog.append(header, tabBar, body, footer);
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  activeBackdropEl = backdrop;
  activateTab(initialTab, false);

  activeEscHandler = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeRulesModal();
    }
  };
  document.addEventListener("keydown", activeEscHandler);
  closeBtn.focus();
}

export default {
  openRulesModal,
  closeRulesModal,
  renderCardGalleryGrid,
  updateRulesModalCounts,
};
