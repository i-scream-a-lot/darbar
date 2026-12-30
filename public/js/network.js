/**
 * DARBAR (दरबार) — Resilient WebSocket Network Client
 * Pure ES Module (zero external dependencies)
 *
 * Uses `sessionStorage` (`darbar_client_id`) intentionally so:
 *  - Refreshing a tab seamlessly restores your seat & match state
 *  - Opening a 2nd tab on the same machine gets an independent human `clientId`
 */

const CLIENT_ID_STORAGE_KEY = "darbar_client_id";
const MAX_QUEUE_SIZE = 64;
const BASE_RECONNECT_MS = 600;
const MAX_RECONNECT_MS = 10000;

/**
 * Computes default WebSocket URL matching current page protocol & host.
 * @returns {string}
 */
function resolveDefaultWsUrl() {
  if (typeof window === "undefined" || !window.location) {
    return "ws://localhost:8000/ws";
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

/**
 * Safely reads `coup_client_id` from `sessionStorage`.
 * @returns {string | null}
 */
function loadSessionClientId() {
  try {
    if (typeof sessionStorage !== "undefined") {
      const value = sessionStorage.getItem(CLIENT_ID_STORAGE_KEY);
      return value && value.trim() ? value.trim() : null;
    }
  } catch {
    // Ignore restricted storage contexts
  }
  return null;
}

/**
 * Safely persists `coup_client_id` to `sessionStorage`.
 * @param {string} clientId
 */
function saveSessionClientId(clientId) {
  if (!clientId) return;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(CLIENT_ID_STORAGE_KEY, clientId);
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

export class NetworkClient {
  /**
   * @param {{ url?: string, autoConnect?: boolean, playerName?: string, sessionToken?: string | null }} [options]
   */
  constructor(options = {}) {
    this.url = options.url || resolveDefaultWsUrl();
    this.clientId = loadSessionClientId();
    this.playerName = options.playerName || "";

    /** @type {string | null} */
    this._sessionToken = options.sessionToken ?? null;
    /** @type {WebSocket | null} */
    this._ws = null;
    /** @type {"disconnected" | "connecting" | "connected"} */
    this._status = "disconnected";
    /** @type {boolean} */
    this._welcomed = false;
    /** @type {boolean} */
    this._shouldReconnect = true;
    /** @type {number} */
    this._reconnectAttempts = 0;
    /** @type {number | null} */
    this._reconnectTimer = null;
    /** @type {Array<object>} */
    this._queue = [];
    /** @type {Map<string, Set<Function>>} */
    this._listeners = new Map();

    this._onBrowserOnline = () => {
      if (this._shouldReconnect && this._status === "disconnected") {
        this._clearReconnectTimer();
        this._reconnectAttempts = 0;
        this.connect();
      }
    };

    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("online", this._onBrowserOnline);
    }

    if (options.autoConnect !== false) {
      this.connect();
    }
  }

  /* ========================================================================
     Event Emitter API
     ======================================================================== */

  /**
   * Subscribes to a server message type or connection lifecycle event
   * (`connecting`, `connected`, `disconnected`, `status`, `welcome`,
   * `auth_state`, `room_update`, `game_state`, `account_progress`,
   * `chat_message`, `bot_telemetry`, `error`, `message`).
   *
   * @param {string} eventType
   * @param {(payload: any) => void} handler
   * @returns {() => void} Unsubscribe callback
   */
  on(eventType, handler) {
    if (typeof handler !== "function") return () => {};
    let set = this._listeners.get(eventType);
    if (!set) {
      set = new Set();
      this._listeners.set(eventType, set);
    }
    set.add(handler);
    return () => this.off(eventType, handler);
  }

  /**
   * Unsubscribes a previously registered listener.
   * @param {string} eventType
   * @param {(payload: any) => void} handler
   */
  off(eventType, handler) {
    const set = this._listeners.get(eventType);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) {
      this._listeners.delete(eventType);
    }
  }

  /**
   * Subscribes for a single invocation only.
   * @param {string} eventType
   * @param {(payload: any) => void} handler
   * @returns {() => void}
   */
  once(eventType, handler) {
    if (typeof handler !== "function") return () => {};
    const wrapped = (payload) => {
      this.off(eventType, wrapped);
      handler(payload);
    };
    return this.on(eventType, wrapped);
  }

  /**
   * Internal dispatch helper.
   * @param {string} eventType
   * @param {any} payload
   */
  _emit(eventType, payload) {
    const set = this._listeners.get(eventType);
    if (!set || set.size === 0) return;
    for (const handler of Array.from(set)) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[NetworkClient] Listener error for "${eventType}":`, err);
      }
    }
  }

  /* ========================================================================
     Connection Lifecycle & Exponential-Backoff Reconnect
     ======================================================================== */

  /** @returns {"disconnected" | "connecting" | "connected"} */
  getStatus() {
    return this._status;
  }

  /** @returns {boolean} */
  isConnected() {
    return (
      this._status === "connected" &&
      this._ws !== null &&
      this._ws.readyState === WebSocket.OPEN
    );
  }

  /** @returns {string | null} */
  getClientId() {
    return this.clientId;
  }

  /** @param {string} name */
  setPlayerName(name) {
    this.playerName = typeof name === "string" ? name.trim() : "";
  }

  /**
   * Updates status and emits both `"status"` and direct lifecycle events.
   * @param {"connecting" | "connected" | "disconnected"} nextStatus
   * @param {object} [meta]
   */
  _setStatus(nextStatus, meta = {}) {
    if (this._status === nextStatus && nextStatus !== "connecting") return;
    this._status = nextStatus;
    const detail = { status: nextStatus, attempt: this._reconnectAttempts, ...meta };
    this._emit("status", detail);
    this._emit(nextStatus, detail);
  }

  _clearReconnectTimer() {
    if (this._reconnectTimer !== null) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
  }

  /**
   * Opens (or re-opens) the WebSocket connection to the Darbar server.
   * @param {string} [playerName]
   * @param {string | null} [sessionToken]
   */
  connect(playerName = undefined, sessionToken = undefined) {
    if (typeof playerName === "string" && playerName.trim()) {
      this.playerName = playerName.trim();
    }
    if (sessionToken !== undefined) {
      this._sessionToken = sessionToken ?? null;
    }

    if (typeof WebSocket === "undefined") return;
    if (
      this._ws &&
      (this._ws.readyState === WebSocket.OPEN ||
        this._ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this._shouldReconnect = true;
    this._welcomed = false;
    this._clearReconnectTimer();
    this._setStatus("connecting");

    let ws;
    try {
      ws = new WebSocket(this.url);
    } catch (err) {
      this._setStatus("disconnected", { error: err });
      this._scheduleReconnect();
      return;
    }

    this._ws = ws;

    ws.addEventListener("open", () => {
      if (this._ws !== ws) return;
      this._reconnectAttempts = 0;
      this._setStatus("connected");

      // Immediately announce our session clientId & optional account sessionToken
      const helloPayload = {
        type: "hello",
        sessionToken: this._sessionToken,
      };
      if (this.clientId) helloPayload.clientId = this.clientId;
      if (this.playerName) helloPayload.playerName = this.playerName;
      this._sendRaw(helloPayload);
    });

    ws.addEventListener("message", (event) => {
      if (this._ws !== ws) return;
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== "string") return;

      if (msg.type === "welcome" && typeof msg.clientId === "string") {
        this.clientId = msg.clientId;
        saveSessionClientId(msg.clientId);
        this._welcomed = true;
        this._flushQueue();
      }

      this._emit("message", msg);
      this._emit(msg.type, msg);
    });

    ws.addEventListener("close", (event) => {
      if (this._ws !== ws) return;
      this._ws = null;
      this._welcomed = false;
      this._setStatus("disconnected", { code: event.code, reason: event.reason });

      if (this._shouldReconnect) {
        this._scheduleReconnect();
      }
    });

    ws.addEventListener("error", () => {
      // Browser always follows an error on a failing socket with a `close` event
      // which triggers exponential-backoff reconnection cleanly.
    });
  }

  /**
   * Intentionally closes the socket and disables auto-reconnection until `connect()` is called again.
   */
  disconnect() {
    this._shouldReconnect = false;
    this._clearReconnectTimer();
    this._welcomed = false;
    if (this._ws) {
      const ws = this._ws;
      this._ws = null;
      try {
        ws.close(1000, "Client disconnect");
      } catch {
        // Ignore already-closed sockets
      }
    }
    this._setStatus("disconnected", { intentional: true });
  }

  /**
   * Releases global listeners and disconnects cleanly.
   */
  destroy() {
    this.disconnect();
    this._queue.length = 0;
    this._listeners.clear();
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("online", this._onBrowserOnline);
    }
  }

  _scheduleReconnect() {
    if (!this._shouldReconnect || this._reconnectTimer !== null) return;
    this._reconnectAttempts += 1;
    const expDelay = Math.min(
      MAX_RECONNECT_MS,
      Math.round(BASE_RECONNECT_MS * Math.pow(1.6, this._reconnectAttempts - 1)),
    );
    const jitter = Math.round(Math.random() * 260);
    const delayMs = expDelay + jitter;

    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (this._shouldReconnect) {
        this.connect();
      }
    }, delayMs);
  }

  /**
   * Immediately writes a JSON message to an open socket.
   * @param {object} payload
   * @returns {boolean}
   */
  _sendRaw(payload) {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this._ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Sends a ClientMessage immediately when connected & welcomed, or queues it
   * reliably until the handshake finishes.
   *
   * @param {object} payload
   */
  send(payload) {
    if (!payload || typeof payload !== "object") return;

    if (this._ws && this._ws.readyState === WebSocket.OPEN && this._welcomed) {
      if (this._sendRaw(payload)) return;
    }

    if (this._queue.length >= MAX_QUEUE_SIZE) {
      this._queue.shift();
    }
    this._queue.push(payload);

    if (!this._ws && this._shouldReconnect) {
      this.connect();
    }
  }

  _flushQueue() {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN || !this._welcomed) return;
    while (this._queue.length > 0) {
      const next = this._queue.shift();
      if (!this._sendRaw(next)) {
        this._queue.unshift(next);
        break;
      }
    }
  }

  /* ========================================================================
     Typed Client -> Server Protocol Helpers (Matched to server/types.ts)
     ======================================================================== */

  /**
   * Associates (or clears) the active Court Account session token on this connection.
   * @param {string | null | undefined} sessionToken
   */
  authSession(sessionToken) {
    this._sessionToken = sessionToken ?? null;
    this.send({ type: "auth_session", sessionToken: this._sessionToken });
  }

  /**
   * Links (or unlinks) a Pass & Play human seat to a registered Court Account.
   * @param {number} seatIndex
   * @param {string | null | undefined} accountId
   */
  linkSeatAccount(seatIndex, accountId) {
    this.send({
      type: "link_seat_account",
      seatIndex,
      accountId: accountId ?? null,
    });
  }

  /**
   * Creates a new Darbar match room.
   * @param {string} playerName
   * @param {object} [config] - Partial<MatchConfig>
   */
  createRoom(playerName, config = undefined) {
    const cleanName = (playerName || this.playerName || "Samrat").trim();
    this.playerName = cleanName;
    const msg = { type: "create_room", playerName: cleanName };
    if (config && typeof config === "object") {
      msg.config = config;
    }
    this.send(msg);
  }

  /**
   * Joins an existing room by code (e.g., `DARBAR-7X4K` or `7X4K`).
   * @param {string} roomCode
   * @param {string} playerName
   * @param {number} [preferredSeatIndex]
   */
  joinRoom(roomCode, playerName, preferredSeatIndex = undefined) {
    const cleanCode = String(roomCode || "").trim().toUpperCase();
    const cleanName = (playerName || this.playerName || "Noble").trim();
    this.playerName = cleanName;
    const msg = {
      type: "join_room",
      roomCode: cleanCode,
      playerName: cleanName,
    };
    if (typeof preferredSeatIndex === "number" && Number.isInteger(preferredSeatIndex)) {
      msg.preferredSeatIndex = preferredSeatIndex;
    }
    this.send(msg);
  }

  /** Leaves the current room and returns to unattached lobby state. */
  leaveRoom() {
    this.send({ type: "leave_room" });
  }

  /**
   * Updates match configuration (host only).
   * @param {object} config - Partial<MatchConfig>
   */
  updateConfig(config) {
    this.send({ type: "update_config", config });
  }

  /**
   * Claims an open human seat in an online room.
   * @param {number} seatIndex
   * @param {string} [playerName]
   */
  claimSeat(seatIndex, playerName = undefined) {
    const msg = { type: "claim_seat", seatIndex };
    if (typeof playerName === "string" && playerName.trim()) {
      msg.playerName = playerName.trim();
      this.playerName = msg.playerName;
    }
    this.send(msg);
  }

  /**
   * Updates a specific seat's properties (name, botDifficulty, avatarId, kind).
   * @param {number} seatIndex
   * @param {object} patch
   */
  updateSeat(seatIndex, patch) {
    this.send({ type: "update_seat", seatIndex, patch });
  }

  /** Starts the match from the lobby (host only). */
  startGame() {
    this.send({ type: "start_game" });
  }

  /** Starts an immediate rematch with the same seats & configuration. */
  rematch() {
    this.send({ type: "rematch" });
  }

  /** Returns the room from GAME_OVER or live game back to LOBBY. */
  returnToLobby() {
    this.send({ type: "return_to_lobby" });
  }

  /**
   * Dispatches a gameplay command (`declare_action`, `challenge`, `block`,
   * `pass`, `maarkaat_discard`, `maarkaat_claim_absent`, `balidhaan_escape`,
   * `choose_influence_loss`, `choose_exchange`).
   * @param {object} command - GameCommand
   */
  sendCommand(command) {
    this.send({ type: "game_command", command });
  }

  /**
   * Switches active hotseat viewer perspective in Pass & Play mode.
   * @param {string} playerId
   */
  passAndPlayFocus(playerId) {
    this.send({ type: "pass_and_play_focus", playerId });
  }

  /**
   * Sends a room chat message or quick court taunt emote.
   * @param {string} text
   * @param {boolean} [isEmote=false]
   */
  sendChat(text, isEmote = false) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return;
    this.send({ type: "send_chat", text: trimmed, isEmote: Boolean(isEmote) });
  }

  /**
   * Adjusts AI Spectator playback controls (`paused`, `speedMs`, `revealAll`).
   * @param {{ paused?: boolean, speedMs?: number, revealAll?: boolean }} patch
   */
  spectatorControl(patch = {}) {
    const msg = { type: "spectator_control" };
    if (typeof patch.paused === "boolean") msg.paused = patch.paused;
    if (typeof patch.speedMs === "number" && Number.isFinite(patch.speedMs)) {
      msg.speedMs = patch.speedMs;
    }
    if (typeof patch.revealAll === "boolean") msg.revealAll = patch.revealAll;
    this.send(msg);
  }

  /** Enters the skill-based ranked online matchmaking queue. */
  joinQueue({ desiredSize = 4, playerName, allowBotFill = true }) {
    this.send({
      type: "join_queue",
      desiredSize: desiredSize === 2 ? 2 : 4,
      playerName,
      allowBotFill: Boolean(allowBotFill),
    });
  }

  /** Leaves the ranked matchmaking queue. */
  leaveQueue() {
    this.send({ type: "leave_queue" });
  }

  /** Immediately launches queued match filling empty seats with ELO-matched bots. */
  queueFillBots() {
    this.send({ type: "queue_fill_bots" });
  }
}

export default NetworkClient;
