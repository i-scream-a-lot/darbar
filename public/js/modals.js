/**
 * DARBAR — Choice Modals (Influence Loss, Adal-Badal Exchange, Game Over) & Pass-and-Play Curtain
 */

import { ROLE_CATALOG, createCardElement } from "./cardRenderer.js";
import { escapeHtml } from "./animations.js";

export function clearModalRoot() {
  const root = document.getElementById("modal-root");
  if (root) root.innerHTML = "";
}

export function clearCurtain() {
  const root = document.getElementById("curtain-root");
  if (root) root.innerHTML = "";
}

export function showPrivacyCurtain({ playerName, reason, onReveal }) {
  const root = document.getElementById("curtain-root");
  if (!root) return;
  root.innerHTML = `
    <div class="curtain">
      <div class="glass-panel modal-card modal-card--sm" style="text-align:center;">
        <div class="badge" style="margin-bottom:12px;">Pass &amp; Play Privacy</div>
        <h2 class="panel-title" style="font-size:28px;">Hand Device to ${escapeHtml(playerName)}</h2>
        <p class="muted" style="font-size:14px;line-height:1.5;margin-bottom:20px;">${escapeHtml(reason)}</p>
        <button class="btn btn--gold btn--block" id="btn-curtain-reveal">Reveal My Hand</button>
      </div>
    </div>
  `;
  root.querySelector("#btn-curtain-reveal").addEventListener("click", () => {
    clearCurtain();
    if (typeof onReveal === "function") onReveal();
  });
}

export function renderJoinRoomModal({ defaultName, onSubmit }) {
  const root = document.getElementById("modal-root");
  if (!root) return;
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) backdrop.remove();
  });
  backdrop.innerHTML = `
    <div class="glass-panel modal-card modal-card--sm">
      <h2 class="panel-title">Enter an Existing Darbar</h2>
      <div class="field" style="margin-bottom:12px;">
        <label>Your Court Name</label>
        <input id="join-name" value="${escapeHtml(defaultName || "")}" placeholder="Samrat" maxlength="24" />
      </div>
      <div class="field" style="margin-bottom:18px;">
        <label>Room Code</label>
        <input id="join-code" placeholder="e.g. 7X4K" maxlength="12" style="text-transform:uppercase;letter-spacing:0.18em;font-family:var(--font-mono);" />
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button class="btn btn--ghost" id="btn-join-cancel">Cancel</button>
        <button class="btn btn--gold" id="btn-join-go">Enter Room</button>
      </div>
    </div>
  `;
  backdrop.querySelector("#btn-join-cancel").addEventListener("click", () => backdrop.remove());
  backdrop.querySelector("#btn-join-go").addEventListener("click", () => {
    const name = backdrop.querySelector("#join-name").value.trim() || "Noble";
    const code = backdrop.querySelector("#join-code").value.trim().toUpperCase();
    if (!code) return;
    backdrop.remove();
    onSubmit(code, name);
  });
  root.innerHTML = "";
  root.appendChild(backdrop);
  backdrop.querySelector("#join-code").focus();
}

