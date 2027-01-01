/**
 * DARBAR (दरबार) — Lively Color-Coded Grand Oval Royal-Court Table
 */

import {
  ACTION_CATALOG,
  ALL_ROLES,
  CORE_ROLES,
  ROLE_CATALOG,
  createCardElement,
  getCarpetMandalaSvg,
  getCoinSvg,
  getPlayerColor,
  getRoleEmblemSvg,
} from "./cardRenderer.js";
import { escapeHtml } from "./animations.js";
import { renderActionPickerModal } from "./modals.js";
import { openRulesModal } from "./rulesGuide.js";
import { sound } from "./sound.js";

const PHASE_LABEL = {
  AWAITING_ACTION: "Declare Action",
  AWAITING_ACTION_RESPONSE: "Chunauti Window",
  AWAITING_BLOCK: "Block Window",
  AWAITING_BLOCK_CHALLENGE: "Block Chunauti",
  LOOT_TABLE_RESPONSE: "Table Loot Escape",
  MAARKAAT_RESPONSE: "MaarKaat Purge",
  MAARKAAT_CHALLENGE_DECISION: "Vetal Challenge",
  BALIDHAAN_ESCAPE: "Balidhaan Escape",
  CHOOSING_INFLUENCE_LOSS: "Exile Influence",
  CHOOSING_EXCHANGE: "Adal-Badal",
  GAME_OVER: "Match Complete",
};

const ACTION_ORDER = [
  "kamaai",
  "qarz",
  "tax",
  "chori",
  "loot_single",
  "loot_table",
  "adal_badal",
  "vadh",
  "maarkaat",
  "hathya",
  "balidhaan",
];

function findPlayer(state, id) {
  return state.players.find((p) => p.id === id) || null;
}

function isTimedResponsePhase(phase) {
  return (
    phase === "AWAITING_ACTION_RESPONSE" ||
    phase === "AWAITING_BLOCK" ||
    phase === "AWAITING_BLOCK_CHALLENGE" ||
    phase === "LOOT_TABLE_RESPONSE" ||
    phase === "MAARKAAT_RESPONSE" ||
    phase === "MAARKAAT_CHALLENGE_DECISION" ||
    phase === "BALIDHAAN_ESCAPE"
  );
}

function styledName(state, id) {
  const p = findPlayer(state, id);
  if (!p) return "Court";
  const c = getPlayerColor(p.seatIndex);
  return `<strong style="color:${c.hex};">${escapeHtml(p.name)}</strong>`;
}

function buildStatusText(state) {
  const pa = state.pendingAction;
  switch (state.phase) {
    case "AWAITING_ACTION":
      return `Turn ${state.turnNumber} · ${styledName(state, state.currentTurnPlayerId)} to act`;
    case "AWAITING_ACTION_RESPONSE":
      return pa
        ? `${styledName(state, pa.actorId)} · <strong>${escapeHtml(ACTION_CATALOG[pa.type]?.label || pa.type)}</strong>${pa.targetId ? ` → ${styledName(state, pa.targetId)}` : ""}${pa.purgedRole ? ` (${escapeHtml(pa.purgedRole)})` : ""}`
        : "Awaiting response…";
    case "AWAITING_BLOCK":
      return pa
        ? `Block ${escapeHtml(ACTION_CATALOG[pa.type]?.label || pa.type)} by ${styledName(state, pa.actorId)}?`
        : "Block window open.";
    case "AWAITING_BLOCK_CHALLENGE":
      return pa
        ? `${styledName(state, pa.blockerId)} · <strong>${pa.blockRoleCount === 2 ? `2× ${pa.blockRole}` : pa.blockRole}</strong> Block`
        : "Block challenge open.";
    case "LOOT_TABLE_RESPONSE":
      return pa
        ? `Table Loot · ${styledName(state, pa.queuePlayerIds[pa.queueIndex])}`
        : "Table Loot resolving.";
    case "MAARKAAT_RESPONSE":
      return pa
        ? `Purge ${escapeHtml(pa.purgedRole)} · ${styledName(state, pa.queuePlayerIds[pa.queueIndex])}`
        : "MaarKaat resolving.";
    case "MAARKAAT_CHALLENGE_DECISION":
      return pa
        ? `${styledName(state, pa.maarkaatDefenderId)} claims no ${escapeHtml(pa.purgedRole)}`
        : "Vetal challenge open.";
    case "BALIDHAAN_ESCAPE":
      return pa
        ? `Balidhaan · ${styledName(state, pa.queuePlayerIds[pa.queueIndex])} (5c escape?)`
        : "Balidhaan resolving.";
    case "CHOOSING_INFLUENCE_LOSS":
      return `${styledName(state, state.pendingLoss?.playerId)} exiling Influence`;
    case "CHOOSING_EXCHANGE":
      return `${styledName(state, state.pendingExchange?.playerId)} swapping cards`;
    case "GAME_OVER":
      return `${styledName(state, state.winnerId)} · <em>"Hoon main Samrat."</em>`;
    default:
      return "Darbar in progress.";
  }
}

