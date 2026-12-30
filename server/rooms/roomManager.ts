import type { AccountStore } from "../accounts/accountStore.ts";
import { BotBrainManager, type BotDecision } from "../ai/botEngine.ts";
import { INITIAL_ELO, type DarbarDatabase, type DbScheduledRoom } from "../db/database.ts";
import {
  BOT_NAMES,
  DEFAULT_HUMAN_NAMES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  buildDefaultSeats,
} from "../constants.ts";
import {
  applyCommand,
  createGame,
  getPendingResponderIds,
  handlePhaseTimeout,
  sanitizeGameState,
  type RngFn,
} from "../engine/gameEngine.ts";
import type {
  BotDifficulty,
  BotThoughtTelemetry,
  ChatMessage,
  ClientMessage,
  GameCommand,
  GameEvent,
  GameState,
  MatchConfig,
  PlayMode,
  PlayerProfile,
  PlayerState,
  RoomSnapshot,
  SeatConfig,
  ServerMessage,
  TwoPlayerVariant,
} from "../types.ts";

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

export interface ClientTransport {
  send(msg: ServerMessage): void;
  isOpen(): boolean;
}

export interface RoomManagerOptions {
  rng?: RngFn;
  accountStore?: AccountStore;
  db?: DarbarDatabase;
  emptyRoomTtlMs?: number;
}

export interface RoomSummary {
  exists: boolean;
  roomCode: string;
  inGame: boolean;
  playMode: PlayMode | null;
  totalSeats: number;
  openHumanSeats: number;
}

// ---------------------------------------------------------------------------
// Internal records & constants
// ---------------------------------------------------------------------------

interface ConnectionRecord {
  connectionId: string;
  transport: ClientTransport;
  clientId: string;
}

interface ClientRecord {
  clientId: string;
  name: string;
  connectionId: string | null;
  roomCode: string | null;
  accountId: string | null;
  accountUsername: string | null;
}

type TimerHandle = ReturnType<typeof setTimeout>;

interface RoomRecord {
  roomCode: string;
  hostClientId: string;
  config: MatchConfig;
  inGame: boolean;
  game: GameState | null;
  recordedMatchId: string | null;
  botBrain: BotBrainManager | null;
  memberClientIds: Set<string>;
  spectatorPaused: boolean;
  spectatorRevealAll: boolean;
  passAndPlayFocusPlayerId: string | null;
  chat: ChatMessage[];
  botTelemetry: BotThoughtTelemetry[];
  // Timers & window coordination
  activeWindowKey: string | null;
  botTimers: Map<string, TimerHandle>;
  plannedBotDecisions: Map<string, BotDecision>;
  phaseTimer: TimerHandle | null;
  phaseTimerDeadlineMs: number | null;
  pausedRemainingDeadlineMs: number | null;
  emptyCleanupTimer: TimerHandle | null;
}

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_LENGTH = 4;
const MAX_CHAT_HISTORY = 80;
const MAX_CHAT_LENGTH = 240;
const MAX_TELEMETRY_HISTORY = 40;
const MAX_NAME_LENGTH = 24;
const DEFAULT_EMPTY_ROOM_TTL_MS = 10 * 60 * 1000;

const VALID_PLAY_MODES: readonly PlayMode[] = [
  "solo",
  "online",
  "pass_and_play",
  "spectator",
];

const VALID_DIFFICULTIES: readonly BotDifficulty[] = [
  "easy",
  "intermediate",
  "expert",
  "grandmaster",
];

interface QueueEntry {
  clientId: string;
  playerName: string;
  accountId: string | null;
  accountUsername: string | null;
  avatarId: number;
  rating: number;
  desiredSize: 2 | 4;
  allowBotFill: boolean;
  joinedAt: number;
}

function difficultyForRating(rating: number): BotDifficulty {
  if (rating >= 1550) return "grandmaster";
  if (rating >= 1320) return "expert";
  if (rating >= 1080) return "intermediate";
  return "easy";
}

const VALID_TWO_PLAYER_VARIANTS: readonly TwoPlayerVariant[] = [
  "standard",
];

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

export function normalizeRoomCode(raw: string): string {
  const trimmed = String(raw ?? "").trim().toUpperCase();
  const withoutPrefix = trimmed.startsWith("DARBAR-")
    ? trimmed.slice(7)
    : trimmed;
  return withoutPrefix.replace(/[^A-Z0-9]/g, "");
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function stripControlChars(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    out += code < 32 || code === 127 ? " " : raw[i];
  }
  return out.trim();
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = stripControlChars(raw);
  if (!cleaned) return fallback;
  return cleaned.slice(0, MAX_NAME_LENGTH);
}

function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = stripControlChars(raw);
  return cleaned.slice(0, MAX_CHAT_LENGTH);
}

function sanitizeClientId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  if (!/^[a-zA-Z0-9._:-]+$/.test(trimmed)) return null;
  return trimmed;
}

function isPlayMode(value: unknown): value is PlayMode {
  return typeof value === "string" &&
    (VALID_PLAY_MODES as readonly string[]).includes(value);
}

function isBotDifficulty(value: unknown): value is BotDifficulty {
  return typeof value === "string" &&
    (VALID_DIFFICULTIES as readonly string[]).includes(value);
}

function isTwoPlayerVariant(value: unknown): value is TwoPlayerVariant {
  return typeof value === "string" &&
    (VALID_TWO_PLAYER_VARIANTS as readonly string[]).includes(value);
}

function normalizeAvatarId(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return ((fallback % 6) + 6) % 6;
  }
  const n = Math.floor(value);
  return ((n % 6) + 6) % 6;
}

