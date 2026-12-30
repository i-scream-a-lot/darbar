/**
 * DARBAR (दरबार) — Orchestrator: Table, Audio, Timers, Accounts, Ranked Queue,
 * Scheduled Rooms Countdowns & IG/FB Social Invites
 */

import { auth, openAuthModal, openLeaderboardModal, openProfileModal } from "./accounts.js";
import { fx } from "./animations.js";
import { LobbyView, formatCountdown } from "./lobby.js";
import {
  clearCurtain,
  clearModalRoot,
  renderJoinRoomModal,
  showPrivacyCurtain,
  syncGameModals,
} from "./modals.js";
import { NetworkClient } from "./network.js";
import { loadSocialConfig } from "./social.js";
import { sound } from "./sound.js";
import { TableView } from "./table.js";

const NAME_KEY = "darbar_player_name";
const CLIENT_KEY = "darbar_guest_key";

function savedName() {
  try { return (localStorage.getItem(NAME_KEY) || "").trim() || "Samrat"; }
  catch { return "Samrat"; }
}
function storeName(n) {
  try { localStorage.setItem(NAME_KEY, n); } catch {}
}
function getGuestKey() {
  try {
    let k = localStorage.getItem(CLIENT_KEY);
    if (!k) {
      k = Math.random().toString(36).slice(2, 12);
      localStorage.setItem(CLIENT_KEY, k);
    }
    return k;
  } catch {
    return "guest";
  }
}