export class TableView {
  constructor(callbacks) {
    this.cb = callbacks;
    this.drawerTab = "log";
  }

  render(container, { room, state }) {
    container.innerHTML = "";
    const shell = document.createElement("div");
    shell.className = "table-shell";

    const viewer = state.viewerPlayerId ? findPlayer(state, state.viewerPlayerId) : null;
    const isSpectator = room.config.playMode === "spectator";
    const timerSec = room.config.responseTimerSec || 0;
    const activeTurnId = this._highlightPlayerId(state);
    const activePlayer = activeTurnId ? findPlayer(state, activeTurnId) : null;
    const activeGlow = activePlayer ? getPlayerColor(activePlayer.seatIndex).hex : "#f5b942";

    // TOP HUD
    const hud = document.createElement("header");
    hud.className = "table-hud";
    hud.innerHTML = `
      <div class="table-hud__group">
        <img class="brand-logo-img brand-logo-img--sm" src="/assets/logo/darbar-wordmark-mirudhula.svg?v=1" alt="DARBAR" />
        <span class="brand-mark__deva">दरबार</span>
        <span class="badge">${escapeHtml(PHASE_LABEL[state.phase] || state.phase)}</span>
        <span class="badge ${state.hasVetal ? "badge--vetal" : ""}">${state.hasVetal ? "21 Cards · Vetal" : "20 Cards"}</span>
        <span class="badge mono">Room ${escapeHtml(room.roomCode)}</span>
        ${timerSec > 0 ? `<span class="badge mono">⏱ ${timerSec}s</span>` : ""}
      </div>
      <div class="table-hud__group">
        ${isSpectator ? this._spectatorControlsHtml(room) : ""}
        <button class="btn btn--sm btn--ghost" id="btn-mic" title="Voice commands powered by Telegram TinyASR (on-device WASM)">Mic Cmds</button>
        <button class="btn btn--sm btn--ghost" id="btn-voice">${sound.voiceEnabled ? "Voice On" : "Voice Off"}</button>
        <button class="btn btn--sm btn--ghost" id="btn-mute">${sound.muted ? "Muted" : "SFX On"}</button>
        <button class="btn btn--sm btn--ghost" id="btn-rules">Rulebook</button>
        <button class="btn btn--sm btn--ghost" id="btn-lobby">Lobby</button>
      </div>
    `;
    shell.appendChild(hud);

    hud.querySelector("#btn-mic")?.addEventListener("click", () => this.cb.onToggleMic?.());
    hud.querySelector("#btn-mute").addEventListener("click", () => { sound.toggleMute(); this.cb.onRerender(); });
    hud.querySelector("#btn-voice").addEventListener("click", () => { sound.toggleVoice(); this.cb.onRerender(); });
    hud.querySelector("#btn-rules").addEventListener("click", openRulesModal);
    hud.querySelector("#btn-lobby").addEventListener("click", this.cb.onReturnToLobby);
    if (isSpectator) {
      hud.querySelector("[data-spec-pause]")?.addEventListener("click", () => this.cb.onSpectator({ paused: !room.spectatorPaused }));
      hud.querySelector("[data-spec-reveal]")?.addEventListener("click", () => this.cb.onSpectator({ revealAll: !room.spectatorRevealAll }));
      hud.querySelector("[data-spec-speed]")?.addEventListener("change", (e) => this.cb.onSpectator({ speedMs: Number(e.target.value) }));
    }

    // MAIN GRAND OVAL COURT TABLE
    const main = document.createElement("main");
    main.className = "table-main";

    const arena = document.createElement("section");
    arena.className = "arena";

    const stage = document.createElement("div");
    stage.className = "court-stage";

    const oval = document.createElement("div");
    oval.className = "court-oval";
    oval.style.setProperty("--active-glow", activeGlow);
    oval.innerHTML = `
      ${getCarpetMandalaSvg()}
      <span class="diya-glow diya-glow--tl"></span>
      <span class="diya-glow diya-glow--tr"></span>
      <span class="diya-glow diya-glow--bl"></span>
      <span class="diya-glow diya-glow--br"></span>
    `;

    // Perimeter Opponent Ring
    const seatedPlayers = isSpectator || !viewer
      ? state.players
      : state.players.filter((p) => p.id !== viewer.id);
    const ring = document.createElement("div");
    ring.className = `seats-ring${isSpectator ? " is-spectator" : ""}`;
    ring.dataset.count = String(seatedPlayers.length);

    const pa = state.pendingAction;
    for (const p of seatedPlayers) {
      const pColor = getPlayerColor(p.seatIndex);
      const pod = document.createElement("div");
      pod.className = `seat-pod${p.id === activeTurnId ? " is-active" : ""}${p.eliminated ? " is-eliminated" : ""}`;
      pod.dataset.playerId = p.id;
      pod.style.setProperty("--p-color", pColor.hex);

      let bubbleHtml = "";
      if (pa) {
        if (state.phase === "AWAITING_BLOCK_CHALLENGE" && pa.blockerId === p.id) {
          bubbleHtml = `<span class="seat-pod__bubble">${pa.blockRoleCount === 2 ? `2× ${pa.blockRole}` : `Block: ${pa.blockRole}`}</span>`;
        } else if (state.phase === "AWAITING_ACTION_RESPONSE" && pa.actorId === p.id) {
          bubbleHtml = `<span class="seat-pod__bubble">${escapeHtml(ACTION_CATALOG[pa.type]?.label || pa.type)}</span>`;
        } else if ((state.phase === "AWAITING_ACTION_RESPONSE" || state.phase === "AWAITING_BLOCK") && pa.passedPlayerIds?.includes(p.id)) {
          bubbleHtml = `<span class="seat-pod__bubble seat-pod__bubble--passed">✓ Allowed</span>`;
        } else if (state.phase === "AWAITING_BLOCK_CHALLENGE" && pa.blockPassedPlayerIds?.includes(p.id)) {
          bubbleHtml = `<span class="seat-pod__bubble seat-pod__bubble--passed">✓ Accepted</span>`;
        }
      }

      pod.innerHTML = `
        ${bubbleHtml}
        <div class="seat-pod__head">
          <span style="display:flex;align-items:center;gap:6px;min-width:0;">
            <span class="seat-pod__crest-dot">${pColor.crest}</span>
            <span class="seat-pod__name">${escapeHtml(p.name)}</span>
          </span>
          <span class="coin-pill">${getCoinSvg(12)} ${p.coins}</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:9.5px;color:var(--sand-dim);">
          <span style="color:${pColor.hex};font-weight:700;">${escapeHtml(pColor.name)} · ${p.kind === "bot" ? escapeHtml(p.botDifficulty || "AI") : p.connected ? "Human" : "Offline"}</span>
          <span>${p.eliminated ? "EXILED" : `${p.liveCardCount} live`}</span>
        </div>
        <div class="seat-pod__cards"></div>
      `;
      const cardsWrap = pod.querySelector(".seat-pod__cards");
      for (const c of p.cards) {
        cardsWrap.appendChild(
          createCardElement({ role: c.role, revealed: c.revealed, faceDown: !c.revealed && !c.role, size: "xs" }),
        );
      }
      ring.appendChild(pod);
    }
    oval.appendChild(ring);

    // Center Hub: Stacked Deck + Action Spotlight + Khazana Vault
    const hub = document.createElement("div");
    hub.className = "court-hub";

    const deckPod = document.createElement("div");
    deckPod.className = "deck-pod";
    deckPod.dataset.deck = "1";
    deckPod.innerHTML = `
      <div class="deck-stack">
        <div class="deck-stack__card"></div>
        <div class="deck-stack__card"></div>
        <div class="deck-stack__card"></div>
      </div>
      <div class="court-center__label">Darbar Deck</div>
      <div class="court-center__val">${state.courtDeckCount}</div>
    `;
    hub.appendChild(deckPod);

    const spotlight = document.createElement("div");
    spotlight.className = "spotlight";
    spotlight.style.borderColor = `color-mix(in srgb, ${activeGlow} 68%, rgba(245,185,66,0.4))`;
    const spotlightCards = this._buildSpotlightCards(state);
    if (spotlightCards) spotlight.appendChild(spotlightCards);

    const textEl = document.createElement("div");
    textEl.className = "spotlight__text";
    textEl.innerHTML = buildStatusText(state);
    spotlight.appendChild(textEl);

    const chips = this._buildClarityChips(state);
    if (chips) spotlight.appendChild(chips);

    if (isTimedResponsePhase(state.phase) && state.phaseDeadlineMs) {
      const totalMs = Math.max(1000, (state.config?.responseTimerSec || 15) * 1000);
      const timerWrap = document.createElement("div");
      timerWrap.className = "timer-wrap";
      timerWrap.dataset.deadline = String(state.phaseDeadlineMs);
      timerWrap.dataset.total = String(totalMs);
      timerWrap.innerHTML = `
        <div class="timer-meta" id="timer-meta">
          <span>${state.phase === "AWAITING_BLOCK" ? "Block Window" : "Challenge / Counter"}</span>
          <span class="mono timer-seconds" id="timer-seconds">--.-s</span>
        </div>
        <div class="timer-track">
          <div class="timer-fill" id="timer-fill"></div>
        </div>
      `;
      spotlight.appendChild(timerWrap);
    }
    hub.appendChild(spotlight);

    const vaultPod = document.createElement("div");
    vaultPod.className = "vault-pod";
    vaultPod.dataset.vault = "1";
    vaultPod.innerHTML = `
      <div class="coin-stack">${getCoinSvg(32)}</div>
      <div class="court-center__label">Khazana</div>
      <div class="court-center__val">${state.treasury}</div>
    `;
    hub.appendChild(vaultPod);

    oval.appendChild(hub);
    stage.appendChild(oval);
    arena.appendChild(stage);
    main.appendChild(arena);
    main.appendChild(this._buildDrawer(room, state));
    shell.appendChild(main);

    // BOTTOM PLAYER SANCTUM DOCK
    const dock = document.createElement("footer");
    dock.className = "command-dock";

    if (viewer && !isSpectator) {
      const vColor = getPlayerColor(viewer.seatIndex);
      const vz = document.createElement("div");
      vz.className = "viewer-zone";
      vz.dataset.playerId = viewer.id;
      vz.style.setProperty("--p-color", vColor.hex);
      vz.innerHTML = `
        <div>
          <div class="badge" style="margin-bottom:4px;border-color:${vColor.hex};color:${vColor.hex};background:${vColor.soft};">
            ${vColor.crest} ${escapeHtml(vColor.name)} · You
          </div>
          <div style="font-family:var(--font-serif);font-size:17px;color:var(--gold-pale);white-space:nowrap;">
            ${escapeHtml(viewer.name)}
          </div>
          <div style="margin-top:5px;display:flex;gap:8px;align-items:center;">
            <span class="coin-pill">${getCoinSvg(13)} ${viewer.coins}</span>
            <span class="muted" style="font-size:11px;">${viewer.eliminated ? "EXILED" : `${viewer.liveCardCount} live`}</span>
          </div>
        </div>
        <div class="viewer-hand"></div>
      `;
      const handEl = vz.querySelector(".viewer-hand");
      for (const c of viewer.cards) {
        handEl.appendChild(
          createCardElement({ role: c.role, revealed: c.revealed, faceDown: !c.revealed && !c.role, size: "sm" }),
        );
      }
      dock.appendChild(vz);
    } else {
      const spacer = document.createElement("div");
      spacer.innerHTML = `<span class="badge">${isSpectator ? "Spectator View" : "Observer"}</span>`;
      dock.appendChild(spacer);
    }

    const actionArea = document.createElement("div");
    const micPill = document.createElement("div");
    micPill.id = "mic-transcript";
    micPill.className = "mic-transcript";
    micPill.hidden = true;
    actionArea.appendChild(micPill);
    this._renderCommandBar(actionArea, state, viewer, isSpectator);
    dock.appendChild(actionArea);
    shell.appendChild(dock);

    container.appendChild(shell);
  }

