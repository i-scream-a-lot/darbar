/**
 * DARBAR (दरबार) — Application Orchestrator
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

    this.lobby = new LobbyView({
      initialName: savedName(),
      onRerender: () => this.render(),
      onCreateRoom: (name, config) => {
        storeName(name);
        this.net.createRoom(name, config);
      },
      onOpenJoin: () =>
        renderJoinRoomModal({
          defaultName: savedName(),
          onSubmit: (code, name) => {
            storeName(name);
            this.net.joinRoom(code, name);
          },
        }),
      onClaimSeat: (idx) => this.net.claimSeat(idx, savedName()),
      onStartGame: () => this.net.startGame(),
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
        clearModalRoot();
        clearCurtain();
        this.net.returnToLobby();
      },
    });

    this._bindNetwork();
    fx.init();
    this.render();
    this.net.connect(savedName());

    // Handle invite URL ?room=XXXX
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
        clearModalRoot();
        clearCurtain();
      }
      this.render();
    });
    this.net.on("game_state", ({ state, newEvents }) => {
      this.game = state;
      if (newEvents?.length) {
        fx.reactToEvents(newEvents);
        if (newEvents.some((e) => e.type === "game_over")) sound.win();
        else if (newEvents.some((e) => e.type === "action_challenged" || e.type === "block_challenged")) sound.challenge();
        else if (newEvents.some((e) => e.action === "maarkaat" || e.action === "balidhaan")) sound.vetal();
        else if (newEvents.some((e) => e.type === "coins_transferred")) sound.coin();
      }

      // Pass-and-Play privacy handoff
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