export function syncGameModals(state, { onCommand, onRematch, onLobby }) {
  const root = document.getElementById("modal-root");
  if (!root || !state) return;

  // Don't clobber Rules modal if user opened it manually
  if (root.querySelector("[data-close-rules]")) return;

  if (state.phase === "GAME_OVER") {
    const winner = state.players.find((p) => p.id === state.winnerId);
    const sig = `gameover:${state.matchId}:${state.winnerId}`;
    if (root.dataset.modalSig === sig) return;
    root.dataset.modalSig = sig;
    root.innerHTML = `
      <div class="modal-backdrop">
        <div class="glass-panel modal-card modal-card--sm" style="text-align:center;">
          <div class="badge" style="margin-bottom:10px;">
            ${state.winReason === "balidhaan_anti_draw" ? "Balidhaan Anti-Draw" : "Match Complete"}
          </div>
          <h2 class="lobby__headline" style="font-size:34px;margin-bottom:8px;">"Hoon main Samrat."</h2>
          <p style="font-size:17px;color:var(--gold-pale);margin:0 0 18px;">
            <strong>${escapeHtml(winner?.name ?? "Unknown")}</strong> claims the Darbar!
          </p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button class="btn btn--gold" id="btn-modal-rematch">Play Again</button>
            <button class="btn btn--ghost" id="btn-modal-lobby">Return to Lobby</button>
          </div>
        </div>
      </div>
    `;
    root.querySelector("#btn-modal-rematch").addEventListener("click", onRematch);
    root.querySelector("#btn-modal-lobby").addEventListener("click", onLobby);
    return;
  }

  if (
    state.phase === "CHOOSING_INFLUENCE_LOSS" &&
    state.legalMoves?.canChooseInfluenceLoss &&
    state.viewerPlayerId
  ) {
    const viewer = state.players.find((p) => p.id === state.viewerPlayerId);
    const live = (viewer?.cards || []).filter((c) => !c.revealed);
    const sig = `loss:${state.matchId}:${state.turnNumber}:${live.map((c) => c.id).join(",")}`;
    if (root.dataset.modalSig === sig) return;
    root.dataset.modalSig = sig;

    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const card = document.createElement("div");
    card.className = "glass-panel modal-card modal-card--sm";
    card.style.textAlign = "center";
    card.innerHTML = `
      <div class="badge badge--danger" style="margin-bottom:10px;">Exile Influence</div>
      <h2 class="panel-title">Choose a Card to Reveal</h2>
      <p class="muted" style="font-size:13px;">This Influence will be permanently stamped EXILED.</p>
      <div class="choice-grid" id="loss-grid"></div>
    `;
    const grid = card.querySelector("#loss-grid");
    for (const c of live) {
      grid.appendChild(
        createCardElement({
          role: c.role,
          size: "lg",
          interactive: true,
          onClick: () => {
            root.dataset.modalSig = "";
            root.innerHTML = "";
            onCommand({ type: "choose_influence_loss", playerId: viewer.id, cardId: c.id });
          },
        }),
      );
    }
    backdrop.appendChild(card);
    root.innerHTML = "";
    root.appendChild(backdrop);
    return;
  }

  if (
    state.phase === "CHOOSING_EXCHANGE" &&
    state.legalMoves?.canChooseExchange &&
    state.pendingExchange?.options
  ) {
    const ex = state.pendingExchange;
    const sig = `ex:${state.matchId}:${state.turnNumber}:${ex.options.map((c) => c.id).join(",")}`;
    if (root.dataset.modalSig === sig) return;
    root.dataset.modalSig = sig;

    const selected = new Set();
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const card = document.createElement("div");
    card.className = "glass-panel modal-card";
    card.style.textAlign = "center";
    card.innerHTML = `
      <div class="badge" style="margin-bottom:10px;">Adal-Badal · Jasoos</div>
      <h2 class="panel-title">Keep Exactly ${ex.keepCount} Card${ex.keepCount === 1 ? "" : "s"}</h2>
      <p class="muted" style="font-size:13px;">Select the Influence cards to keep. The rest return to the Darbar Deck.</p>
      <div class="choice-grid" id="ex-grid"></div>
      <button class="btn btn--gold" id="btn-ex-confirm" disabled>Confirm Selection (0/${ex.keepCount})</button>
    `;
    const grid = card.querySelector("#ex-grid");
    const confirmBtn = card.querySelector("#btn-ex-confirm");

    const renderGrid = () => {
      grid.innerHTML = "";
      for (const opt of ex.options) {
        const isSel = selected.has(opt.id);
        const el = createCardElement({
          role: opt.role,
          size: "md",
          interactive: true,
          selected: isSel,
          onClick: () => {
            if (selected.has(opt.id)) selected.delete(opt.id);
            else if (selected.size < ex.keepCount) selected.add(opt.id);
            renderGrid();
          },
        });
        grid.appendChild(el);
      }
      confirmBtn.disabled = selected.size !== ex.keepCount;
      confirmBtn.textContent = `Confirm Selection (${selected.size}/${ex.keepCount})`;
    };
    renderGrid();

    confirmBtn.addEventListener("click", () => {
      root.dataset.modalSig = "";
      root.innerHTML = "";
      onCommand({
        type: "choose_exchange",
        playerId: state.viewerPlayerId,
        keepCardIds: Array.from(selected),
      });
    });

    backdrop.appendChild(card);
    root.innerHTML = "";
    root.appendChild(backdrop);
    return;
  }

  // Clear stale game modals when phase moves on
  if (root.dataset.modalSig) {
    root.dataset.modalSig = "";
    root.innerHTML = "";
  }
}

export function renderActionPickerModal({ title, subtitle, items, onPick, onCancel }) {
  const root = document.getElementById("modal-root");
  if (!root) return;
  root.dataset.modalSig = "picker";
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) {
      root.dataset.modalSig = "";
      backdrop.remove();
      if (onCancel) onCancel();
    }
  });
  const card = document.createElement("div");
  card.className = "glass-panel modal-card modal-card--sm";
  card.style.textAlign = "center";
  card.innerHTML = `
    <h2 class="panel-title">${escapeHtml(title)}</h2>
    <p class="muted" style="font-size:13px;margin-top:-6px;">${escapeHtml(subtitle)}</p>
    <div class="role-chip-row" id="picker-row"></div>
    <button class="btn btn--ghost btn--sm" style="margin-top:16px;" id="btn-picker-cancel">Cancel</button>
  `;
  const row = card.querySelector("#picker-row");
  for (const item of items) {
    const btn = document.createElement("button");
    btn.className = "btn";
    if (item.accent) btn.style.borderColor = item.accent;
    btn.innerHTML = item.html || escapeHtml(item.label);
    btn.addEventListener("click", () => {
      root.dataset.modalSig = "";
      backdrop.remove();
      onPick(item.value);
    });
    row.appendChild(btn);
  }
  card.querySelector("#btn-picker-cancel").addEventListener("click", () => {
    root.dataset.modalSig = "";
    backdrop.remove();
    if (onCancel) onCancel();
  });
  backdrop.appendChild(card);
  root.innerHTML = "";
  root.appendChild(backdrop);
}