function isResponseWindowPhase(phase: GameState["phase"]): boolean {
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

function computeWindowKey(state: GameState): string {
  const pa = state.pendingAction;
  return [
    state.matchId,
    state.turnNumber,
    state.phase,
    pa?.type ?? "",
    pa?.actorId ?? "",
    pa?.blockerId ?? "",
    pa?.actionChallengeResolved ? "1" : "0",
    pa?.queueIndex ?? 0,
    pa?.maarkaatDefenderId ?? "",
    state.pendingLoss?.playerId ?? "",
    state.pendingExchange?.playerId ?? "",
  ].join(":");
}

function pickUnusedBotName(existingSeats: SeatConfig[], index: number): string {
  const used = new Set(existingSeats.map((s) => s.name));
  for (const name of BOT_NAMES) {
    if (!used.has(name)) return name;
  }
  return BOT_NAMES[index % BOT_NAMES.length];
}

function isGenericHumanName(name: string): boolean {
  return name === "Samrat" || name === "Sovereign" || /^Player \d+$/.test(name);
}

function cloneSeats(seats: SeatConfig[]): SeatConfig[] {
  return seats.map((seat) => ({ ...seat }));
}

function cloneConfig(config: MatchConfig): MatchConfig {
  return {
    ...config,
    seats: cloneSeats(config.seats),
  };
}

function shuffleCopy<T>(items: readonly T[], rng: RngFn): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const r = clamp(rng(), 0, 0.9999999999999999);
    const j = Math.floor(r * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

// ---------------------------------------------------------------------------
// RoomManager
// ---------------------------------------------------------------------------

export class RoomManager {
  private readonly rng: RngFn;
  private readonly accountStore: AccountStore | null;
  private readonly db: DarbarDatabase | null;
  private readonly emptyRoomTtlMs: number;
  private readonly connections: Map<string, ConnectionRecord> = new Map();
  private readonly clients: Map<string, ClientRecord> = new Map();
  private readonly rooms: Map<string, RoomRecord> = new Map();
  private readonly queue: Map<string, QueueEntry> = new Map();
  private queueTicker: ReturnType<typeof setInterval> | null = null;
  private destroyed = false;

  constructor(options: RoomManagerOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.accountStore = options.accountStore ?? null;
    this.db = options.db ?? null;
    this.emptyRoomTtlMs = options.emptyRoomTtlMs ?? DEFAULT_EMPTY_ROOM_TTL_MS;
  }

  // -------------------------------------------------------------------------
  // Connection lifecycle
  // -------------------------------------------------------------------------

  /** Registers a new client transport and returns its opaque connectionId. */
  addConnection(transport: ClientTransport): string {
    const connectionId = crypto.randomUUID();
    const clientId = crypto.randomUUID();
    this.connections.set(connectionId, {
      connectionId,
      transport,
      clientId,
    });
    this.clients.set(clientId, {
      clientId,
      name: "Sovereign",
      connectionId,
      roomCode: null,
      accountId: null,
      accountUsername: null,
    });
    return connectionId;
  }

  /** Detaches a closed transport while preserving room seat ownership for reconnection. */
  removeConnection(connectionId: string): void {
    const conn = this.connections.get(connectionId);
    if (!conn) return;
    this.connections.delete(connectionId);

    const client = this.clients.get(conn.clientId);
    if (!client) return;

    // Only disconnect if this connection is still the active transport for the client.
    if (client.connectionId !== connectionId) {
      return;
    }
    client.connectionId = null;
    this.queue.delete(client.clientId);

    if (!client.roomCode) {
      this.clients.delete(client.clientId);
      return;
    }

    const room = this.rooms.get(client.roomCode);
    if (!room) {
      client.roomCode = null;
      this.clients.delete(client.clientId);
      return;
    }

    let seatChanged = false;
    for (const seat of room.config.seats) {
      if (seat.occupiedByClientId === client.clientId && seat.connected) {
        seat.connected = false;
        seatChanged = true;
      }
    }

    let gameChanged = false;
    if (room.game) {
      const playerId = this.findPlayerIdForClient(room, client.clientId);
      if (playerId) {
        const player = room.game.players.find((p) => p.id === playerId);
        if (player && player.connected) {
          player.connected = false;
          gameChanged = true;
        }
      }
    }

    if (seatChanged || gameChanged) {
      this.broadcastRoomUpdate(room);
      if (gameChanged && room.game) {
        this.broadcastGameState(room);
      }
    }

    this.scheduleEmptyCleanupIfNeeded(room);
  }

  /** Dispatches a validated ClientMessage for a connection. */
  handleMessage(connectionId: string, msg: ClientMessage): void {
    if (this.destroyed) return;
    const conn = this.connections.get(connectionId);
    if (!conn) return;

    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") {
      this.sendToConnection(connectionId, {
        type: "error",
        message: "Malformed message.",
        code: "MALFORMED_MESSAGE",
      });
      return;
    }

    switch (msg.type) {
      case "hello":
        this.handleHello(conn, msg);
        return;
      case "auth_session":
        this.handleAuthSession(conn, msg);
        return;
      case "link_seat_account":
        this.handleLinkSeatAccount(conn, msg);
        return;
      case "create_room":
        this.handleCreateRoom(conn, msg);
        return;
      case "join_room":
        this.handleJoinRoom(conn, msg);
        return;
      case "leave_room":
        this.handleLeaveRoom(conn);
        return;
      case "update_config":
        this.handleUpdateConfig(conn, msg);
        return;
      case "claim_seat":
        this.handleClaimSeat(conn, msg);
        return;
      case "update_seat":
        this.handleUpdateSeat(conn, msg);
        return;
      case "start_game":
        this.handleStartGame(conn);
        return;
      case "rematch":
        this.handleRematch(conn);
        return;
      case "return_to_lobby":
        this.handleReturnToLobby(conn);
        return;
      case "game_command":
        this.handleGameCommand(conn, msg);
        return;
      case "pass_and_play_focus":
        this.handlePassAndPlayFocus(conn, msg);
        return;
      case "send_chat":
        this.handleSendChat(conn, msg);
        return;
      case "spectator_control":
        this.handleSpectatorControl(conn, msg);
        return;
      case "join_queue":
        this.handleJoinQueue(conn, msg);
        return;
      case "leave_queue":
        this.handleLeaveQueue(conn);
        return;
      case "queue_fill_bots":
        this.handleQueueFillBots(conn);
        return;
      default: {
        const _exhaustive: never = msg;
        this.sendToConnection(connectionId, {
          type: "error",
          message: `Unknown message type: ${String(_exhaustive)}.`,
          code: "UNKNOWN_MESSAGE",
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Public inspection & teardown
  // -------------------------------------------------------------------------

  getActiveRoomCount(): number {
    return this.rooms.size;
  }

  getRoomSummary(rawCode: string): RoomSummary {
    const normalized = normalizeRoomCode(rawCode);
    const room = this.rooms.get(normalized);
    if (!room) {
      return {
        exists: false,
        roomCode: normalized,
        inGame: false,
        playMode: null,
        totalSeats: 0,
        openHumanSeats: 0,
      };
    }

    const openHumanSeats =
      room.config.playMode === "online" || room.config.playMode === "solo"
        ? room.config.seats.filter(
          (s) => s.kind === "human" && s.occupiedByClientId === null,
        ).length
        : 0;

    return {
      exists: true,
      roomCode: room.roomCode,
      inGame: room.inGame,
      playMode: room.config.playMode,
      totalSeats: room.config.seats.length,
      openHumanSeats,
    };
  }

  /** Propagates display name / avatar updates from PATCH /api/auth/me to active clients and lobby seats. */
  syncAccountProfile(profile: PlayerProfile): void {
    for (const client of this.clients.values()) {
      if (client.accountId === profile.id) {
        client.accountUsername = profile.username;
        client.name = profile.displayName;
      }
    }

    for (const room of this.rooms.values()) {
      if (room.inGame) continue;
      let changed = false;
      for (const seat of room.config.seats) {
        if (seat.kind === "human" && seat.accountId === profile.id) {
          seat.name = profile.displayName;
          seat.avatarId = profile.avatarId;
          seat.accountUsername = profile.username;
          changed = true;
        }
      }
      if (changed) {
        this.broadcastRoomUpdate(room);
      }
    }
  }

  /** Stops all timers and clears all rooms & connections (zero leaked handles). */
  destroy(): void {
    this.destroyed = true;
    if (this.queueTicker !== null) {
      clearInterval(this.queueTicker);
      this.queueTicker = null;
    }
    this.queue.clear();
    for (const room of this.rooms.values()) {
      this.clearAllRoomTimers(room);
    }
    this.rooms.clear();
    this.connections.clear();
    this.clients.clear();
  }

  // -------------------------------------------------------------------------
  // Skill-based Online Matchmaking Queue
  // -------------------------------------------------------------------------

  private ensureQueueTicker(): void {
    if (this.queueTicker !== null || this.destroyed) return;
    this.queueTicker = setInterval(() => {
      if (this.destroyed || this.queue.size === 0) {
        if (this.queueTicker !== null) {
          clearInterval(this.queueTicker);
          this.queueTicker = null;
        }
        return;
      }
      this.processMatchmakingQueue();
      this.broadcastQueueStatuses();
    }, 1000);
  }

  private getWindowForWait(waitedSec: number): number {
    return Math.min(1000, 150 + Math.floor(waitedSec / 5) * 75);
  }

  private handleJoinQueue(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "join_queue" }>,
  ): void {
    const client = this.clients.get(conn.clientId);
    if (!client) return;
    if (client.roomCode) {
      this.leaveCurrentRoom(client);
    }
    const profile = this.getClientProfile(client);
    const desiredSize: 2 | 4 = msg.desiredSize === 2 ? 2 : 4;
    const rating = profile?.rating ?? INITIAL_ELO;
    const playerName = profile
      ? profile.displayName
      : sanitizeName(msg.playerName, client.name || "Samrat");
    client.name = playerName;

    this.queue.set(client.clientId, {
      clientId: client.clientId,
      playerName,
      accountId: profile?.id ?? null,
      accountUsername: profile?.username ?? null,
      avatarId: profile?.avatarId ?? Math.floor(this.rng() * 6),
      rating,
      desiredSize,
      allowBotFill: Boolean(msg.allowBotFill),
      joinedAt: Date.now(),
    });

    this.ensureQueueTicker();
    this.processMatchmakingQueue();
    this.broadcastQueueStatuses();
  }

  private handleLeaveQueue(conn: ConnectionRecord): void {
    const client = this.clients.get(conn.clientId);
    if (!client) return;
    this.queue.delete(client.clientId);
    this.sendToClient(client.clientId, {
      type: "queue_status",
      status: {
        inQueue: false,
        desiredSize: 4,
        rating: this.getClientProfile(client)?.rating ?? INITIAL_ELO,
        windowRange: 150,
        waitingCount: this.queue.size,
        waitedSec: 0,
        allowBotFill: false,
      },
    });
    this.broadcastQueueStatuses();
  }

  private handleQueueFillBots(conn: ConnectionRecord): void {
    const entry = this.queue.get(conn.clientId);
    if (!entry) return;
    const sameSize = Array.from(this.queue.values()).filter(
      (e) => e.desiredSize === entry.desiredSize,
    );
    const group = sameSize.slice(0, entry.desiredSize);
    this.launchRankedMatch(group, entry.desiredSize);
  }

  private processMatchmakingQueue(): void {
    const now = Date.now();
    for (const size of [2, 4] as const) {
      const candidates = Array.from(this.queue.values())
        .filter((e) => e.desiredSize === size)
        .sort((a, b) => a.rating - b.rating);

      // Try pairing players within expanding ELO windows
      const used = new Set<string>();
      for (let i = 0; i <= candidates.length - size; i++) {
        if (used.has(candidates[i].clientId)) continue;
        const group = candidates.slice(i, i + size);
        if (group.some((e) => used.has(e.clientId))) continue;
        const spread = group[group.length - 1].rating - group[0].rating;
        const maxAllowed = Math.max(
          ...group.map((e) => this.getWindowForWait((now - e.joinedAt) / 1000)),
        );
        if (spread <= maxAllowed) {
          for (const g of group) used.add(g.clientId);
          this.launchRankedMatch(group, size);
        }
      }

      // Optional auto bot-fill after 15 seconds if opted in
      for (const entry of candidates) {
        if (used.has(entry.clientId) || !this.queue.has(entry.clientId)) continue;
        if (entry.allowBotFill && (now - entry.joinedAt) >= 15_000) {
          const group = Array.from(this.queue.values())
            .filter((e) => e.desiredSize === size && !used.has(e.clientId))
            .slice(0, size);
          if (group.length > 0) {
            for (const g of group) used.add(g.clientId);
            this.launchRankedMatch(group, size);
          }
        }
      }
    }
  }

  private launchRankedMatch(group: QueueEntry[], size: 2 | 4): void {
    if (group.length === 0) return;
    const avgRating = group.reduce((s, e) => s + e.rating, 0) / group.length;
    const botDiff = difficultyForRating(avgRating);
    const seats: SeatConfig[] = [];

    group.forEach((entry, i) => {
      this.queue.delete(entry.clientId);
      seats.push({
        seatIndex: i,
        kind: "human",
        name: entry.playerName,
        botDifficulty: botDiff,
        avatarId: i % 6,
        occupiedByClientId: entry.clientId,
        connected: this.isClientConnected(entry.clientId),
        isHost: i === 0,
        accountId: entry.accountId,
        accountUsername: entry.accountUsername,
      });
    });

    for (let b = seats.length; b < size; b++) {
      seats.push({
        seatIndex: b,
        kind: "bot",
        name: pickUnusedBotName(seats, b),
        botDifficulty: botDiff,
        avatarId: b % 6,
        occupiedByClientId: null,
        connected: true,
      });
    }

    const roomCode = this.generateUniqueRoomCode();
    const room: RoomRecord = {
      roomCode,
      hostClientId: group[0].clientId,
      config: {
        playMode: "online",
        seats,
        twoPlayerVariant: "standard",
        responseTimerSec: 15,
        showCardTracker: true,
        botSpeedMs: 1100,
        ranked: true,
      },
      inGame: false,
      game: null,
      recordedMatchId: null,
      botBrain: null,
      memberClientIds: new Set(group.map((g) => g.clientId)),
      spectatorPaused: false,
      spectatorRevealAll: false,
      passAndPlayFocusPlayerId: null,
      chat: [],
      botTelemetry: [],
      activeWindowKey: null,
      botTimers: new Map(),
      plannedBotDecisions: new Map(),
      phaseTimer: null,
      phaseTimerDeadlineMs: null,
      pausedRemainingDeadlineMs: null,
      emptyCleanupTimer: null,
    };
    this.rooms.set(roomCode, room);

    for (const g of group) {
      const client = this.clients.get(g.clientId);
      if (client) client.roomCode = roomCode;
      this.sendToClient(g.clientId, {
        type: "queue_matched",
        roomCode,
        ranked: true,
      });
    }

    this.broadcastRoomUpdate(room);
    this.startMatchInternal(room);
  }

  private broadcastQueueStatuses(): void {
    const now = Date.now();
    for (const entry of this.queue.values()) {
      const waitedSec = Math.max(0, Math.floor((now - entry.joinedAt) / 1000));
      const sameCount = Array.from(this.queue.values()).filter(
        (e) => e.desiredSize === entry.desiredSize,
      ).length;
      this.sendToClient(entry.clientId, {
        type: "queue_status",
        status: {
          inQueue: true,
          desiredSize: entry.desiredSize,
          rating: entry.rating,
          windowRange: this.getWindowForWait(waitedSec),
          waitingCount: sameCount,
          waitedSec,
          allowBotFill: entry.allowBotFill,
        },
      });
    }
  }

  /** Creates or returns the live online room backing a scheduled game room. */
  ensureRoomForSchedule(sched: DbScheduledRoom): string {
    if (sched.roomCode && this.rooms.has(sched.roomCode)) {
      return sched.roomCode;
    }
    const roomCode = this.generateUniqueRoomCode();
    const seats: SeatConfig[] = [];
    for (let i = 0; i < sched.maxPlayers; i++) {
      const mem = sched.members[i];
      if (mem) {
        seats.push({
          seatIndex: i,
          kind: "human",
          name: mem.name,
          botDifficulty: sched.botDifficulty,
          avatarId: i % 6,
          occupiedByClientId: null,
          connected: false,
          isHost: i === 0,
          accountId: mem.accountId,
        });
      } else if (sched.fillWithBots) {
        seats.push({
          seatIndex: i,
          kind: "bot",
          name: pickUnusedBotName(seats, i),
          botDifficulty: sched.botDifficulty,
          avatarId: i % 6,
          occupiedByClientId: null,
          connected: true,
        });
      } else {
        seats.push({
          seatIndex: i,
          kind: "human",
          name: DEFAULT_HUMAN_NAMES[i] ?? `Player ${i + 1}`,
          botDifficulty: sched.botDifficulty,
          avatarId: i % 6,
          occupiedByClientId: null,
          connected: false,
        });
      }
    }

    const room: RoomRecord = {
      roomCode,
      hostClientId: `schedule:${sched.code}`,
      config: {
        playMode: "online",
        seats,
        twoPlayerVariant: "standard",
        responseTimerSec: sched.responseTimerSec,
        showCardTracker: true,
        botSpeedMs: 1150,
        ranked: sched.ranked,
      },
      inGame: false,
      game: null,
      recordedMatchId: null,
      botBrain: null,
      memberClientIds: new Set(),
      spectatorPaused: false,
      spectatorRevealAll: false,
      passAndPlayFocusPlayerId: null,
      chat: [],
      botTelemetry: [],
      activeWindowKey: null,
      botTimers: new Map(),
      plannedBotDecisions: new Map(),
      phaseTimer: null,
      phaseTimerDeadlineMs: null,
      pausedRemainingDeadlineMs: null,
      emptyCleanupTimer: null,
    };
    this.rooms.set(roomCode, room);
    if (this.db) {
      this.db.updateScheduledRoomStatus(sched.code, "open", roomCode);
    }
    return roomCode;
  }

  // -------------------------------------------------------------------------
  // Message handlers
  // -------------------------------------------------------------------------

  private handleHello(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "hello" }>,
  ): void {
    const requestedId = sanitizeClientId(msg.clientId);
    const oldTempClientId = conn.clientId;

    if (requestedId && requestedId !== oldTempClientId) {
      const tempClient = this.clients.get(oldTempClientId);
      const existing = this.clients.get(requestedId);

      if (existing) {
        // Detach any stale connection pointing to the restored clientId so its
        // eventual onclose never disconnects this freshly reattached transport.
        if (
          existing.connectionId &&
          existing.connectionId !== conn.connectionId
        ) {
          this.connections.delete(existing.connectionId);
        }
        existing.connectionId = conn.connectionId;
        if (msg.playerName) {
          existing.name = sanitizeName(msg.playerName, existing.name);
        }
        conn.clientId = requestedId;
        if (tempClient && !tempClient.roomCode) {
          this.clients.delete(oldTempClientId);
        }
      } else {
        // Adopt the client's persisted ID as a brand-new record.
        const name = sanitizeName(
          msg.playerName,
          tempClient?.name ?? "Sovereign",
        );
        this.clients.set(requestedId, {
          clientId: requestedId,
          name,
          connectionId: conn.connectionId,
          roomCode: null,
          accountId: tempClient?.accountId ?? null,
          accountUsername: tempClient?.accountUsername ?? null,
        });
        conn.clientId = requestedId;
        if (tempClient && !tempClient.roomCode) {
          this.clients.delete(oldTempClientId);
        }
      }
    } else {
      const current = this.clients.get(conn.clientId);
      if (current && msg.playerName) {
        current.name = sanitizeName(msg.playerName, current.name);
      }
    }

    const client = this.clients.get(conn.clientId)!;
    const prevAccountId = client.accountId;

    // Resolve sessionToken if provided; otherwise preserve/refresh any existing client account binding.
    let profile: PlayerProfile | null = null;
    const hasExplicitToken = msg.sessionToken !== undefined;
    if (hasExplicitToken) {
      profile = msg.sessionToken && this.accountStore
        ? this.accountStore.getAccountByToken(msg.sessionToken)
        : null;
      if (profile) {
        client.accountId = profile.id;
        client.accountUsername = profile.username;
        client.name = profile.displayName;
      } else {
        client.accountId = null;
        client.accountUsername = null;
      }
    } else if (client.accountId && this.accountStore) {
      profile = this.accountStore.getAccountById(client.accountId);
      if (profile) {
        client.accountUsername = profile.username;
        client.name = profile.displayName;
      } else {
        client.accountId = null;
        client.accountUsername = null;
      }
    }

    this.sendToClient(client.clientId, {
      type: "welcome",
      clientId: client.clientId,
      account: profile ?? null,
    });

    // Re-attach to any active room this client belonged to.
    if (client.roomCode) {
      const room = this.rooms.get(client.roomCode);
      if (!room) {
        client.roomCode = null;
        return;
      }

      this.cancelEmptyCleanup(room);
      room.memberClientIds.add(client.clientId);

      for (const seat of room.config.seats) {
        if (seat.occupiedByClientId === client.clientId) {
          seat.connected = true;
        }
      }

      // Keep lobby seat metadata consistent with authenticated account on reconnect.
      if (!room.inGame && (profile !== null || hasExplicitToken)) {
        this.applyAuthChangeToLobbySeats(room, client, prevAccountId, profile);
      }

      if (room.game) {
        const playerId = this.findPlayerIdForClient(room, client.clientId);
        if (playerId) {
          const player = room.game.players.find((p) => p.id === playerId);
          if (player) {
            player.connected = true;
          }
        }
      }

      this.broadcastRoomUpdate(room);
      if (room.game) {
        this.broadcastGameState(room);
      }
    }
  }

  private handleAuthSession(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "auth_session" }>,
  ): void {
    const client = this.clients.get(conn.clientId);
    if (!client) return;

    const prevAccountId = client.accountId;
    const profile = msg.sessionToken && this.accountStore
      ? this.accountStore.getAccountByToken(msg.sessionToken)
      : null;

    if (profile) {
      client.accountId = profile.id;
      client.accountUsername = profile.username;
      client.name = profile.displayName;
    } else {
      client.accountId = null;
      client.accountUsername = null;
    }

    if (client.roomCode) {
      const room = this.rooms.get(client.roomCode);
      if (room && !room.inGame) {
        this.applyAuthChangeToLobbySeats(room, client, prevAccountId, profile);
        this.broadcastRoomUpdate(room);
      }
    }

    this.sendToClient(client.clientId, {
      type: "auth_state",
      account: profile,
    });
  }

  private handleLinkSeatAccount(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "link_seat_account" }>,
  ): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (room.hostClientId !== client.clientId) {
      this.sendError(
        client.clientId,
        "Only the room host can link accounts to seats.",
        "HOST_ONLY",
      );
      return;
    }
    if (room.inGame) {
      this.sendError(
        client.clientId,
        "Cannot change linked seat accounts while a game is in progress.",
        "GAME_IN_PROGRESS",
      );
      return;
    }

    const seat = room.config.seats.find((s) => s.seatIndex === msg.seatIndex);
    if (!seat) {
      this.sendError(client.clientId, "Seat does not exist.", "INVALID_SEAT");
      return;
    }
    if (seat.kind !== "human") {
      this.sendError(
        client.clientId,
        "Only human seats can be linked to a player account.",
        "SEAT_IS_BOT",
      );
      return;
    }

    if (msg.accountId === null) {
      seat.accountId = null;
      seat.accountUsername = null;
      if (!seat.occupiedByClientId) {
        seat.name = DEFAULT_HUMAN_NAMES[seat.seatIndex] ??
          `Player ${seat.seatIndex + 1}`;
      }
      this.broadcastRoomUpdate(room);
      return;
    }

    if (!this.accountStore || typeof msg.accountId !== "string") {
      this.sendError(
        client.clientId,
        "Account not found.",
        "ACCOUNT_NOT_FOUND",
      );
      return;
    }

    const profile = this.accountStore.getAccountById(msg.accountId);
    if (!profile) {
      this.sendError(
        client.clientId,
        "Account not found.",
        "ACCOUNT_NOT_FOUND",
      );
      return;
    }

    if (
      this.isAccountTakenByAnotherSeat(
        room.config.seats,
        profile.id,
        seat.seatIndex,
      )
    ) {
      this.sendError(
        client.clientId,
        "That account is already linked to another seat in this room.",
        "ACCOUNT_ALREADY_SEATED",
      );
      return;
    }

    seat.accountId = profile.id;
    seat.accountUsername = profile.username;
    seat.name = profile.displayName;
    seat.avatarId = profile.avatarId;
    this.broadcastRoomUpdate(room);
  }

  private handleCreateRoom(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "create_room" }>,
  ): void {
    const client = this.clients.get(conn.clientId);
    if (!client) return;

    if (client.roomCode) {
      this.leaveCurrentRoom(client);
    }

    const hostProfile = this.getClientProfile(client);
    const hostName = hostProfile
      ? hostProfile.displayName
      : sanitizeName(msg.playerName, client.name || "Sovereign");
    client.name = hostName;

    const normalized = this.buildInitialConfig(
      msg.config,
      hostName,
      client.clientId,
      hostProfile,
    );
    if (!normalized.ok) {
      this.sendError(client.clientId, normalized.error, "INVALID_CONFIG");
      return;
    }

    const roomCode = this.generateUniqueRoomCode();
    const room: RoomRecord = {
      roomCode,
      hostClientId: client.clientId,
      config: normalized.config,
      inGame: false,
      game: null,
      recordedMatchId: null,
      botBrain: null,
      memberClientIds: new Set([client.clientId]),
      spectatorPaused: false,
      spectatorRevealAll: false,
      passAndPlayFocusPlayerId: null,
      chat: [],
      botTelemetry: [],
      activeWindowKey: null,
      botTimers: new Map(),
      plannedBotDecisions: new Map(),
      phaseTimer: null,
      phaseTimerDeadlineMs: null,
      pausedRemainingDeadlineMs: null,
      emptyCleanupTimer: null,
    };

    this.rooms.set(roomCode, room);
    client.roomCode = roomCode;
    this.broadcastRoomUpdate(room);
  }

  private handleJoinRoom(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "join_room" }>,
  ): void {
    const client = this.clients.get(conn.clientId);
    if (!client) return;

    const normalizedCode = normalizeRoomCode(msg.roomCode);
    const room = this.rooms.get(normalizedCode);
    if (!room) {
      this.sendError(
        client.clientId,
        `Room "${normalizedCode || msg.roomCode}" was not found.`,
        "ROOM_NOT_FOUND",
      );
      return;
    }

    if (client.roomCode && client.roomCode !== room.roomCode) {
      this.leaveCurrentRoom(client);
    }

    const clientProfile = this.getClientProfile(client);
    const joinName = clientProfile
      ? clientProfile.displayName
      : sanitizeName(msg.playerName, client.name || "Challenger");
    client.name = joinName;

    this.cancelEmptyCleanup(room);
    room.memberClientIds.add(client.clientId);
    client.roomCode = room.roomCode;

    // Check if client already owns a seat in this room (e.g., reconnect/rejoin).
    const existingSeat = room.config.seats.find(
      (s) => s.occupiedByClientId === client.clientId,
    );

    if (existingSeat) {
      existingSeat.connected = true;
      if (!room.inGame) {
        if (
          clientProfile &&
          !this.isAccountTakenByAnotherSeat(
            room.config.seats,
            clientProfile.id,
            existingSeat.seatIndex,
          )
        ) {
          existingSeat.accountId = clientProfile.id;
          existingSeat.accountUsername = clientProfile.username;
          existingSeat.name = clientProfile.displayName;
          existingSeat.avatarId = clientProfile.avatarId;
          client.name = clientProfile.displayName;
        } else if (msg.playerName) {
          existingSeat.name = joinName;
        }
      }
      if (room.game) {
        const player = room.game.players.find(
          (p) => p.seatIndex === existingSeat.seatIndex,
        );
        if (player) player.connected = true;
      }
    } else if (
      !room.inGame &&
      (room.config.playMode === "online" || room.config.playMode === "solo")
    ) {
      const preferred =
        typeof msg.preferredSeatIndex === "number"
          ? room.config.seats.find(
            (s) =>
              s.seatIndex === msg.preferredSeatIndex &&
              s.kind === "human" &&
              s.occupiedByClientId === null,
          )
          : undefined;
      const openSeat = preferred ??
        room.config.seats.find(
          (s) => s.kind === "human" && s.occupiedByClientId === null,
        );
      if (openSeat) {
        if (room.hostClientId.startsWith("schedule:")) {
          room.hostClientId = client.clientId;
        }
        openSeat.occupiedByClientId = client.clientId;
        openSeat.connected = true;
        openSeat.isHost = room.hostClientId === client.clientId;

        if (
          clientProfile &&
          !this.isAccountTakenByAnotherSeat(
            room.config.seats,
            clientProfile.id,
            openSeat.seatIndex,
          )
        ) {
          openSeat.accountId = clientProfile.id;
          openSeat.accountUsername = clientProfile.username;
          openSeat.name = clientProfile.displayName;
          openSeat.avatarId = clientProfile.avatarId;
          client.name = clientProfile.displayName;
        } else {
          openSeat.accountId = null;
          openSeat.accountUsername = null;
          // Avoid colliding display names (e.g. second browser tab sharing default "Sovereign" or same account)
          const usedNames = new Set(
            room.config.seats
              .filter(
                (s) =>
                  s !== openSeat &&
                  (s.kind === "bot" || s.occupiedByClientId !== null),
              )
              .map((s) => s.name.trim().toLowerCase()),
          );
          let assignedName = joinName;
          if (usedNames.has(assignedName.toLowerCase())) {
            const fallback = openSeat.name &&
                !usedNames.has(openSeat.name.trim().toLowerCase())
              ? openSeat.name
              : `Player ${openSeat.seatIndex + 1}`;
            assignedName = fallback;
          }
          openSeat.name = assignedName;
          client.name = assignedName;
        }
      }
    }

    this.broadcastRoomUpdate(room);
    if (room.game) {
      this.sendGameStateToClient(room, client.clientId);
    }
  }

  private handleLeaveRoom(conn: ConnectionRecord): void {
    const client = this.clients.get(conn.clientId);
    if (!client || !client.roomCode) return;
    this.leaveCurrentRoom(client);
  }

  private handleUpdateConfig(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "update_config" }>,
  ): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (room.hostClientId !== client.clientId) {
      this.sendError(
        client.clientId,
        "Only the room host can update match configuration.",
        "HOST_ONLY",
      );
      return;
    }
    if (room.inGame) {
      this.sendError(
        client.clientId,
        "Cannot change match configuration while a game is in progress.",
        "GAME_IN_PROGRESS",
      );
      return;
    }

    const patch = msg.config ?? {};
    const nextPlayMode = patch.playMode !== undefined
      ? (isPlayMode(patch.playMode) ? patch.playMode : null)
      : room.config.playMode;
    if (!nextPlayMode) {
      this.sendError(client.clientId, "Invalid play mode.", "INVALID_CONFIG");
      return;
    }

    const nextTwoPlayerVariant = patch.twoPlayerVariant !== undefined
      ? (isTwoPlayerVariant(patch.twoPlayerVariant)
        ? patch.twoPlayerVariant
        : null)
      : room.config.twoPlayerVariant;
    if (!nextTwoPlayerVariant) {
      this.sendError(
        client.clientId,
        "Invalid 2-player variant.",
        "INVALID_CONFIG",
      );
      return;
    }

    let rawSeats: SeatConfig[];
    if (patch.seats !== undefined) {
      if (
        !Array.isArray(patch.seats) ||
        patch.seats.length < MIN_PLAYERS ||
        patch.seats.length > MAX_PLAYERS
      ) {
        this.sendError(
          client.clientId,
          `Darbar requires between ${MIN_PLAYERS} and ${MAX_PLAYERS} seats.`,
          "INVALID_SEAT_COUNT",
        );
        return;
      }
      rawSeats = patch.seats;
    } else {
      rawSeats = room.config.seats;
    }

    const nextSeats = this.reconcileSeatsForConfigUpdate(
      room,
      rawSeats,
      nextPlayMode,
    );

    const nextResponseTimerSec =
      typeof patch.responseTimerSec === "number" &&
        Number.isFinite(patch.responseTimerSec)
        ? clamp(Math.round(patch.responseTimerSec), 0, 60)
        : nextPlayMode === "pass_and_play" &&
            room.config.playMode !== "pass_and_play"
        ? 0
        : room.config.responseTimerSec;

    const nextShowCardTracker = typeof patch.showCardTracker === "boolean"
      ? patch.showCardTracker
      : room.config.showCardTracker;

    const nextBotSpeedMs =
      typeof patch.botSpeedMs === "number" && Number.isFinite(patch.botSpeedMs)
        ? clamp(Math.round(patch.botSpeedMs), 0, 5000)
        : room.config.botSpeedMs;

    room.config = {
      playMode: nextPlayMode,
      seats: nextSeats,
      twoPlayerVariant: nextTwoPlayerVariant,
      responseTimerSec: nextResponseTimerSec,
      showCardTracker: nextShowCardTracker,
      botSpeedMs: nextBotSpeedMs,
    };

    this.broadcastRoomUpdate(room);
  }

  private handleClaimSeat(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "claim_seat" }>,
  ): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (room.inGame) {
      this.sendError(
        client.clientId,
        "Cannot switch seats after the match has started.",
        "GAME_IN_PROGRESS",
      );
      return;
    }
    if (
      room.config.playMode === "spectator" ||
      room.config.playMode === "pass_and_play"
    ) {
      this.sendError(
        client.clientId,
        "Seat claiming is only available in Online or Solo rooms.",
        "INVALID_MODE",
      );
      return;
    }

    const target = room.config.seats.find(
      (s) => s.seatIndex === msg.seatIndex,
    );
    if (!target) {
      this.sendError(client.clientId, "Seat does not exist.", "INVALID_SEAT");
      return;
    }
    if (target.kind !== "human") {
      this.sendError(
        client.clientId,
        "Cannot claim a Bot seat. Ask the host to switch it to Human first.",
        "SEAT_IS_BOT",
      );
      return;
    }
    if (
      target.occupiedByClientId !== null &&
      target.occupiedByClientId !== client.clientId
    ) {
      this.sendError(
        client.clientId,
        "That seat is already occupied by another player.",
        "SEAT_TAKEN",
      );
      return;
    }

    const updatedName = msg.playerName
      ? sanitizeName(msg.playerName, client.name)
      : client.name;
    client.name = updatedName;

    // Free any previous seat held by this client.
    for (const seat of room.config.seats) {
      if (
        seat.occupiedByClientId === client.clientId &&
        seat.seatIndex !== target.seatIndex
      ) {
        seat.occupiedByClientId = null;
        seat.connected = false;
        seat.isHost = false;
        seat.accountId = null;
        seat.accountUsername = null;
        seat.name = DEFAULT_HUMAN_NAMES[seat.seatIndex] ??
          `Player ${seat.seatIndex + 1}`;
      }
    }

    target.occupiedByClientId = client.clientId;
    target.connected = true;
    target.isHost = room.hostClientId === client.clientId;

    const clientProfile = this.getClientProfile(client);
    if (
      clientProfile &&
      !this.isAccountTakenByAnotherSeat(
        room.config.seats,
        clientProfile.id,
        target.seatIndex,
      )
    ) {
      target.accountId = clientProfile.id;
      target.accountUsername = clientProfile.username;
      target.name = clientProfile.displayName;
      target.avatarId = clientProfile.avatarId;
      client.name = clientProfile.displayName;
    } else {
      target.accountId = null;
      target.accountUsername = null;
      target.name = updatedName;
    }

    this.broadcastRoomUpdate(room);
  }

  private handleUpdateSeat(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "update_seat" }>,
  ): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (room.inGame) {
      this.sendError(
        client.clientId,
        "Cannot modify seats while a game is in progress.",
        "GAME_IN_PROGRESS",
      );
      return;
    }

    const seat = room.config.seats.find((s) => s.seatIndex === msg.seatIndex);
    if (!seat) {
      this.sendError(client.clientId, "Seat does not exist.", "INVALID_SEAT");
      return;
    }

    const isHost = room.hostClientId === client.clientId;
    const isOwnSeat = seat.occupiedByClientId === client.clientId;
    if (!isHost && !isOwnSeat) {
      this.sendError(
        client.clientId,
        "You can only edit your own seat.",
        "UNAUTHORIZED",
      );
      return;
    }

    const patch = msg.patch ?? {};
    if (!isHost && (patch.kind !== undefined || patch.botDifficulty !== undefined)) {
      this.sendError(
        client.clientId,
        "Only the host can change seat type or bot difficulty.",
        "HOST_ONLY",
      );
      return;
    }

    if (patch.kind !== undefined) {
      if (patch.kind !== "human" && patch.kind !== "bot") {
        this.sendError(client.clientId, "Invalid seat kind.", "INVALID_CONFIG");
        return;
      }
      if (room.config.playMode === "spectator" && patch.kind === "human") {
        this.sendError(
          client.clientId,
          "Spectator Arena only allows Bot seats. Change play mode to add Humans.",
          "INVALID_CONFIG",
        );
        return;
      }
      if (patch.kind !== seat.kind) {
        seat.kind = patch.kind;
        if (patch.kind === "bot") {
          seat.occupiedByClientId = null;
          seat.connected = true;
          seat.isHost = false;
          seat.accountId = null;
          seat.accountUsername = null;
          if (!patch.name && (isGenericHumanName(seat.name) || !seat.name)) {
            seat.name = pickUnusedBotName(room.config.seats, seat.seatIndex);
          }
        } else {
          seat.occupiedByClientId = null;
          seat.connected = room.config.playMode === "pass_and_play";
          seat.isHost = false;
          seat.accountId = null;
          seat.accountUsername = null;
          if (
            !patch.name &&
            (BOT_NAMES.includes(seat.name) || !seat.name)
          ) {
            seat.name = DEFAULT_HUMAN_NAMES[seat.seatIndex] ??
              `Player ${seat.seatIndex + 1}`;
          }
          // If host in solo/online has no human seat yet, auto-assign host to this seat.
          if (
            (room.config.playMode === "solo" ||
              room.config.playMode === "online") &&
            !room.config.seats.some(
              (s) => s.occupiedByClientId === room.hostClientId,
            )
          ) {
            const hostClient = this.clients.get(room.hostClientId);
            const hostProfile = hostClient
              ? this.getClientProfile(hostClient)
              : null;
            seat.occupiedByClientId = room.hostClientId;
            seat.connected = this.isClientConnected(room.hostClientId);
            seat.isHost = true;
            if (
              hostProfile &&
              !this.isAccountTakenByAnotherSeat(
                room.config.seats,
                hostProfile.id,
                seat.seatIndex,
              )
            ) {
              seat.accountId = hostProfile.id;
              seat.accountUsername = hostProfile.username;
              seat.avatarId = hostProfile.avatarId;
              if (!patch.name) {
                seat.name = hostProfile.displayName;
              }
            } else if (!patch.name && hostClient) {
              seat.name = hostClient.name;
            }
          }
        }
      }
    }

    if (patch.botDifficulty !== undefined) {
      if (!isBotDifficulty(patch.botDifficulty)) {
        this.sendError(
          client.clientId,
          "Invalid bot difficulty.",
          "INVALID_CONFIG",
        );
        return;
      }
      seat.botDifficulty = patch.botDifficulty;
    }

    if (patch.name !== undefined) {
      const fallback = seat.kind === "bot"
        ? pickUnusedBotName(room.config.seats, seat.seatIndex)
        : DEFAULT_HUMAN_NAMES[seat.seatIndex] ??
          `Player ${seat.seatIndex + 1}`;
      seat.name = sanitizeName(patch.name, fallback);
      if (seat.occupiedByClientId === client.clientId) {
        client.name = seat.name;
      }
    }

    if (patch.avatarId !== undefined) {
      seat.avatarId = normalizeAvatarId(patch.avatarId, seat.avatarId);
    }

    this.broadcastRoomUpdate(room);
  }

  private handleStartGame(conn: ConnectionRecord): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (room.hostClientId !== client.clientId) {
      this.sendError(
        client.clientId,
        "Only the room host can start the match.",
        "HOST_ONLY",
      );
      return;
    }
    if (room.inGame) {
      this.sendError(
        client.clientId,
        "A match is already in progress.",
        "GAME_IN_PROGRESS",
      );
      return;
    }

    if (
      room.config.seats.length < MIN_PLAYERS ||
      room.config.seats.length > MAX_PLAYERS
    ) {
      this.sendError(
        client.clientId,
        `Darbar requires between ${MIN_PLAYERS} and ${MAX_PLAYERS} seats.`,
        "INVALID_SEAT_COUNT",
      );
      return;
    }

    if (room.config.playMode === "online") {
      const openHumanCount = room.config.seats.filter(
        (s) => s.kind === "human" && s.occupiedByClientId === null,
      ).length;
      if (openHumanCount > 0) {
        this.sendError(
          client.clientId,
          `Waiting for ${openHumanCount} more human player(s) to join, or switch empty seats to Bots`,
          "WAITING_FOR_PLAYERS",
        );
        return;
      }
    } else if (room.config.playMode === "solo") {
      // Ensure host claims the first human seat if any human seat exists and host has none.
      const hostHasSeat = room.config.seats.some(
        (s) => s.occupiedByClientId === room.hostClientId,
      );
      if (!hostHasSeat) {
        const openHuman = room.config.seats.find(
          (s) => s.kind === "human" && s.occupiedByClientId === null,
        );
        if (openHuman) {
          openHuman.occupiedByClientId = room.hostClientId;
          openHuman.connected = true;
          openHuman.isHost = true;
          const hostClient = this.clients.get(room.hostClientId);
          const hostProfile = hostClient
            ? this.getClientProfile(hostClient)
            : null;
          if (
            hostProfile &&
            !this.isAccountTakenByAnotherSeat(
              room.config.seats,
              hostProfile.id,
              openHuman.seatIndex,
            )
          ) {
            openHuman.accountId = hostProfile.id;
            openHuman.accountUsername = hostProfile.username;
            openHuman.name = hostProfile.displayName;
            openHuman.avatarId = hostProfile.avatarId;
          }
        }
      }
    }

    this.startMatchInternal(room);
  }

  private handleRematch(conn: ConnectionRecord): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (room.hostClientId !== client.clientId) {
      this.sendError(
        client.clientId,
        "Only the room host can start a rematch.",
        "HOST_ONLY",
      );
      return;
    }

    if (room.config.playMode === "online") {
      const openHumanCount = room.config.seats.filter(
        (s) => s.kind === "human" && s.occupiedByClientId === null,
      ).length;
      if (openHumanCount > 0) {
        this.sendError(
          client.clientId,
          `Waiting for ${openHumanCount} more human player(s) to join, or switch empty seats to Bots`,
          "WAITING_FOR_PLAYERS",
        );
        return;
      }
    }

    this.startMatchInternal(room);
  }

  private handleReturnToLobby(conn: ConnectionRecord): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (room.hostClientId !== client.clientId) {
      this.sendError(
        client.clientId,
        "Only the room host can return the room to the lobby.",
        "HOST_ONLY",
      );
      return;
    }

    this.clearGameTimers(room);
    room.game = null;
    room.recordedMatchId = null;
    room.botBrain = null;
    room.inGame = false;
    room.spectatorPaused = false;
    room.passAndPlayFocusPlayerId = null;

    // Refresh connected status on lobby seats.
    for (const seat of room.config.seats) {
      if (seat.kind === "bot" || room.config.playMode === "pass_and_play") {
        seat.connected = true;
      } else {
        seat.connected = seat.occupiedByClientId !== null &&
          this.isClientConnected(seat.occupiedByClientId);
      }
    }

    this.broadcastRoomUpdate(room);
  }

  private handleGameCommand(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "game_command" }>,
  ): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (!room.inGame || !room.game) {
      this.sendError(
        client.clientId,
        "No active game in this room.",
        "NO_ACTIVE_GAME",
      );
      return;
    }

    const command = msg.command;
    if (
      !command ||
      typeof command !== "object" ||
      typeof command.playerId !== "string"
    ) {
      this.sendError(
        client.clientId,
        "Malformed game command.",
        "MALFORMED_COMMAND",
      );
      return;
    }

    const authError = this.authorizeCommand(room, client.clientId, command);
    if (authError) {
      this.sendError(client.clientId, authError, "UNAUTHORIZED_COMMAND");
      return;
    }

    const result = applyCommand(room.game, command, this.rng);
    if (!result.ok) {
      this.sendError(
        client.clientId,
        result.error ?? "Command rejected.",
        "ILLEGAL_COMMAND",
      );
      return;
    }

    this.onGameStateChanged(room, result.newEvents);
  }

  private handlePassAndPlayFocus(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "pass_and_play_focus" }>,
  ): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (room.config.playMode !== "pass_and_play") {
      this.sendError(
        client.clientId,
        "Pass & Play focus is only available in Pass & Play mode.",
        "INVALID_MODE",
      );
      return;
    }
    if (room.hostClientId !== client.clientId) {
      this.sendError(
        client.clientId,
        "Only the host controls Pass & Play privacy focus.",
        "HOST_ONLY",
      );
      return;
    }

    const rawPlayerId = typeof msg.playerId === "string"
      ? msg.playerId.trim()
      : "";

    if (!rawPlayerId) {
      room.passAndPlayFocusPlayerId = null;
    } else {
      const validHuman = room.game
        ? room.game.players.some(
          (p) => p.id === rawPlayerId && p.kind === "human",
        )
        : room.config.seats.some(
          (s) => `p-${s.seatIndex}` === rawPlayerId && s.kind === "human",
        );

      if (!validHuman) {
        this.sendError(
          client.clientId,
          "Cannot focus on a non-human or unknown player.",
          "INVALID_PLAYER",
        );
        return;
      }
      room.passAndPlayFocusPlayerId = rawPlayerId;
    }

    this.sendToClient(client.clientId, {
      type: "room_update",
      room: this.buildRoomSnapshot(room, client.clientId),
    });
    if (room.game) {
      this.sendGameStateToClient(room, client.clientId);
    }
  }

  private handleSendChat(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "send_chat" }>,
  ): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    const text = sanitizeChatText(msg.text);
    if (!text) return;

    const seat = room.config.seats.find(
      (s) => s.occupiedByClientId === client.clientId,
    );
    const senderPlayerId = this.findPlayerIdForClient(room, client.clientId);

    const chatMsg: ChatMessage = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      senderId: senderPlayerId ?? client.clientId,
      senderName: seat?.name ?? client.name,
      avatarId: seat?.avatarId ?? 0,
      text,
      isEmote: Boolean(msg.isEmote),
    };

    room.chat.push(chatMsg);
    if (room.chat.length > MAX_CHAT_HISTORY) {
      room.chat.splice(0, room.chat.length - MAX_CHAT_HISTORY);
    }

    this.broadcastToRoom(room, {
      type: "chat_message",
      message: chatMsg,
    });
  }

  private handleSpectatorControl(
    conn: ConnectionRecord,
    msg: Extract<ClientMessage, { type: "spectator_control" }>,
  ): void {
    const ctx = this.requireRoom(conn.clientId);
    if (!ctx) return;
    const { room, client } = ctx;

    if (room.hostClientId !== client.clientId) {
      this.sendError(
        client.clientId,
        "Only the room host can adjust playback controls.",
        "HOST_ONLY",
      );
      return;
    }

    const isSpectatorMode = room.config.playMode === "spectator";
    if (!isSpectatorMode && msg.revealAll === true) {
      this.sendError(
        client.clientId,
        "Reveal All is only available in Spectator Arena mode.",
        "ANTI_CHEAT",
      );
      return;
    }

    let speedChanged = false;
    let pauseChanged = false;
    let revealChanged = false;

    if (typeof msg.speedMs === "number" && Number.isFinite(msg.speedMs)) {
      const clamped = clamp(Math.round(msg.speedMs), 0, 5000);
      if (clamped !== room.config.botSpeedMs) {
        room.config.botSpeedMs = clamped;
        if (room.game) {
          room.game.config.botSpeedMs = clamped;
        }
        speedChanged = true;
      }
    }

    if (isSpectatorMode && typeof msg.revealAll === "boolean") {
      if (room.spectatorRevealAll !== msg.revealAll) {
        room.spectatorRevealAll = msg.revealAll;
        revealChanged = true;
      }
    }

    if (isSpectatorMode && typeof msg.paused === "boolean") {
      if (room.spectatorPaused !== msg.paused) {
        room.spectatorPaused = msg.paused;
        pauseChanged = true;
      }
    }

    this.broadcastRoomUpdate(room);

    if (room.game) {
      if (revealChanged || pauseChanged || speedChanged) {
        this.broadcastGameState(room);
      }

      if (room.spectatorPaused) {
        if (room.game.phaseDeadlineMs !== null) {
          room.pausedRemainingDeadlineMs = Math.max(
            1000,
            room.game.phaseDeadlineMs - Date.now(),
          );
        }
        this.clearGameTimers(room);
      } else if (pauseChanged || speedChanged) {
        if (
          pauseChanged &&
          room.game.phaseDeadlineMs !== null &&
          room.pausedRemainingDeadlineMs !== null
        ) {
          room.game.phaseDeadlineMs = Date.now() +
            room.pausedRemainingDeadlineMs;
          room.pausedRemainingDeadlineMs = null;
        }
        this.clearGameTimers(room);
        this.scheduleBotAndPhaseTimers(room);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Match lifecycle & authorization
  // -------------------------------------------------------------------------

  private startMatchInternal(room: RoomRecord): void {
    this.clearGameTimers(room);

    // Ensure contiguous seat indices 0..n-1 before creating GameState.
    room.config.seats.forEach((seat, idx) => {
      seat.seatIndex = idx;
      if (seat.kind === "bot" || room.config.playMode === "pass_and_play") {
        seat.connected = true;
      } else {
        seat.connected = seat.occupiedByClientId !== null &&
          this.isClientConnected(seat.occupiedByClientId);
      }
    });

    const game = createGame(room.config, this.rng);
    const botBrain = new BotBrainManager(game.matchId);
    botBrain.observeEvents(sanitizeGameState(game, null, false), game.events);

    room.game = game;
    room.recordedMatchId = null;
    room.botBrain = botBrain;
    room.inGame = true;
    room.spectatorPaused = false;
    room.pausedRemainingDeadlineMs = null;
    room.botTelemetry = [];
    room.passAndPlayFocusPlayerId = null;

    this.broadcastRoomUpdate(room);
    this.broadcastGameState(room, game.events);
    this.scheduleBotAndPhaseTimers(room);
  }

  private authorizeCommand(
    room: RoomRecord,
    clientId: string,
    command: GameCommand,
  ): string | null {
    const game = room.game;
    if (!game) return "No active match.";

    if (room.config.playMode === "spectator") {
      return "Spectators cannot issue commands in an AI Arena match.";
    }

    if (room.config.playMode === "pass_and_play") {
      if (clientId !== room.hostClientId) {
        return "Only the host device can submit Pass & Play commands.";
      }
      const targetPlayer = game.players.find((p) => p.id === command.playerId);
      if (!targetPlayer || targetPlayer.kind !== "human") {
        return "Only human seats can be controlled in Pass & Play mode.";
      }
      return null;
    }

    // Online & Solo: strict 1-to-1 seat ownership check (zero impersonation).
    const ownedPlayerId = this.findPlayerIdForClient(room, clientId);
    if (!ownedPlayerId || ownedPlayerId !== command.playerId) {
      return "You are not authorized to act for that player.";
    }
    return null;
  }

  private onGameStateChanged(room: RoomRecord, newEvents: GameEvent[]): void {
    const game = room.game;
    if (!game) return;

    if (room.botBrain && newEvents.length > 0) {
      room.botBrain.observeEvents(
        sanitizeGameState(game, null, false),
        newEvents,
      );
    }

    const nextWindowKey = computeWindowKey(game);
    const windowChanged = nextWindowKey !== room.activeWindowKey;

    if (game.phase === "GAME_OVER") {
      this.clearGameTimers(room);
      this.broadcastGameState(room, newEvents);
      this.recordMatchIfGameOver(room);
      // Reveal post-match telemetry & updated room status upon game completion.
      this.broadcastRoomUpdate(room);
      return;
    }

    if (windowChanged) {
      this.clearGameTimers(room);
    }

    this.broadcastGameState(room, newEvents);
    this.scheduleBotAndPhaseTimers(room);
  }

  private recordMatchIfGameOver(room: RoomRecord): void {
    if (
      !this.accountStore ||
      !room.game ||
      room.game.phase !== "GAME_OVER" ||
      room.recordedMatchId === room.game.matchId
    ) {
      return;
    }

    const matchId = room.game.matchId;
    room.recordedMatchId = matchId;

    const deltas = this.accountStore.recordCompletedMatch(room.game);
    if (deltas.length === 0) return;

    this.broadcastToRoom(room, {
      type: "account_progress",
      matchId,
      deltas,
    });

    for (const delta of deltas) {
      for (const memberId of room.memberClientIds) {
        if (!this.isClientConnected(memberId)) continue;
        const member = this.clients.get(memberId);
        if (member && member.accountId === delta.accountId) {
          this.sendToClient(memberId, {
            type: "auth_state",
            account: delta.profile,
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Natural paced bot orchestration & phase deadline timers
  // -------------------------------------------------------------------------

  private scheduleBotAndPhaseTimers(room: RoomRecord): void {
    if (this.destroyed) return;
    const game = room.game;
    if (!game || game.phase === "GAME_OVER" || game.phase === "LOBBY") {
      this.clearGameTimers(room);
      return;
    }
    if (room.config.playMode === "spectator" && room.spectatorPaused) {
      return;
    }

    const windowKey = computeWindowKey(game);
    const isNewWindow = windowKey !== room.activeWindowKey;
    if (isNewWindow) {
      this.clearBotTimersOnly(room);
      room.activeWindowKey = windowKey;
    }

    const pendingIds = getPendingResponderIds(game);
    const pendingBots: PlayerState[] = [];
    let hasPendingHuman = false;

    for (const id of pendingIds) {
      const player = game.players.find((p) => p.id === id);
      if (!player || player.eliminated) continue;
      if (player.kind === "bot") {
        pendingBots.push(player);
      } else {
        hasPendingHuman = true;
      }
    }

    // Randomize stagger order in multi-responder windows so no seat has fixed priority.
    const orderedBots = isResponseWindowPhase(game.phase) && pendingBots.length > 1
      ? shuffleCopy(pendingBots, this.rng)
      : pendingBots;

    const speedMs = room.config.botSpeedMs;

    orderedBots.forEach((bot, index) => {
      if (room.botTimers.has(bot.id)) {
        return; // Already scheduled inside this same response window!
      }

      let plannedDecision: BotDecision | null = null;
      if (isResponseWindowPhase(game.phase) && room.botBrain) {
        // Compute response-window decision once per window so earlier bot passes
        // never re-roll RNG and so we can pace pass vs interrupt smoothly for humans.
        const botView = sanitizeGameState(game, bot.id, false);
        plannedDecision = room.botBrain.decide(
          botView,
          bot.id,
          bot.botDifficulty ?? "intermediate",
          this.rng,
        );
        if (plannedDecision) {
          room.plannedBotDecisions.set(bot.id, plannedDecision);
        }
      }

      const delayMs = this.computeBotDelayMs(
        game.phase,
        speedMs,
        index,
        hasPendingHuman,
        plannedDecision,
      );

      const timerId = setTimeout(() => {
        room.botTimers.delete(bot.id);
        this.executeBotTurn(room, bot.id, windowKey);
      }, delayMs);

      room.botTimers.set(bot.id, timerId);
    });

    // Phase deadline timer (auto-pass on response timeout).
    const shouldRunDeadline = game.phaseDeadlineMs !== null &&
      !(room.config.playMode === "pass_and_play" &&
        room.config.responseTimerSec === 0);

    if (shouldRunDeadline && game.phaseDeadlineMs !== null) {
      if (
        room.phaseTimer === null ||
        room.phaseTimerDeadlineMs !== game.phaseDeadlineMs
      ) {
        this.clearPhaseTimerOnly(room);
        const deadlineMs = game.phaseDeadlineMs;
        const waitMs = Math.max(0, deadlineMs - Date.now()) + 15;
        room.phaseTimerDeadlineMs = deadlineMs;
        room.phaseTimer = setTimeout(() => {
          room.phaseTimer = null;
          room.phaseTimerDeadlineMs = null;
          this.executePhaseDeadline(room, deadlineMs);
        }, waitMs);
      }
    } else {
      this.clearPhaseTimerOnly(room);
    }
  }

  private computeBotDelayMs(
    phase: GameState["phase"],
    botSpeedMs: number,
    index: number,
    hasPendingHuman: boolean,
    plannedDecision: BotDecision | null,
  ): number {
    if (botSpeedMs <= 0) {
      return 5 + index * 2;
    }

    const jitter = this.rng();

    if (isResponseWindowPhase(phase)) {
      if (hasPendingHuman) {
        const isInterrupt = plannedDecision !== null &&
          plannedDecision.command.type !== "pass";
        if (isInterrupt) {
          // Give human players a comfortable breath (~1100-1700ms at default 950ms)
          // to click Challenge/Block before a bot interrupts the window.
          const raw = botSpeedMs * (1.15 + index * 0.22 + jitter * 0.48);
          return Math.round(clamp(raw, 1050, 3500));
        }
        // Smooth pass pacing (~700-1300ms at default 950ms) showing ✓ Passed badges.
        const raw = botSpeedMs * (0.68 + index * 0.28 + jitter * 0.36);
        return Math.round(clamp(raw, 550, 2800));
      }

      // No pending human (spectator arena or all humans already passed).
      const raw = botSpeedMs * (0.55 + index * 0.35 + jitter * 0.28);
      return Math.round(clamp(raw, 160, 3200));
    }

    // Active turn / choice phases: AWAITING_ACTION, CHOOSING_INFLUENCE_LOSS, CHOOSING_EXCHANGE, DRAFT_2P
    const raw = botSpeedMs * (0.85 + jitter * 0.35) + index * 120;
    return Math.round(clamp(raw, 250, 4000));
  }

  private executeBotTurn(
    room: RoomRecord,
    botId: string,
    expectedWindowKey: string,
  ): void {
    if (this.destroyed) return;
    const game = room.game;
    const botBrain = room.botBrain;
    if (!game || !botBrain || game.phase === "GAME_OVER") return;
    if (room.config.playMode === "spectator" && room.spectatorPaused) return;
    if (computeWindowKey(game) !== expectedWindowKey) return;

    const pending = getPendingResponderIds(game);
    if (!pending.includes(botId)) return;

    const bot = game.players.find((p) => p.id === botId);
    if (!bot || bot.eliminated || bot.kind !== "bot") return;

    const difficulty = bot.botDifficulty ?? "intermediate";
    let decision = room.plannedBotDecisions.get(botId) ?? null;
    room.plannedBotDecisions.delete(botId);

    if (!decision) {
      const botView = sanitizeGameState(game, botId, false);
      decision = botBrain.decide(botView, botId, difficulty, this.rng);
    }
    if (!decision) return;

    let result = applyCommand(game, decision.command, this.rng);
    if (!result.ok) {
      // Defensive retry on latest sanitized view in case state shifted slightly.
      const freshView = sanitizeGameState(game, botId, false);
      const retry = botBrain.decide(freshView, botId, difficulty, this.rng);
      if (retry) {
        decision = retry;
        result = applyCommand(game, decision.command, this.rng);
      }
      if (!result.ok && freshView.legalMoves.canPass) {
        result = applyCommand(game, { type: "pass", playerId: botId }, this.rng);
      }
      if (!result.ok) return;
    }

    // Record telemetry; broadcast live ONLY in spectator mode or when game is over (anti-cheat!).
    const telemetry: BotThoughtTelemetry = {
      ...decision.telemetry,
      timestamp: Date.now(),
    };
    room.botTelemetry.push(telemetry);
    if (room.botTelemetry.length > MAX_TELEMETRY_HISTORY) {
      room.botTelemetry.splice(0, room.botTelemetry.length - MAX_TELEMETRY_HISTORY);
    }

    const isGameOverAfter: boolean = room.game?.phase === "GAME_OVER";
    if (room.config.playMode === "spectator" || isGameOverAfter) {
      this.broadcastToRoom(room, {
        type: "bot_telemetry",
        telemetry,
      });
    }

    this.onGameStateChanged(room, result.newEvents);
  }

  private executePhaseDeadline(
    room: RoomRecord,
    scheduledDeadlineMs: number,
  ): void {
    if (this.destroyed) return;
    const game = room.game;
    if (!game || game.phase === "GAME_OVER") return;
    if (room.config.playMode === "spectator" && room.spectatorPaused) return;
    if (game.phaseDeadlineMs !== scheduledDeadlineMs) return;

    const result = handlePhaseTimeout(game, this.rng);
    if (result.ok) {
      this.onGameStateChanged(room, result.newEvents);
    }
  }

  // -------------------------------------------------------------------------
  // Config & Seat normalization
  // -------------------------------------------------------------------------

  private buildInitialConfig(
    partial: Partial<MatchConfig> | undefined,
    hostName: string,
    hostClientId: string,
    hostProfile: PlayerProfile | null,
  ): { ok: true; config: MatchConfig } | { ok: false; error: string } {
    const playMode: PlayMode = partial?.playMode !== undefined
      ? (isPlayMode(partial.playMode) ? partial.playMode : "solo")
      : "solo";
    if (partial?.playMode !== undefined && !isPlayMode(partial.playMode)) {
      return { ok: false, error: "Invalid play mode." };
    }

    const twoPlayerVariant: TwoPlayerVariant =
      partial?.twoPlayerVariant !== undefined
        ? (isTwoPlayerVariant(partial.twoPlayerVariant)
          ? partial.twoPlayerVariant
          : "standard")
        : "standard";
    if (
      partial?.twoPlayerVariant !== undefined &&
      !isTwoPlayerVariant(partial.twoPlayerVariant)
    ) {
      return { ok: false, error: "Invalid 2-player variant." };
    }

    let rawSeats: SeatConfig[];
    if (partial?.seats !== undefined) {
      if (
        !Array.isArray(partial.seats) ||
        partial.seats.length < MIN_PLAYERS ||
        partial.seats.length > MAX_PLAYERS
      ) {
        return {
          ok: false,
          error:
            `Darbar requires between ${MIN_PLAYERS} and ${MAX_PLAYERS} seats.`,
        };
      }
      rawSeats = partial.seats;
    } else if (playMode === "spectator") {
      rawSeats = buildDefaultSeats(0, 4, "intermediate", hostName);
    } else if (playMode === "pass_and_play") {
      rawSeats = buildDefaultSeats(2, 2, "intermediate", hostName);
    } else {
      rawSeats = buildDefaultSeats(1, 3, "intermediate", hostName);
    }

    let hostAssigned = false;
    const usedAccountIds = new Set<string>();
    const normalizedSeats: SeatConfig[] = rawSeats.map((raw, idx) => {
      const requestedKind = raw.kind === "human" || raw.kind === "bot"
        ? raw.kind
        : "bot";
      const kind: "human" | "bot" = playMode === "spectator"
        ? "bot"
        : requestedKind;
      const botDifficulty: BotDifficulty = isBotDifficulty(raw.botDifficulty)
        ? raw.botDifficulty
        : "intermediate";
      const avatarId = normalizeAvatarId(raw.avatarId, idx);

      if (kind === "bot") {
        const botName = sanitizeName(
          raw.name,
          BOT_NAMES[idx % BOT_NAMES.length],
        );
        return {
          seatIndex: idx,
          kind: "bot",
          name: botName,
          botDifficulty,
          avatarId,
          occupiedByClientId: null,
          connected: true,
          isHost: false,
          accountId: null,
          accountUsername: null,
        };
      }

      // Human seat
      if (playMode === "pass_and_play") {
        const isFirstHuman = !hostAssigned;
        if (isFirstHuman) hostAssigned = true;
        if (isFirstHuman && hostProfile && !usedAccountIds.has(hostProfile.id)) {
          usedAccountIds.add(hostProfile.id);
          return {
            seatIndex: idx,
            kind: "human",
            name: hostProfile.displayName,
            botDifficulty,
            avatarId: hostProfile.avatarId,
            occupiedByClientId: null,
            connected: true,
            isHost: true,
            accountId: hostProfile.id,
            accountUsername: hostProfile.username,
          };
        }
        const fallbackName = isFirstHuman
          ? hostName
          : DEFAULT_HUMAN_NAMES[idx] ?? `Player ${idx + 1}`;
        const seatName = raw.name && !isGenericHumanName(raw.name)
          ? sanitizeName(raw.name, fallbackName)
          : fallbackName;
        let seatAccountId: string | null = null;
        let seatAccountUsername: string | null = null;
        let resolvedAvatar = avatarId;
        let resolvedName = seatName;
        if (
          typeof raw.accountId === "string" &&
          raw.accountId &&
          !usedAccountIds.has(raw.accountId) &&
          this.accountStore
        ) {
          const linked = this.accountStore.getAccountById(raw.accountId);
          if (linked) {
            usedAccountIds.add(linked.id);
            seatAccountId = linked.id;
            seatAccountUsername = linked.username;
            resolvedName = linked.displayName;
            resolvedAvatar = linked.avatarId;
          }
        }
        return {
          seatIndex: idx,
          kind: "human",
          name: resolvedName,
          botDifficulty,
          avatarId: resolvedAvatar,
          occupiedByClientId: null,
          connected: true,
          isHost: isFirstHuman,
          accountId: seatAccountId,
          accountUsername: seatAccountUsername,
        };
      }

      // Online or Solo: host auto-claims the first human seat.
      if (!hostAssigned) {
        hostAssigned = true;
        if (hostProfile && !usedAccountIds.has(hostProfile.id)) {
          usedAccountIds.add(hostProfile.id);
          return {
            seatIndex: idx,
            kind: "human",
            name: hostProfile.displayName,
            botDifficulty,
            avatarId: hostProfile.avatarId,
            occupiedByClientId: hostClientId,
            connected: true,
            isHost: true,
            accountId: hostProfile.id,
            accountUsername: hostProfile.username,
          };
        }
        const seatName = raw.name && !isGenericHumanName(raw.name)
          ? sanitizeName(raw.name, hostName)
          : hostName;
        return {
          seatIndex: idx,
          kind: "human",
          name: seatName,
          botDifficulty,
          avatarId,
          occupiedByClientId: hostClientId,
          connected: true,
          isHost: true,
          accountId: null,
          accountUsername: null,
        };
      }

      const fallbackHuman = DEFAULT_HUMAN_NAMES[idx] ?? `Player ${idx + 1}`;
      return {
        seatIndex: idx,
        kind: "human",
        name: sanitizeName(raw.name, fallbackHuman),
        botDifficulty,
        avatarId,
        occupiedByClientId: null,
        connected: false,
        isHost: false,
        accountId: null,
        accountUsername: null,
      };
    });

    const responseTimerSec =
      typeof partial?.responseTimerSec === "number" &&
        Number.isFinite(partial.responseTimerSec)
        ? clamp(Math.round(partial.responseTimerSec), 0, 60)
        : playMode === "pass_and_play"
        ? 0
        : 30;

    const showCardTracker = typeof partial?.showCardTracker === "boolean"
      ? partial.showCardTracker
      : true;

    const botSpeedMs =
      typeof partial?.botSpeedMs === "number" &&
        Number.isFinite(partial.botSpeedMs)
        ? clamp(Math.round(partial.botSpeedMs), 0, 5000)
        : 950;

    return {
      ok: true,
      config: {
        playMode,
        seats: normalizedSeats,
        twoPlayerVariant,
        responseTimerSec,
        showCardTracker,
        botSpeedMs,
      },
    };
  }

  private reconcileSeatsForConfigUpdate(
    room: RoomRecord,
    rawSeats: SeatConfig[],
    nextPlayMode: PlayMode,
  ): SeatConfig[] {
    // Snapshot current human seat occupants & prior seat metadata so existing players keep their seats.
    const oldBySeatIndex = new Map<number, string>();
    const oldSeatByIndex = new Map<number, SeatConfig>();
    const oldOccupantsOrdered: string[] = [];
    for (const oldSeat of room.config.seats) {
      oldSeatByIndex.set(oldSeat.seatIndex, oldSeat);
      if (
        oldSeat.occupiedByClientId &&
        room.memberClientIds.has(oldSeat.occupiedByClientId)
      ) {
        oldBySeatIndex.set(oldSeat.seatIndex, oldSeat.occupiedByClientId);
        if (!oldOccupantsOrdered.includes(oldSeat.occupiedByClientId)) {
          oldOccupantsOrdered.push(oldSeat.occupiedByClientId);
        }
      }
    }
    // Ensure host is considered for a seat when switching into online/solo from spectator/pass_and_play.
    if (
      (nextPlayMode === "online" || nextPlayMode === "solo") &&
      room.memberClientIds.has(room.hostClientId) &&
      !oldOccupantsOrdered.includes(room.hostClientId)
    ) {
      oldOccupantsOrdered.unshift(room.hostClientId);
    }

    const normalized: SeatConfig[] = rawSeats.map((raw, idx) => {
      const requestedKind = raw.kind === "human" || raw.kind === "bot"
        ? raw.kind
        : "bot";
      const kind: "human" | "bot" = nextPlayMode === "spectator"
        ? "bot"
        : requestedKind;
      const botDifficulty: BotDifficulty = isBotDifficulty(raw.botDifficulty)
        ? raw.botDifficulty
        : "intermediate";
      const avatarId = normalizeAvatarId(raw.avatarId, idx);
      const fallbackName = kind === "bot"
        ? BOT_NAMES[idx % BOT_NAMES.length]
        : DEFAULT_HUMAN_NAMES[idx] ?? `Player ${idx + 1}`;
      const name = sanitizeName(raw.name, fallbackName);

      return {
        seatIndex: idx,
        kind,
        name,
        botDifficulty,
        avatarId,
        occupiedByClientId: null,
        connected: kind === "bot" || nextPlayMode === "pass_and_play",
        isHost: false,
        accountId: null,
        accountUsername: null,
      };
    });

    if (nextPlayMode === "spectator") {
      return normalized;
    }

    const applyPreservedAccount = (
      seat: SeatConfig,
      candidateAccountId: string | null | undefined,
      candidateUsername: string | null | undefined,
    ): void => {
      if (!candidateAccountId || seat.kind !== "human") return;
      if (
        this.isAccountTakenByAnotherSeat(
          normalized,
          candidateAccountId,
          seat.seatIndex,
        )
      ) {
        return;
      }
      if (this.accountStore) {
        const profile = this.accountStore.getAccountById(candidateAccountId);
        if (!profile) return;
        seat.accountId = profile.id;
        seat.accountUsername = profile.username;
        seat.avatarId = profile.avatarId;
        if (isGenericHumanName(seat.name)) {
          seat.name = profile.displayName;
        }
      } else {
        seat.accountId = candidateAccountId;
        seat.accountUsername = candidateUsername ?? null;
      }
    };

    if (nextPlayMode === "pass_and_play") {
      for (let i = 0; i < normalized.length; i++) {
        const seat = normalized[i];
        if (seat.kind !== "human") continue;
        const raw = rawSeats[i];
        const oldSeat = oldSeatByIndex.get(i);
        if (raw?.accountId !== undefined) {
          applyPreservedAccount(seat, raw.accountId, raw.accountUsername);
        } else if (oldSeat?.kind === "human" && oldSeat.accountId) {
          applyPreservedAccount(seat, oldSeat.accountId, oldSeat.accountUsername);
        }
      }

      const firstHuman = normalized.find((s) => s.kind === "human");
      if (firstHuman) {
        firstHuman.isHost = true;
        if (
          room.config.playMode !== "pass_and_play" &&
          !firstHuman.accountId
        ) {
          const hostClient = this.clients.get(room.hostClientId);
          const hostProfile = hostClient
            ? this.getClientProfile(hostClient)
            : null;
          if (
            hostProfile &&
            !this.isAccountTakenByAnotherSeat(
              normalized,
              hostProfile.id,
              firstHuman.seatIndex,
            )
          ) {
            firstHuman.accountId = hostProfile.id;
            firstHuman.accountUsername = hostProfile.username;
            firstHuman.avatarId = hostProfile.avatarId;
            if (isGenericHumanName(firstHuman.name)) {
              firstHuman.name = hostProfile.displayName;
            }
          }
        }
      }
      return normalized;
    }

    // Online / Solo: preserve existing connected humans on their seat indices first.
    const placedClients = new Set<string>();

    const bindOccupantAccount = (
      seat: SeatConfig,
      clientId: string,
      wasSameSeatOccupant: boolean,
    ): void => {
      const occupant = this.clients.get(clientId);
      const profile = occupant ? this.getClientProfile(occupant) : null;
      if (
        profile &&
        !this.isAccountTakenByAnotherSeat(
          normalized,
          profile.id,
          seat.seatIndex,
        )
      ) {
        seat.accountId = profile.id;
        seat.accountUsername = profile.username;
        seat.avatarId = profile.avatarId;
        if (isGenericHumanName(seat.name) || !wasSameSeatOccupant) {
          seat.name = profile.displayName;
        }
      } else {
        seat.accountId = null;
        seat.accountUsername = null;
        if (occupant && isGenericHumanName(seat.name)) {
          seat.name = occupant.name;
        }
      }
    };

    // Pass 1: preserve explicit valid occupant or prior seatIndex occupant.
    for (let i = 0; i < normalized.length; i++) {
      const seat = normalized[i];
      if (seat.kind !== "human") continue;

      const requestedOccupant = rawSeats[i]?.occupiedByClientId ?? null;
      const preferredClientId =
        requestedOccupant &&
          room.memberClientIds.has(requestedOccupant) &&
          !placedClients.has(requestedOccupant)
          ? requestedOccupant
          : oldBySeatIndex.get(i) ?? null;

      if (preferredClientId && !placedClients.has(preferredClientId)) {
        placedClients.add(preferredClientId);
        seat.occupiedByClientId = preferredClientId;
        seat.connected = this.isClientConnected(preferredClientId);
        seat.isHost = preferredClientId === room.hostClientId;
        const wasSameSeatOccupant =
          oldSeatByIndex.get(i)?.occupiedByClientId === preferredClientId;
        bindOccupantAccount(seat, preferredClientId, wasSameSeatOccupant);
      }
    }

    // Pass 2: assign any remaining unplaced human members to open human seats.
    for (const memberId of oldOccupantsOrdered) {
      if (placedClients.has(memberId)) continue;
      const openHuman = normalized.find(
        (s) => s.kind === "human" && s.occupiedByClientId === null,
      );
      if (!openHuman) break;

      placedClients.add(memberId);
      openHuman.occupiedByClientId = memberId;
      openHuman.connected = this.isClientConnected(memberId);
      openHuman.isHost = memberId === room.hostClientId;
      bindOccupantAccount(openHuman, memberId, false);
    }

    // Pass 3: preserve any explicitly linked accounts on still-unoccupied human seats.
    for (let i = 0; i < normalized.length; i++) {
      const seat = normalized[i];
      if (seat.kind !== "human" || seat.occupiedByClientId !== null) continue;
      const raw = rawSeats[i];
      const oldSeat = oldSeatByIndex.get(i);
      if (raw?.accountId !== undefined) {
        applyPreservedAccount(seat, raw.accountId, raw.accountUsername);
      } else if (
        oldSeat?.kind === "human" &&
        oldSeat.occupiedByClientId === null &&
        oldSeat.accountId
      ) {
        applyPreservedAccount(seat, oldSeat.accountId, oldSeat.accountUsername);
      }
    }

    return normalized;
  }

  // -------------------------------------------------------------------------
  // Account binding helpers
  // -------------------------------------------------------------------------

  private getClientProfile(client: ClientRecord): PlayerProfile | null {
    if (!this.accountStore || !client.accountId) return null;
    const profile = this.accountStore.getAccountById(client.accountId);
    if (!profile) {
      client.accountId = null;
      client.accountUsername = null;
      return null;
    }
    return profile;
  }

  private isAccountTakenByAnotherSeat(
    seats: readonly SeatConfig[],
    accountId: string,
    excludeSeatIndex?: number,
  ): boolean {
    return seats.some(
      (s) =>
        s.seatIndex !== excludeSeatIndex &&
        s.kind === "human" &&
        s.accountId === accountId,
    );
  }

  private applyAuthChangeToLobbySeats(
    room: RoomRecord,
    client: ClientRecord,
    prevAccountId: string | null,
    profile: PlayerProfile | null,
  ): void {
    if (room.inGame) return;

    const ownedSeats = room.config.seats.filter(
      (s) => s.kind === "human" && s.occupiedByClientId === client.clientId,
    );

    if (profile === null) {
      for (const seat of ownedSeats) {
        seat.accountId = null;
        seat.accountUsername = null;
      }
      if (
        room.config.playMode === "pass_and_play" &&
        client.clientId === room.hostClientId &&
        prevAccountId !== null
      ) {
        const seat0 = room.config.seats[0];
        if (
          seat0 &&
          seat0.kind === "human" &&
          seat0.accountId === prevAccountId
        ) {
          seat0.accountId = null;
          seat0.accountUsername = null;
        }
      }
      return;
    }

    // Signing IN: bind to owned human seat, or Seat 0 in pass_and_play if host & no conflicting account.
    let targetSeat: SeatConfig | undefined = ownedSeats[0];
    if (
      !targetSeat &&
      room.config.playMode === "pass_and_play" &&
      client.clientId === room.hostClientId
    ) {
      const seat0 = room.config.seats[0];
      if (
        seat0 &&
        seat0.kind === "human" &&
        (!seat0.accountId ||
          seat0.accountId === prevAccountId ||
          seat0.accountId === profile.id)
      ) {
        targetSeat = seat0;
      }
    }

    if (!targetSeat) return;

    if (
      !this.isAccountTakenByAnotherSeat(
        room.config.seats,
        profile.id,
        targetSeat.seatIndex,
      )
    ) {
      targetSeat.accountId = profile.id;
      targetSeat.accountUsername = profile.username;
      targetSeat.name = profile.displayName;
      targetSeat.avatarId = profile.avatarId;
    } else if (targetSeat.occupiedByClientId === client.clientId) {
      // Another seat already holds this accountId — keep this seat as an unlinked Guest.
      targetSeat.accountId = null;
      targetSeat.accountUsername = null;
    }
  }

  // -------------------------------------------------------------------------
  // Room membership & cleanup helpers
  // -------------------------------------------------------------------------

  private leaveCurrentRoom(client: ClientRecord): void {
    const code = client.roomCode;
    if (!code) return;
    client.roomCode = null;

    const room = this.rooms.get(code);
    if (!room) return;

    room.memberClientIds.delete(client.clientId);

    for (const seat of room.config.seats) {
      if (seat.occupiedByClientId === client.clientId) {
        if (!room.inGame) {
          seat.occupiedByClientId = null;
          seat.connected = false;
          seat.isHost = false;
          seat.accountId = null;
          seat.accountUsername = null;
          seat.name = DEFAULT_HUMAN_NAMES[seat.seatIndex] ??
            `Player ${seat.seatIndex + 1}`;
        } else {
          seat.connected = false;
        }
      }
    }

    if (room.game) {
      const playerId = this.findPlayerIdForClient(room, client.clientId);
      if (playerId) {
        const player = room.game.players.find((p) => p.id === playerId);
        if (player) player.connected = false;
      }
    }

    if (room.memberClientIds.size === 0) {
      this.clearAllRoomTimers(room);
      this.rooms.delete(room.roomCode);
      return;
    }

    // Reassign host if the host left.
    if (room.hostClientId === client.clientId) {
      const nextHost = this.selectNextHost(room);
      if (nextHost) {
        room.hostClientId = nextHost;
        for (const seat of room.config.seats) {
          seat.isHost = seat.occupiedByClientId === nextHost;
        }
      }
    }

    this.broadcastRoomUpdate(room);
    if (room.game) {
      this.broadcastGameState(room);
    }
    this.scheduleEmptyCleanupIfNeeded(room);
  }

  private selectNextHost(room: RoomRecord): string | null {
    // Prefer a connected seated player, then any connected member, then any member.
    for (const seat of room.config.seats) {
      if (
        seat.occupiedByClientId &&
        room.memberClientIds.has(seat.occupiedByClientId) &&
        this.isClientConnected(seat.occupiedByClientId)
      ) {
        return seat.occupiedByClientId;
      }
    }
    for (const memberId of room.memberClientIds) {
      if (this.isClientConnected(memberId)) {
        return memberId;
      }
    }
    for (const memberId of room.memberClientIds) {
      return memberId;
    }
    return null;
  }

  private scheduleEmptyCleanupIfNeeded(room: RoomRecord): void {
    if (this.destroyed || this.emptyRoomTtlMs <= 0) return;

    const hasConnectedMember = [...room.memberClientIds].some((id) =>
      this.isClientConnected(id)
    );
    if (hasConnectedMember) {
      this.cancelEmptyCleanup(room);
      return;
    }

    if (room.emptyCleanupTimer !== null) return;
    room.emptyCleanupTimer = setTimeout(() => {
      room.emptyCleanupTimer = null;
      const stillEmpty = ![...room.memberClientIds].some((id) =>
        this.isClientConnected(id)
      );
      if (stillEmpty) {
        this.clearAllRoomTimers(room);
        for (const memberId of room.memberClientIds) {
          const member = this.clients.get(memberId);
          if (member && member.roomCode === room.roomCode) {
            member.roomCode = null;
            if (!member.connectionId) {
              this.clients.delete(memberId);
            }
          }
        }
        this.rooms.delete(room.roomCode);
      }
    }, this.emptyRoomTtlMs);
  }

  private cancelEmptyCleanup(room: RoomRecord): void {
    if (room.emptyCleanupTimer !== null) {
      clearTimeout(room.emptyCleanupTimer);
      room.emptyCleanupTimer = null;
    }
  }

  private clearBotTimersOnly(room: RoomRecord): void {
    for (const timerId of room.botTimers.values()) {
      clearTimeout(timerId);
    }
    room.botTimers.clear();
    room.plannedBotDecisions.clear();
    room.activeWindowKey = null;
  }

  private clearPhaseTimerOnly(room: RoomRecord): void {
    if (room.phaseTimer !== null) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
      room.phaseTimerDeadlineMs = null;
    }
  }

  private clearGameTimers(room: RoomRecord): void {
    this.clearBotTimersOnly(room);
    this.clearPhaseTimerOnly(room);
  }

  private clearAllRoomTimers(room: RoomRecord): void {
    this.clearGameTimers(room);
    this.cancelEmptyCleanup(room);
  }

  // -------------------------------------------------------------------------
  // State views & broadcasting
  // -------------------------------------------------------------------------

  private findPlayerIdForClient(
    room: RoomRecord,
    clientId: string,
  ): string | null {
    if (room.config.playMode === "spectator") {
      return null;
    }
    if (room.config.playMode === "pass_and_play") {
      return clientId === room.hostClientId
        ? room.passAndPlayFocusPlayerId
        : null;
    }
    const seat = room.config.seats.find(
      (s) => s.occupiedByClientId === clientId,
    );
    return seat ? `p-${seat.seatIndex}` : null;
  }

  private buildRoomSnapshot(
    room: RoomRecord,
    clientId: string,
  ): RoomSnapshot {
    // Anti-cheat: never expose bot thought telemetry during a live human match!
    const canSeeTelemetry =
      room.config.playMode === "spectator" ||
      !room.inGame ||
      room.game?.phase === "GAME_OVER";

    return {
      roomCode: room.roomCode,
      hostClientId: room.hostClientId,
      config: cloneConfig(room.config),
      inGame: room.inGame,
      yourClientId: clientId,
      yourPlayerId: this.findPlayerIdForClient(room, clientId),
      spectatorPaused: room.spectatorPaused,
      spectatorRevealAll: room.spectatorRevealAll,
      chat: room.chat.map((c) => ({ ...c })),
      botTelemetry: canSeeTelemetry
        ? room.botTelemetry.map((t) => ({ ...t }))
        : [],
    };
  }

  private sendGameStateToClient(
    room: RoomRecord,
    clientId: string,
    newEvents?: GameEvent[],
  ): void {
    const game = room.game;
    if (!game) return;

    const viewerPlayerId = this.findPlayerIdForClient(room, clientId);
    const revealAll = game.phase === "GAME_OVER" ||
      (room.config.playMode === "spectator" && room.spectatorRevealAll);

    const state = sanitizeGameState(game, viewerPlayerId, revealAll);
    const msg: ServerMessage = newEvents
      ? { type: "game_state", state, newEvents }
      : { type: "game_state", state };

    this.sendToClient(clientId, msg);
  }

  private broadcastRoomUpdate(room: RoomRecord): void {
    for (const memberId of room.memberClientIds) {
      if (!this.isClientConnected(memberId)) continue;
      this.sendToClient(memberId, {
        type: "room_update",
        room: this.buildRoomSnapshot(room, memberId),
      });
    }
  }

  private broadcastGameState(room: RoomRecord, newEvents?: GameEvent[]): void {
    if (!room.game) return;
    for (const memberId of room.memberClientIds) {
      if (!this.isClientConnected(memberId)) continue;
      this.sendGameStateToClient(room, memberId, newEvents);
    }
  }

  private broadcastToRoom(room: RoomRecord, msg: ServerMessage): void {
    for (const memberId of room.memberClientIds) {
      if (!this.isClientConnected(memberId)) continue;
      this.sendToClient(memberId, msg);
    }
  }

  private requireRoom(
    clientId: string,
  ): { room: RoomRecord; client: ClientRecord } | null {
    const client = this.clients.get(clientId);
    if (!client || !client.roomCode) {
      this.sendError(clientId, "You are not currently in a room.", "NO_ROOM");
      return null;
    }
    const room = this.rooms.get(client.roomCode);
    if (!room) {
      client.roomCode = null;
      this.sendError(clientId, "Room no longer exists.", "ROOM_NOT_FOUND");
      return null;
    }
    return { room, client };
  }

  private isClientConnected(clientId: string | null): boolean {
    if (!clientId) return false;
    const client = this.clients.get(clientId);
    if (!client || !client.connectionId) return false;
    const conn = this.connections.get(client.connectionId);
    return Boolean(conn && conn.transport.isOpen());
  }

  private sendToConnection(connectionId: string, msg: ServerMessage): void {
    const conn = this.connections.get(connectionId);
    if (!conn || !conn.transport.isOpen()) return;
    try {
      conn.transport.send(msg);
    } catch {
      // Transport send errors are handled on close.
    }
  }

  private sendToClient(clientId: string, msg: ServerMessage): void {
    const client = this.clients.get(clientId);
    if (!client || !client.connectionId) return;
    this.sendToConnection(client.connectionId, msg);
  }

  private sendError(clientId: string, message: string, code?: string): void {
    this.sendToClient(clientId, {
      type: "error",
      message,
      ...(code ? { code } : {}),
    });
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 256; attempt++) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        const idx = Math.floor(
          clamp(this.rng(), 0, 0.9999999999999999) * ROOM_CODE_ALPHABET.length,
        );
        code += ROOM_CODE_ALPHABET[idx];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    // Astronomically unlikely fallback (5-char code).
    let fallback = "";
    for (let i = 0; i < ROOM_CODE_LENGTH + 1; i++) {
      const idx = Math.floor(
        clamp(this.rng(), 0, 0.9999999999999999) * ROOM_CODE_ALPHABET.length,
      );
      fallback += ROOM_CODE_ALPHABET[idx];
    }
    return fallback;
  }
}