  _buildSpotlightCards(state) {
    const pa = state.pendingAction;
    if (!pa) return null;
    const role = state.phase === "AWAITING_BLOCK_CHALLENGE" ? pa.blockRole : pa.claimedRole;
    const count = state.phase === "AWAITING_BLOCK_CHALLENGE" ? (pa.blockRoleCount || 1) : (pa.claimedRoleCount || 1);
    if (!role) return null;
    const wrap = document.createElement("div");
    wrap.className = "spotlight__cards";
    for (let i = 0; i < count; i++) {
      wrap.appendChild(createCardElement({ role, size: "xs" }));
    }
    return wrap;
  }

  _buildClarityChips(state) {
    const pa = state.pendingAction;
    if (!pa) return null;
    const meta = ACTION_CATALOG[pa.type];
    if (!meta) return null;
    const row = document.createElement("div");
    row.className = "spotlight__chips";
    if (meta.delta) row.innerHTML += `<span class="clarity-chip">${escapeHtml(meta.delta)}</span>`;
    if (meta.hint) row.innerHTML += `<span class="clarity-chip clarity-chip--counter">${escapeHtml(meta.hint)}</span>`;
    return row;
  }

  _highlightPlayerId(state) {
    if (state.phase === "AWAITING_ACTION") return state.currentTurnPlayerId;
    if (state.phase === "AWAITING_ACTION_RESPONSE" || state.phase === "AWAITING_BLOCK") return state.pendingAction?.actorId || null;
    if (state.phase === "AWAITING_BLOCK_CHALLENGE") return state.pendingAction?.blockerId || null;
    if (state.phase === "LOOT_TABLE_RESPONSE" || state.phase === "MAARKAAT_RESPONSE" || state.phase === "BALIDHAAN_ESCAPE") {
      return state.pendingAction?.queuePlayerIds[state.pendingAction.queueIndex] || null;
    }
    if (state.phase === "MAARKAAT_CHALLENGE_DECISION") return state.pendingAction?.actorId || null;
    if (state.phase === "CHOOSING_INFLUENCE_LOSS") return state.pendingLoss?.playerId || null;
    if (state.phase === "CHOOSING_EXCHANGE") return state.pendingExchange?.playerId || null;
    return null;
  }

