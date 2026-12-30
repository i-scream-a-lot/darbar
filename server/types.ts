export type Role =
  | "Yuvaraj"
  | "Senapati"
  | "Jasoos"
  | "Mantri"
  | "Tahsildar"
  | "Vetal";

export type ActionType =
  | "kamaai"
  | "qarz"
  | "hathya"
  | "tax"
  | "vadh"
  | "chori"
  | "loot_single"
  | "loot_table"
  | "adal_badal"
  | "maarkaat"
  | "balidhaan";

export type BotDifficulty = "easy" | "intermediate" | "expert" | "grandmaster";

export type PlayMode = "solo" | "online" | "pass_and_play" | "spectator";

export type TwoPlayerVariant = "standard";

export type GamePhase =
  | "LOBBY"
  | "AWAITING_ACTION"
  | "AWAITING_ACTION_RESPONSE"
  | "AWAITING_BLOCK"
  | "AWAITING_BLOCK_CHALLENGE"
  | "LOOT_TABLE_RESPONSE"
  | "MAARKAAT_RESPONSE"
  | "MAARKAAT_CHALLENGE_DECISION"
  | "BALIDHAAN_ESCAPE"
  | "CHOOSING_INFLUENCE_LOSS"
  | "CHOOSING_EXCHANGE"
  | "GAME_OVER";

export interface InfluenceCard {
  id: string;
  role: Role;
  revealed: boolean;
}

export interface PublicInfluenceCard {
  id: string;
  role: Role | null; // null if face-down & hidden from viewer
  revealed: boolean;
}

export interface SeatConfig {
  seatIndex: number;
  kind: "human" | "bot";
  name: string;
  botDifficulty: BotDifficulty;
  avatarId: number;
  occupiedByClientId: string | null;
  connected: boolean;
  isHost?: boolean;
  accountId?: string | null;
  accountUsername?: string | null;
}

export interface MatchConfig {
  playMode: PlayMode;
  seats: SeatConfig[];
  twoPlayerVariant: TwoPlayerVariant;
  responseTimerSec: number; // 0 = no timer; otherwise 10 | 15 | 25
  showCardTracker: boolean;
  botSpeedMs: number;
  ranked?: boolean;
}

export interface PlayerMatchStats {
  turnsTaken: number;
  roleClaimsMade: number;
  bluffsAttempted: number;
  bluffsSucceeded: number;
  bluffsCaught: number;
  challengesMade: number;
  challengesWon: number;
  blocksMade: number;
  blocksSucceeded: number;
  coupsLaunched: number; // Hathya
  assassinationsLanded: number; // Vadh
  stealsSucceeded: number; // Chori + Loot
  lootsLaunched: number;
  maarkaatsLaunched: number;
  balidhaansLaunched: number;
  eliminationsScored: number;
  coinsEarned: number;
  rolesClaimed: Record<Role, number>;
}

export interface PlayerState {
  id: string;
  seatIndex: number;
  name: string;
  kind: "human" | "bot";
  botDifficulty?: BotDifficulty;
  avatarId: number;
  accountId?: string | null;
  accountUsername?: string | null;
  coins: number;
  cards: InfluenceCard[];
  eliminated: boolean;
  connected: boolean;
  stats: PlayerMatchStats;
}

export interface PublicPlayerState {
  id: string;
  seatIndex: number;
  name: string;
  kind: "human" | "bot";
  botDifficulty?: BotDifficulty;
  avatarId: number;
  accountId?: string | null;
  accountUsername?: string | null;
  coins: number;
  cards: PublicInfluenceCard[];
  liveCardCount: number;
  eliminated: boolean;
  connected: boolean;
  stats: PlayerMatchStats;
}

export interface PendingAction {
  type: ActionType;
  actorId: string;
  targetId: string | null;
  claimedRole: Role | null;
  claimedRoleCount: 1 | 2;
  purgedRole: Role | null; // Used by MaarKaat
  coinsEscrowed: number;
  passedPlayerIds: string[];
  blockerId: string | null;
  blockRole: Role | null;
  blockRoleCount: 1 | 2;
  blockPassedPlayerIds: string[];
  challengerId: string | null;
  actionChallengeResolved: boolean;
  /** Clockwise responder queue for Table Loot, MaarKaat, and Balidhaan */
  queuePlayerIds: string[];
  queueIndex: number;
  /** Players who escaped Balidhaan by paying 5 coins */
  escapedPlayerIds: string[];
  /** Number of wrong absence-bluff challenges by the initiator during this MaarKaat */
  maarkaatMisses: number;
  /** Current defender claiming absence during MaarKaat */
  maarkaatDefenderId: string | null;
  /** Total coins collected during Table Loot so far */
  lootCollected: number;
}