function toast(message, isError = false) {
  const stack = document.getElementById("toast-stack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = `toast${isError ? " toast--error" : ""}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 4000);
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
    this.queueStatus = null;
    this.schedules = [];
    this.clientKey = getGuestKey();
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
          defaultName: auth.account ? auth.account.displayName : savedName(),
          onSubmit: (code, name) => {
            storeName(name);
            sound.unlock();
            this.net.joinRoom(code, name);
          },
        }),
      onOpenAuth: () =>
        openAuthModal({
          onAuthChange: (acct) => {
            this.net.authSession(auth.token);
            if (acct) this.lobby.playerName = acct.displayName;
            this.render();
          },
          onToast: toast,
        }),
      onOpenProfile: () => {
        if (!auth.account) return;
        openProfileModal(auth.account, {
          isOwn: true,
          onLogout: async () => {
            await auth.logout();
            this.net.authSession(null);
            toast("Signed out.");
            this.render();
          },
        });
      },
      onOpenLeaderboard: () =>
        openLeaderboardModal({
          onInspectProfile: (prof) =>
            openProfileModal(prof, { isOwn: auth.account?.id === prof.id }),
        }),
      onClaimSeat: (idx) => this.net.claimSeat(idx, auth.account?.displayName || savedName()),
      onStartGame: () => { sound.unlock(); sound.tabla(); this.net.startGame(); },
      onLeaveRoom: () => {
        this.net.leaveRoom();
        this.room = null;
        this.game = null;
        clearModalRoot();
        clearCurtain();
        this.render();
      },
      onJoinQueue: (opts) => {
        sound.unlock();
        sound.click();
        this.net.joinQueue(opts);
      },
      onLeaveQueue: () => this.net.leaveQueue(),
      onQueueFillBots: () => this.net.queueFillBots(),
      onRefreshSchedules: () => this.fetchSchedules(),
      onCreateSchedule: (payload) => this.createSchedule(payload),
      onRsvpSchedule: (code, action) => this.rsvpSchedule(code, action),
      onLaunchSchedule: (code) => this.launchSchedule(code),
      onToast: toast,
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
    this._startLoops();
    window.addEventListener("resize", () => fx.drawTether(this.game));
    fx.init();
    this.render();
    this._boot();
  }

  async _boot() {
    await Promise.all([loadSocialConfig(), auth.restoreSession(), this.fetchSchedules()]);
    if (auth.account) this.lobby.playerName = auth.account.displayName;
    this.render();
    this.net.connect(auth.account?.displayName || savedName(), auth.token);

    const params = new URLSearchParams(window.location.search);
    const inviteRoom = params.get("room");
    const inviteSched = params.get("schedule");
    if (inviteRoom) {
      renderJoinRoomModal({
        defaultName: auth.account?.displayName || savedName(),
        onSubmit: (code, name) => { storeName(name); this.net.joinRoom(code, name); },
      });
      const input = document.getElementById("join-code");
      if (input) input.value = inviteRoom.toUpperCase();
    } else if (inviteSched) {
      this.lobby.rightTab = "schedule";
      this.render();
      toast(`Opened scheduled invite ${inviteSched.toUpperCase()}`);
    }
  }

  async fetchSchedules() {
    try {
      const res = await fetch("/api/schedules");
      const data = await res.json();
      this.schedules = data.schedules || [];
      if (!this.room?.inGame) this.render();
    } catch {}
  }

  async createSchedule(payload) {
    try {
      const res = await fetch("/api/schedules", {
        method: "POST",
        headers: auth.authHeaders(),
        body: JSON.stringify({ ...payload, hostName: auth.account?.displayName || this.lobby.playerName, clientKey: this.clientKey }),
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || "Could not schedule game.", true);
      toast(`Scheduled "${data.schedule.title}" (${data.schedule.code})!`);
      await this.fetchSchedules();
    } catch {
      toast("Failed to schedule game.", true);
    }
  }

  async rsvpSchedule(code, action) {
    try {
      const res = await fetch(`/api/schedules/${encodeURIComponent(code)}/rsvp`, {
        method: "POST",
        headers: auth.authHeaders(),
        body: JSON.stringify({ action, name: auth.account?.displayName || this.lobby.playerName, clientKey: this.clientKey }),
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || "RSVP failed.", true);
      toast(action === "leave" ? "RSVP removed." : "Seat reserved!");
      await this.fetchSchedules();
    } catch {
      toast("RSVP error.", true);
    }
  }

  async launchSchedule(code) {
    try {
      const res = await fetch(`/api/schedules/${encodeURIComponent(code)}/launch`, {
        method: "POST",
        headers: auth.authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || "Could not open room.", true);
      this.net.joinRoom(data.roomCode, auth.account?.displayName || this.lobby.playerName);
    } catch {
      toast("Could not enter scheduled room.", true);
    }
  }

  _startLoops() {
    setInterval(() => {
      // 1. Live Challenge / Counteraction Bar
      const wrap = document.querySelector(".timer-wrap");
      if (wrap) {
        const deadline = Number(wrap.dataset.deadline);
        const total = Math.max(1000, Number(wrap.dataset.total));
        if (Number.isFinite(deadline)) {
          const remaining = Math.max(0, deadline - Date.now());
          const pct = Math.max(0, Math.min(100, (remaining / total) * 100));
          const urgent = remaining <= 5000 && remaining > 0;
          const fill = document.getElementById("timer-fill");
          const meta = document.getElementById("timer-meta");
          const label = document.getElementById("timer-seconds");
          if (fill) { fill.style.width = `${pct.toFixed(1)}%`; fill.classList.toggle("is-urgent", urgent); }
          if (meta) meta.classList.toggle("is-urgent", urgent);
          if (label) label.textContent = `${(remaining / 1000).toFixed(1)}s`;
          const wholeSec = Math.ceil(remaining / 1000);
          if (wholeSec !== this._lastTickSec && wholeSec >= 1 && wholeSec <= 5) {
            this._lastTickSec = wholeSec;
            sound.tick(wholeSec <= 3);
          }
        }
      } else {
        this._lastTickSec = -1;
      }

      // 2. Live Scheduled Room Countdowns
      document.querySelectorAll(".sched-countdown").forEach((el) => {
        const targetMs = Number(el.dataset.targetMs);
        if (!Number.isFinite(targetMs)) return;
        const rem = targetMs - Date.now();
        el.textContent = formatCountdown(rem);
        el.classList.toggle("badge--ok", rem <= 0);
      });
    }, 200);
  }

  _bindNetwork() {
    this.net.on("status", ({ status }) => { this.status = status; this.render(); });
    this.net.on("auth_state", ({ account }) => {
      auth.account = account || null;
      this.render();
    });
    this.net.on("queue_status", ({ status }) => {
      this.queueStatus = status;
      this.render();
    });
    this.net.on("queue_matched", ({ roomCode }) => {
      this.queueStatus = null;
      sound.win();
      toast(`Ranked match found! Entering ${roomCode}…`);
    });
    this.net.on("account_progress", ({ deltas }) => {
      if (!auth.account || !Array.isArray(deltas)) return;
      const mine = deltas.find((d) => d.accountId === auth.account.id);
      if (mine) {
        auth.account = mine.profile;
        const eloMsg = mine.ratingDelta !== undefined
          ? ` (${mine.ratingDelta >= 0 ? `+${mine.ratingDelta}` : mine.ratingDelta} ELO)`
          : "";
        toast(`Match recorded: +${mine.xpEarned} XP${eloMsg}`);
      }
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
        onRematch: () => { clearModalRoot(); this.net.rematch(); },
        onLobby: () => { clearModalRoot(); clearCurtain(); this.net.returnToLobby(); },
      });
    });
    this.net.on("error", ({ message }) => toast(message, true));
  }

  render() {
    if (!this.root) return;
    const inGame = Boolean(this.room?.inGame && this.game);
    document.body.classList.toggle("in-game", inGame);
    if (inGame) {
      this.table.render(this.root, { room: this.room, state: this.game });
    } else {
      this.lobby.render(this.root, {
        room: this.room,
        status: this.status,
        account: auth.account,
        queueStatus: this.queueStatus,
        schedules: this.schedules,
        clientKey: this.clientKey,
      });
    }
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.__darbarApp = new DarbarApp();
});