  _spectatorControlsHtml(room) {
    return `
      <div class="spectator-bar">
        <button class="btn btn--sm" data-spec-pause>${room.spectatorPaused ? "Resume" : "Pause"}</button>
        <button class="btn btn--sm" data-spec-reveal>${room.spectatorRevealAll ? "Hide Hands" : "Reveal Hands"}</button>
        <select data-spec-speed class="btn btn--sm" style="padding:5px 8px;">
          <option value="1600"${room.config.botSpeedMs >= 1300 ? " selected" : ""}>0.5×</option>
          <option value="900"${room.config.botSpeedMs < 1300 && room.config.botSpeedMs >= 650 ? " selected" : ""}>1×</option>
          <option value="450"${room.config.botSpeedMs < 650 && room.config.botSpeedMs >= 300 ? " selected" : ""}>2×</option>
          <option value="200"${room.config.botSpeedMs < 300 ? " selected" : ""}>4×</option>
        </select>
      </div>
    `;
  }

  _renderCommandBar(bar, state, viewer, isSpectator) {
    const lm = state.legalMoves;
    if (isSpectator || !viewer || viewer.eliminated) {
      bar.innerHTML = `<div style="text-align:center;" class="muted">${isSpectator ? "Watching the Darbar AI Arena…" : "You are observing the Darbar."}</div>`;
      return;
    }

    const grid = document.createElement("div");
    grid.className = "action-grid";

    if (lm.canDeclareAction) {
      for (const act of ACTION_ORDER) {
        if (!lm.allowedActions.includes(act)) continue;
        const meta = ACTION_CATALOG[act];
        const ownsCount = meta.role ? (lm.ownedLiveRoleCounts?.[meta.role] || 0) : 0;
        const isTruth = meta.role ? ownsCount >= (meta.count || 1) : false;
        const btn = document.createElement("button");
        btn.className = `act-btn${isTruth ? " act-btn--truth" : ""}${act === "hathya" || act === "balidhaan" || act === "maarkaat" ? " act-btn--danger" : ""}`;
        btn.dataset.actionBtn = act;
        btn.style.setProperty("--btn-accent", meta.accent);
        btn.innerHTML = `
          <div class="act-btn__top">
            <span>${escapeHtml(meta.label)}</span>
            ${isTruth ? `<span style="font-size:9px;color:var(--success);">TRUTH</span>` : ""}
          </div>
          <span class="act-btn__sub">${escapeHtml(meta.sub)}</span>
        `;
        btn.addEventListener("click", () => {
          sound.click();
          const targets = lm.validTargetIdsByAction?.[act];
          if (targets && targets.length > 0) {
            renderActionPickerModal({
              title: `${meta.label} — Choose Target`,
              subtitle: meta.sub,
              items: targets.map((tid) => {
                const tp = findPlayer(state, tid);
                const tc = getPlayerColor(tp.seatIndex);
                return {
                  value: tid,
                  html: `<span style="color:${tc.hex};">${tc.crest} ${escapeHtml(tp.name)}</span> · ${getCoinSvg(12)} ${tp.coins} · ${tp.liveCardCount} live`,
                  accent: tc.hex,
                };
              }),
              onPick: (targetId) => this.cb.onCommand({ type: "declare_action", playerId: viewer.id, action: act, targetId }),
            });
          } else if (act === "maarkaat") {
            renderActionPickerModal({
              title: "MaarKaat — Choose Role to Purge",
              subtitle: "Every other player clockwise discards this role or claims absence (5c non-refundable).",
              items: lm.allowedPurgeRoles.map((r) => ({
                value: r,
                html: `${getRoleEmblemSvg(r, 15)} <span>${r}</span>`,
                accent: ROLE_CATALOG[r]?.accent,
              })),
              onPick: (purgedRole) => this.cb.onCommand({ type: "declare_action", playerId: viewer.id, action: "maarkaat", purgedRole }),
            });
          } else {
            this.cb.onCommand({ type: "declare_action", playerId: viewer.id, action: act });
          }
        });
        grid.appendChild(btn);
      }
      if (lm.mustHathyaOrBalidhaan) {
        const note = document.createElement("div");
        note.style.cssText = "width:100%;text-align:center;font-size:11.5px;color:#fda4af;margin-bottom:4px;";
        note.textContent = "Mandatory 10+ coin rule: launch Hathya (8c) or Balidhaan (10c).";
        bar.appendChild(note);
      }
      bar.appendChild(grid);
      return;
    }

    if (lm.canMaarKaatDiscard || lm.canMaarKaatClaimAbsent) {
      const purged = state.pendingAction?.purgedRole;
      if (lm.canMaarKaatDiscard) {
        const b = document.createElement("button");
        b.className = "btn btn--danger";
        b.textContent = `Discard ${purged}`;
        b.addEventListener("click", () => this.cb.onCommand({ type: "maarkaat_discard", playerId: viewer.id }));
        grid.appendChild(b);
      }
      if (lm.canMaarKaatClaimAbsent) {
        const b = document.createElement("button");
        b.className = "btn";
        b.textContent = lm.canMaarKaatDiscard ? `Bluff: No ${purged}` : `Declare: No ${purged}`;
        b.addEventListener("click", () => this.cb.onCommand({ type: "maarkaat_claim_absent", playerId: viewer.id }));
        grid.appendChild(b);
      }
      bar.appendChild(grid);
      return;
    }

    if (state.phase === "BALIDHAAN_ESCAPE") {
      if (lm.canBalidhaanEscape) {
        const b = document.createElement("button");
        b.className = "btn btn--gold";
        b.textContent = "Pay 5 Coins to Escape";
        b.addEventListener("click", () => this.cb.onCommand({ type: "balidhaan_escape", playerId: viewer.id }));
        grid.appendChild(b);
      }
      if (lm.canPass) {
        const b = document.createElement("button");
        b.className = "btn btn--danger";
        b.textContent = "Decline & Lose 1 Influence";
        b.addEventListener("click", () => this.cb.onCommand({ type: "pass", playerId: viewer.id }));
        grid.appendChild(b);
      }
      bar.appendChild(grid);
      return;
    }

    if (lm.canChallenge) {
      const b = document.createElement("button");
      b.className = "btn btn--danger";
      b.textContent = state.phase === "MAARKAAT_CHALLENGE_DECISION" ? `Chunauti! (Holds ${state.pendingAction?.purgedRole})` : "Chunauti! (Challenge)";
      b.addEventListener("click", () => this.cb.onCommand({ type: "challenge", playerId: viewer.id }));
      grid.appendChild(b);
    }

    if (lm.canBlockWithRoles?.length > 0) {
      if (lm.blockRequiresPair) {
        const b = document.createElement("button");
        b.className = "btn";
        b.dataset.voiceBlock = "1";
        b.style.borderColor = "#38bdf8";
        b.textContent = state.phase === "LOOT_TABLE_RESPONSE" ? "Escape with Pair…" : "Block with Pair…";
        b.addEventListener("click", () => {
          renderActionPickerModal({
            title: "Claim a Pair of Identical Roles",
            subtitle: "Reveal 2 copies if challenged, or bluff at your own risk.",
            items: lm.canBlockWithRoles.map((r) => ({
              value: r,
              html: `${getRoleEmblemSvg(r, 15)} <span>2× ${r}${(lm.ownedLiveRoleCounts?.[r] || 0) >= 2 ? " ✓" : ""}</span>`,
              accent: ROLE_CATALOG[r]?.accent,
            })),
            onPick: (role) => this.cb.onCommand({ type: "block", playerId: viewer.id, role }),
          });
        });
        grid.appendChild(b);
      } else {
        for (const r of lm.canBlockWithRoles) {
          const b = document.createElement("button");
          b.className = "btn";
          b.style.borderColor = ROLE_CATALOG[r]?.accent || "#38bdf8";
          const owns = (lm.ownedLiveRoleCounts?.[r] || 0) >= 1;
          b.innerHTML = `${getRoleEmblemSvg(r, 15)} Block with ${r}${owns ? " ✓" : ""}`;
          b.addEventListener("click", () => this.cb.onCommand({ type: "block", playerId: viewer.id, role: r }));
          grid.appendChild(b);
        }
      }
    }

    if (lm.canPass) {
      const b = document.createElement("button");
      b.className = "btn btn--ghost";
      b.textContent = state.phase === "LOOT_TABLE_RESPONSE" ? "Yield 1 Coin" : state.phase === "MAARKAAT_CHALLENGE_DECISION" ? "Accept Claim" : "Allow / Pass";
      b.addEventListener("click", () => { sound.click(); this.cb.onCommand({ type: "pass", playerId: viewer.id }); });
      grid.appendChild(b);
    }

    if (grid.childElementCount === 0) {
      bar.innerHTML = `<div style="text-align:center;" class="muted">Waiting for other courtiers…</div>`;
    } else {
      bar.appendChild(grid);
    }
  }