export type InfluenceLossReason =
  | "hathya"
  | "vadh"
  | "maarkaat_purge"
  | "maarkaat_bluff_caught"
  | "maarkaat_wrong_challenge"
  | "balidhaan"
  | "failed_action_bluff"
  | "failed_action_challenge"
  | "failed_block_bluff"
  | "failed_block_challenge";

export type PostLossContinuation =
  | { kind: "end_turn" }
  | { kind: "proceed_to_block" }
  | { kind: "resolve_action" }
  | { kind: "finish_block_success" }
  | { kind: "advance_loot_table" }
  | { kind: "loot_table_steal_and_advance"; victimId: string }
  | { kind: "advance_maarkaat" }
  | { kind: "loss_queue"; remaining: Array<{ playerId: string; reason: InfluenceLossReason; causedByPlayerId: string | null }> };

export interface PendingInfluenceLoss {
  playerId: string;
  reason: InfluenceLossReason;
  causedByPlayerId: string | null;
  continuation: PostLossContinuation;
  requiredRole?: Role; // e.g., must reveal purgedRole when discarding for MaarKaat
}

export interface PendingExchange {
  playerId: string;
  drawnCards: InfluenceCard[];
  keepCount: number;
}

export type GameEventType =
  | "game_started"
  | "turn_started"
  | "action_declared"
  | "action_challenged"
  | "block_declared"
  | "block_challenged"
  | "challenge_succeeded_bluff_caught"
  | "challenge_failed_proof_revealed"
  | "card_swapped"
  | "coins_transferred"
  | "influence_lost"
  | "player_eliminated"
  | "exchange_started"
  | "exchange_completed"
  | "action_blocked"
  | "action_resolved"
  | "player_passed"
  | "maarkaat_discard"
  | "maarkaat_claim_absent"
  | "balidhaan_escape"
  | "anti_draw_win"
  | "game_over";

export interface GameEvent {
  seq: number;
  timestamp: number;
  type: GameEventType;
  message: string;
  actorId?: string;
  targetId?: string;
  role?: Role;
  roleCount?: 1 | 2;
  action?: ActionType;
  amount?: number;
  fromId?: string | "treasury";
  toId?: string | "treasury";
  highlight?: "neutral" | "gold" | "challenge" | "block" | "danger" | "success";
}

export interface GameState {
  matchId: string;
  config: MatchConfig;
  phase: GamePhase;
  turnNumber: number;
  currentTurnPlayerId: string;
  players: PlayerState[];
  courtDeck: InfluenceCard[];
  treasury: number;
  hasVetal: boolean;
  pendingAction: PendingAction | null;
  pendingLoss: PendingInfluenceLoss | null;
  pendingExchange: PendingExchange | null;
  winnerId: string | null;
  winReason: "last_standing" | "balidhaan_anti_draw" | null;
  events: GameEvent[];
  nextEventSeq: number;
  phaseDeadlineMs: number | null;
}

export interface PublicGameState {
  matchId: string;
  config: MatchConfig;
  phase: GamePhase;
  turnNumber: number;
  currentTurnPlayerId: string;
  viewerPlayerId: string | null;
  revealAll: boolean;
  players: PublicPlayerState[];
  courtDeckCount: number;
  treasury: number;
  hasVetal: boolean;
  pendingAction: PendingAction | null;
  pendingLoss: {
    playerId: string;
    reason: InfluenceLossReason;
    causedByPlayerId: string | null;
    requiredRole?: Role;
  } | null;
  pendingExchange: {
    playerId: string;
    keepCount: number;
    options: InfluenceCard[] | null;
  } | null;
  winnerId: string | null;
  winReason: "last_standing" | "balidhaan_anti_draw" | null;
  events: GameEvent[];
  phaseDeadlineMs: number | null;
  legalMoves: LegalMoves;
  revealedRoleCounts: Record<Role, number>;
  roleDeckCounts: Record<Role, number>;
}

