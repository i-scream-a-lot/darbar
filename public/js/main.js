/**
 * DARBAR (दरबार) — Application Orchestrator with Live Countdown Timer & Full Audio
 */

import { fx } from "./animations.js";
import { LobbyView } from "./lobby.js";
import {
  clearCurtain,
  clearModalRoot,
  renderJoinRoomModal,
  showPrivacyCurtain,
  syncGameModals,
} from "./modals.js";
import { NetworkClient } from "./network.js";
import { sound } from "./sound.js";
import { TableView } from "./table.js";

const NAME_KEY = "darbar_player_name";

function savedName() {
  try { return (localStorage.getItem(NAME_KEY) || "").trim() || "Samrat"; }
  catch { return "Samrat"; }
}
function storeName(n) {
  try { localStorage.setItem(NAME_KEY, n); } catch {}
}

function toast(message, isError = false) {
  const stack = document.getElementById("toast-stack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = `toast${isError ? " toast--error" : ""}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function findNextPassAndPlayHuman(state) {
  if (!state || state.phase === "GAME_OVER" || state.phase === "LOBBY") return null;
  const isHuman = (id) => {
    const p = state.players.find((x) => x.id === id);
    return Boolean(p && p.kind === "human" && !p.eliminated);
  };
  if (state.phase === "AWAITING_ACTION") {
    return isHuman(state.currentTurnPlayerId)
      ? { id: state.currentTurnPlayerId, reason: "Your turn to declare an action." }
      : null;
  }
  if (state.phase === "CHOOSING_INFLUENCE_LOSS") {
    return isHuman(state.pendingLoss?.playerId)
      ? { id: state.pendingLoss.playerId, reason: "Choose an Influence card to exile." }
      : null;
  }
  if (state.phase === "CHOOSING_EXCHANGE") {
    return isHuman(state.pendingExchange?.playerId)
      ? { id: state.pendingExchange.playerId, reason: "Secretly resolve Adal-Badal." }
      : null;
  }
  if (
    state.phase === "LOOT_TABLE_RESPONSE" ||
    state.phase === "MAARKAAT_RESPONSE" ||
    state.phase === "BALIDHAAN_ESCAPE"
  ) {
    const qid = state.pendingAction?.queuePlayerIds[state.pendingAction.queueIndex];
    return isHuman(qid) ? { id: qid, reason: `Respond to ${state.phase.replaceAll("_", " ")}.` } : null;
  }
  if (state.phase === "MAARKAAT_CHALLENGE_DECISION") {
    return isHuman(state.pendingAction?.actorId)
      ? { id: state.pendingAction.actorId, reason: "Decide whether to challenge the absence claim." }
      : null;
  }
  const pa = state.pendingAction;
  if (!pa) return null;
  if (state.phase === "AWAITING_ACTION_RESPONSE") {
    const h = state.players.find((p) => p.kind === "human" && !p.eliminated && p.id !== pa.actorId && !pa.passedPlayerIds.includes(p.id));
    return h ? { id: h.id, reason: "Respond: Chunauti, Block, or Allow." } : null;
  }
  if (state.phase === "AWAITING_BLOCK") {
    const h = state.players.find((p) => p.kind === "human" && !p.eliminated && p.id !== pa.actorId && !pa.passedPlayerIds.includes(p.id) && (pa.type === "qarz" || p.id === pa.targetId));
    return h ? { id: h.id, reason: "Decide whether to Block or Pass." } : null;
  }
  if (state.phase === "AWAITING_BLOCK_CHALLENGE") {
    const h = state.players.find((p) => p.kind === "human" && !p.eliminated && p.id !== pa.blockerId && !pa.blockPassedPlayerIds.includes(p.id));
    return h ? { id: h.id, reason: "Challenge or accept the block." } : null;
  }
  return null;
}

class DarbarApp {
  constructor() {
    this.root = document.getElementById("app-root");
    this.net = new NetworkClient({ autoConnect: false });
    this.room = null;
    this.game = null;
    this.status = "connecting";
    this.curtainShownForKey = null;
    this._lastTickSec = -1;

    this.lobby = new LobbyView({
      initialName: savedName(),
      onRerender: () => this.render(),
      onCreateRoom: (name, config) => {
        storeName(name);
        sound.unlock();
        sound.click();
        this.net.createRoom(name, config);
      },
      onOpenJoin: () =>
        renderJoinRoomModal({
          defaultName: savedName(),
          onSubmit: (code, name) => {
            storeName(name);
            sound.unlock();
            this.net.joinRoom(code, name);
          },
        }),
      onClaimSeat: (idx) => this.net.claimSeat(idx, savedName()),
      onStartGame: () => {
        sound.unlock();
        sound.tabla();
        this.net.startGame();
      },
      onLeaveRoom: () => {
        this.net.leaveRoom();
        this.room = null;
        this.game = null;
        clearModalRoot();
        clearCurtain();
        this.render();
      },
      onToast: (msg) => toast(msg),
    });

    this.table = new TableView({
      onRerender: () => this.render(),
      onCommand: (cmd) => this.net.sendCommand(cmd),
      onChat: (text) => this.net.sendChat(text),
      onSpectator: (patch) => this.net.spectatorControl(patch),
      onReturnToLobby: () => {
        document.getElementById("darbar-tether-svg")?.remove();
        clearModalRoot();
        clearCurtain();
        this.net.returnToLobby();
      },
    });

    this._bindNetwork();
    this._startCountdownLoop();
    window.addEventListener("resize", () => fx.drawTether(this.game));
    fx.init();
    this.render();
    this.net.connect(savedName());

    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get("room");
    if (inviteCode) {
      renderJoinRoomModal({
        defaultName: savedName(),
        onSubmit: (code, name) => {
          storeName(name);
          this.net.joinRoom(code, name);
        },
      });
      const input = document.getElementById("join-code");
      if (input) input.value = inviteCode.toUpperCase();
    }
  }

  _startCountdownLoop() {
    setInterval(() => {
      const wrap = document.querySelector(".timer-wrap");
      if (!wrap) {
        this._lastTickSec = -1;
        return;
      }
      const deadline = Number(wrap.dataset.deadline);
      const total = Math.max(1000, Number(wrap.dataset.total));
      if (!Number.isFinite(deadline)) return;

      const remaining = Math.max(0, deadline - Date.now());
      const pct = Math.max(0, Math.min(100, (remaining / total) * 100));
      const secText = `${(remaining / 1000).toFixed(1)}s`;
      const urgent = remaining <= 5000 && remaining > 0;

      const fill = document.getElementById("timer-fill");
      const meta = document.getElementById("timer-meta");
      const label = document.getElementById("timer-seconds");
      if (fill) {
        fill.style.width = `${pct.toFixed(1)}%`;
        fill.classList.toggle("is-urgent", urgent);
      }
      if (meta) meta.classList.toggle("is-urgent", urgent);
      if (label) label.textContent = secText;

      const wholeSec = Math.ceil(remaining / 1000);
      if (wholeSec !== this._lastTickSec && wholeSec >= 1 && wholeSec <= 5) {
        this._lastTickSec = wholeSec;
        sound.tick(wholeSec <= 3);
      }
    }, 100);
  }

  _bindNetwork() {
    this.net.on("status", ({ status }) => {
      this.status = status;
      this.render();
    });
    this.net.on("room_update", ({ room }) => {
      this.room = room;
      if (!room.inGame) {
        this.game = null;
        this.curtainShownForKey = null;
        document.getElementById("darbar-tether-svg")?.remove();
        clearModalRoot();
        clearCurtain();
      }
      this.render();
    });
    this.net.on("game_state", ({ state, newEvents }) => {
      this.game = state;
      this._lastTickSec = -1;

      if (this.room?.config?.playMode === "pass_and_play" && state.phase !== "GAME_OVER") {
        const next = findNextPassAndPlayHuman(state);
        if (next && next.id !== state.viewerPlayerId) {
          const key = `${state.matchId}:${state.turnNumber}:${state.phase}:${next.id}`;
          if (this.curtainShownForKey !== key) {
            this.curtainShownForKey = key;
            const p = state.players.find((x) => x.id === next.id);
            showPrivacyCurtain({
              playerName: p?.name || "Next Player",
              reason: next.reason,
              onReveal: () => this.net.passAndPlayFocus(next.id),
            });
          }
        }
      }

      this.render();
      requestAnimationFrame(() => {
        fx.drawTether(state);
        if (newEvents?.length) {
          fx.reactToEvents(newEvents, state);
          sound.reactToEvents(newEvents, state.viewerPlayerId);
        }
      });
      syncGameModals(state, {
        onCommand: (cmd) => this.net.sendCommand(cmd),
        onRematch: () => {
          clearModalRoot();
          this.net.rematch();
        },
        onLobby: () => {
          clearModalRoot();
          clearCurtain();
          this.net.returnToLobby();
        },
      });
    });
    this.net.on("error", ({ message }) => toast(message, true));
  }

  render() {
    if (!this.root) return;
    if (this.room?.inGame && this.game) {
      this.table.render(this.root, { room: this.room, state: this.game });
    } else {
      this.lobby.render(this.root, { room: this.room, status: this.status });
    }
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.__darbarApp = new DarbarApp();
});