  _buildDrawer(room, state) {
    const d = document.createElement("aside");
    d.className = "glass-panel drawer";
    d.innerHTML = `
      <div class="drawer__tabs">
        <button class="drawer__tab${this.drawerTab === "log" ? " is-active" : ""}" data-tab="log">Log</button>
        <button class="drawer__tab${this.drawerTab === "deck" ? " is-active" : ""}" data-tab="deck">Deck</button>
        <button class="drawer__tab${this.drawerTab === "chat" ? " is-active" : ""}" data-tab="chat">Chat</button>
      </div>
      <div class="drawer__body" id="drawer-body"></div>
      ${this.drawerTab === "chat" ? `<form class="chat-form" id="chat-form"><input placeholder="Say something…" maxlength="200" /><button class="btn btn--sm btn--gold" type="submit">Send</button></form>` : ""}
    `;

    d.querySelectorAll("[data-tab]").forEach((btn) =>
      btn.addEventListener("click", () => { this.drawerTab = btn.dataset.tab; this.cb.onRerender(); }),
    );

    const body = d.querySelector("#drawer-body");
    if (this.drawerTab === "log") {
      for (const ev of state.events.slice(-40).reverse()) {
        const actor = ev.actorId ? findPlayer(state, ev.actorId) : null;
        const dotColor = actor ? getPlayerColor(actor.seatIndex).hex : "#d99b26";
        const div = document.createElement("div");
        div.className = `log-item log-item--${ev.highlight || "neutral"}`;
        div.style.borderLeftColor = dotColor;
        div.innerHTML = `<span class="log-dot" style="background:${dotColor};"></span>${escapeHtml(ev.message)}`;
        body.appendChild(div);
      }
    } else if (this.drawerTab === "deck") {
      const roles = state.hasVetal ? ALL_ROLES : CORE_ROLES;
      for (const r of roles) {
        const total = state.roleDeckCounts?.[r] ?? (r === "Vetal" ? 1 : 4);
        const dead = state.revealedRoleCounts?.[r] ?? 0;
        const row = document.createElement("div");
        row.className = "tracker-row";
        row.innerHTML = `
          <span style="display:flex;align-items:center;gap:6px;color:${ROLE_CATALOG[r].accent};">
            ${getRoleEmblemSvg(r, 14)} <strong style="color:var(--ivory);">${r}</strong>
          </span>
          <span class="mono">${total - dead}/${total} live</span>
        `;
        body.appendChild(row);
      }
    } else {
      for (const m of room.chat.slice(-40)) {
        const div = document.createElement("div");
        div.className = "log-item";
        div.innerHTML = `<strong style="color:var(--gold-bright);">${escapeHtml(m.senderName)}:</strong> ${escapeHtml(m.text)}`;
        body.appendChild(div);
      }
      const form = d.querySelector("#chat-form");
      form?.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = form.querySelector("input");
        const text = input.value.trim();
        if (!text) return;
        input.value = "";
        this.cb.onChat(text);
      });
    }
    return d;
  }
}