export interface LegalMoves {
  canDeclareAction: boolean;
  allowedActions: ActionType[];
  validTargetIdsByAction: Partial<Record<ActionType, string[]>>;
  allowedPurgeRoles: Role[];
  mustHathyaOrBalidhaan: boolean;
  canChallenge: boolean;
  canBlockWithRoles: Role[];
  blockRequiresPair: boolean;
  canPass: boolean;
  canChooseInfluenceLoss: boolean;
  canChooseExchange: boolean;
  canMaarKaatDiscard: boolean;
  canMaarKaatClaimAbsent: boolean;
  canBalidhaanEscape: boolean;
  ownedLiveRoles: Role[];
  ownedLiveRoleCounts: Record<Role, number>;
}

export type GameCommand =
  | {
    type: "declare_action";
    playerId: string;
    action: ActionType;
    targetId?: string | null;
    purgedRole?: Role | null;
  }
  | { type: "challenge"; playerId: string }
  | { type: "block"; playerId: string; role: Role }
  | { type: "pass"; playerId: string }
  | { type: "maarkaat_discard"; playerId: string }
  | { type: "maarkaat_claim_absent"; playerId: string }
  | { type: "balidhaan_escape"; playerId: string }
  | { type: "choose_influence_loss"; playerId: string; cardId: string }
  | { type: "choose_exchange"; playerId: string; keepCardIds: string[] };

export interface CommandResult {
  ok: boolean;
  error?: string;
  newEvents: GameEvent[];
}

export interface ChatMessage {
  id: string;
  timestamp: number;
  senderId: string | null;
  senderName: string;
  avatarId: number;
  text: string;
  isEmote?: boolean;
  isSystem?: boolean;
}

export interface BotThoughtTelemetry {
  botId: string;
  botName: string;
  difficulty: BotDifficulty;
  decision: string;
  reasoning: string;
  confidence: number;
  roleBeliefs?: Record<string, Record<Role, number>>;
  timestamp: number;
}

export interface RoomSnapshot {
  roomCode: string;
  hostClientId: string;
  config: MatchConfig;
  inGame: boolean;
  yourClientId: string;
  yourPlayerId: string | null;
  spectatorPaused: boolean;
  spectatorRevealAll: boolean;
  chat: ChatMessage[];
  botTelemetry: BotThoughtTelemetry[];
}

export interface ModeRecord {
  played: number;
  won: number;
}

export interface AchievementStatus {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  unlockedAt: number | null;
  progressCurrent: number;
  progressTarget: number;
}

export interface MatchHistoryEntry {
  matchId: string;
  timestamp: number;
  playMode: PlayMode;
  playerCount: number;
  won: boolean;
  liveCardsRemaining: number;
  turns: number;
  roleClaimsMade: number;
  bluffsAttempted: number;
  bluffsSucceeded: number;
  bluffsCaught: number;
  challengesMade: number;
  challengesWon: number;
  blocksMade: number;
  blocksSucceeded: number;
  eliminationsScored: number;
  coinsEarned: number;
  xpEarned: number;
  ranked?: boolean;
  ratingBefore?: number;
  ratingAfter?: number;
  ratingDelta?: number;
  opponents: string[];
  botDifficulties: BotDifficulty[];
}

export interface AccountLifetimeStats {
  gamesPlayed: number;
  gamesWon: number;
  gamesLost: number;
  winRatePct: number;
  currentWinStreak: number;
  bestWinStreak: number;
  perfectWins: number;
  totalTurnsPlayed: number;
  roleClaimsMade: number;
  bluffsAttempted: number;
  bluffsSucceeded: number;
  bluffsCaught: number;
  bluffRatePct: number;
  bluffSuccessRatePct: number;
  challengesMade: number;
  challengesWon: number;
  challengesLost: number;
  challengeAccuracyPct: number;
  blocksMade: number;
  blocksSucceeded: number;
  coupsLaunched: number;
  assassinationsLanded: number;
  stealsSucceeded: number;
  eliminationsScored: number;
  coinsEarned: number;
  avgCoinsPerGame: number;
  favoriteRole: Role | null;
  rolesClaimed: Record<Role, number>;
  byMode: Record<"solo" | "online" | "pass_and_play", ModeRecord>;
  vsDifficulty: Record<BotDifficulty, ModeRecord>;
}

export interface PlayerProfile {
  id: string;
  username: string;
  displayName: string;
  avatarId: number;
  createdAt: number;
  lastPlayedAt: number | null;
  xp: number;
  level: number;
  rankTitle: string;
  rating?: number;
  peakRating?: number;
  ratingTier?: string;
  rankedPlayed?: number;
  rankedWon?: number;
  currentLevelXp: number;
  nextLevelXp: number;
  levelProgressPct: number;
  stats: AccountLifetimeStats;
  achievements: AchievementStatus[];
  unlockedAchievementCount: number;
  recentMatches: MatchHistoryEntry[];
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  username: string;
  displayName: string;
  avatarId: number;
  level: number;
  rankTitle: string;
  rating?: number;
  peakRating?: number;
  ratingTier?: string;
  rankedPlayed?: number;
  rankedWon?: number;
  xp: number;
  gamesPlayed: number;
  gamesWon: number;
  winRatePct: number;
  bluffRatePct: number;
  bluffSuccessRatePct: number;
  challengeAccuracyPct: number;
  eliminationsScored: number;
  bestWinStreak: number;
  favoriteRole: Role | null;
  unlockedAchievementCount: number;
  totalAchievements: number;
}

export interface MatchProgressDelta {
  accountId: string;
  playerId: string;
  username: string;
  displayName: string;
  won: boolean;
  xpEarned: number;
  xpBreakdown: Array<{ label: string; amount: number }>;
  previousLevel: number;
  newLevel: number;
  leveledUp: boolean;
  ratingBefore?: number;
  ratingAfter?: number;
  ratingDelta?: number;
  rankTitle: string;
  newlyUnlockedAchievements: AchievementStatus[];
  profile: PlayerProfile;
}

export interface QueueStatus {
  inQueue: boolean;
  desiredSize: 2 | 4;
  rating: number;
  windowRange: number;
  waitingCount: number;
  waitedSec: number;
  allowBotFill: boolean;
}

export type ClientMessage =
  | { type: "hello"; clientId?: string; playerName?: string; sessionToken?: string | null }
  | { type: "auth_session"; sessionToken: string | null }
  | { type: "link_seat_account"; seatIndex: number; accountId: string | null }
  | { type: "create_room"; playerName: string; config?: Partial<MatchConfig> }
  | { type: "join_room"; roomCode: string; playerName: string; preferredSeatIndex?: number }
  | { type: "leave_room" }
  | { type: "update_config"; config: Partial<MatchConfig> }
  | { type: "claim_seat"; seatIndex: number; playerName?: string }
  | { type: "update_seat"; seatIndex: number; patch: Partial<Pick<SeatConfig, "name" | "botDifficulty" | "avatarId" | "kind">> }
  | { type: "start_game" }
  | { type: "rematch" }
  | { type: "return_to_lobby" }
  | { type: "game_command"; command: GameCommand }
  | { type: "pass_and_play_focus"; playerId: string }
  | { type: "send_chat"; text: string; isEmote?: boolean }
  | { type: "spectator_control"; paused?: boolean; speedMs?: number; revealAll?: boolean }
  | { type: "join_queue"; desiredSize: 2 | 4; playerName?: string; allowBotFill?: boolean }
  | { type: "leave_queue" }
  | { type: "queue_fill_bots" };

export type ServerMessage =
  | { type: "welcome"; clientId: string; account?: PlayerProfile | null }
  | { type: "auth_state"; account: PlayerProfile | null }
  | { type: "room_update"; room: RoomSnapshot }
  | { type: "game_state"; state: PublicGameState; newEvents?: GameEvent[] }
  | { type: "account_progress"; matchId: string; deltas: MatchProgressDelta[] }
  | { type: "chat_message"; message: ChatMessage }
  | { type: "bot_telemetry"; telemetry: BotThoughtTelemetry }
  | { type: "queue_status"; status: QueueStatus }
  | { type: "queue_matched"; roomCode: string; ranked: boolean }
  | { type: "error"; message: string; code?: string };
