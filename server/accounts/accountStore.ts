import { ALL_ROLES } from "../constants.ts";
import { type DarbarDatabase, getRatingTier, INITIAL_ELO } from "../db/database.ts";
import type {
  AccountLifetimeStats,
  AchievementStatus,
  BotDifficulty,
  GameState,
  LeaderboardEntry,
  MatchHistoryEntry,
  MatchProgressDelta,
  ModeRecord,
  PlayerProfile,
  PlayerState,
  Role,
} from "../types.ts";

export const PBKDF2_ITERATIONS = 100_000;
export const PASSWORD_SALT_BYTES = 16;
export const PASSWORD_HASH_BYTES = 32;
export const SESSION_TOKEN_BYTES = 32;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const MAX_RECENT_MATCHES = 20;
const MAX_RECORDED_MATCH_IDS = 5_000;
const MAX_SESSIONS_PER_ACCOUNT = 25;
const STORE_SCHEMA_VERSION = 1;

const USERNAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9 _-]{1,19}$/;
const DIFFICULTY_ORDER: readonly BotDifficulty[] = [
  "easy",
  "intermediate",
  "expert",
  "grandmaster",
] as const;

export interface AuthResult {
  ok: boolean;
  error?: string;
  sessionToken?: string;
  profile?: PlayerProfile;
}

export interface AccountSummary {
  id: string;
  username: string;
  displayName: string;
  avatarId: number;
  level: number;
  rankTitle: string;
  winRatePct: number;
  gamesPlayed: number;
}

export interface LevelProgress {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  levelProgressPct: number;
  rankTitle: string;
}

interface RawAccountStats {
  gamesPlayed: number;
  gamesWon: number;
  gamesLost: number;
  currentWinStreak: number;
  bestWinStreak: number;
  perfectWins: number;
  totalTurnsPlayed: number;
  roleClaimsMade: number;
  bluffsAttempted: number;
  bluffsSucceeded: number;
  bluffsCaught: number;
  challengesMade: number;
  challengesWon: number;
  blocksMade: number;
  blocksSucceeded: number;
  coupsLaunched: number;
  assassinationsLanded: number;
  stealsSucceeded: number;
  eliminationsScored: number;
  coinsEarned: number;
  rolesClaimed: Record<Role, number>;
  byMode: Record<"solo" | "online" | "pass_and_play", ModeRecord>;
  vsDifficulty: Record<BotDifficulty, ModeRecord>;
}

interface StoredAccount {
  id: string;
  username: string;
  displayName: string;
  avatarId: number;
  passwordSalt: string;
  passwordHash: string;
  passwordIterations: number;
  createdAt: number;
  lastPlayedAt: number | null;
  xp: number;
  stats: RawAccountStats;
  unlockedAchievements: Record<string, number>;
  recentMatches: MatchHistoryEntry[];
}

interface StoredSession {
  token: string;
  accountId: string;
  createdAt: number;
  expiresAt: number;
}

interface PersistedStorePayload {
  version: number;
  accounts: StoredAccount[];
  sessions: StoredSession[];
  recordedMatchIds: string[];
}

interface MatchAchievementContext {
  won: boolean;
  playerCount: number;
  bluffsAttempted: number;
  bluffsSucceeded: number;
}

interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  icon: string;
  progressTarget: number;
  getProgress: (
    stats: AccountLifetimeStats,
    unlocked: boolean,
  ) => number;
  isUnlockedBy: (
    stats: AccountLifetimeStats,
    match: MatchAchievementContext | null,
  ) => boolean;
}

export const ACHIEVEMENT_DEFS: readonly AchievementDefinition[] = [
  {
    id: "first_blood",
    title: "First Blood",
    description: "Win your first match in the Darbar.",
    icon: "crown",
    progressTarget: 1,
    getProgress: (stats, unlocked) =>
      unlocked ? 1 : Math.min(1, stats.gamesWon),
    isUnlockedBy: (stats) => stats.gamesWon >= 1,
  },
  {
    id: "silver_tongue",
    title: "Silver Tongue",
    description: "Pull off 5 successful bluffs across your career.",
    icon: "mask",
    progressTarget: 5,
    getProgress: (stats, unlocked) =>
      unlocked ? 5 : Math.min(5, stats.bluffsSucceeded),
    isUnlockedBy: (stats) => stats.bluffsSucceeded >= 5,
  },
  {
    id: "master_deceiver",
    title: "Master Deceiver",
    description:
      "Win a match with at least 75% bluff success (minimum 2 bluffs attempted).",
    icon: "dagger",
    progressTarget: 1,
    getProgress: (_stats, unlocked) => (unlocked ? 1 : 0),
    isUnlockedBy: (_stats, match) =>
      match !== null &&
      match.won &&
      match.bluffsAttempted >= 2 &&
      match.bluffsSucceeded * 4 >= match.bluffsAttempted * 3,
  },
  {
    id: "lie_detector",
    title: "Lie Detector",
    description: "Catch 5 opponents bluffing via Challenges.",
    icon: "eye",
    progressTarget: 5,
    getProgress: (stats, unlocked) =>
      unlocked ? 5 : Math.min(5, stats.challengesWon),
    isUnlockedBy: (stats) => stats.challengesWon >= 5,
  },
  {
    id: "clean_hands",
    title: "Clean Hands",
    description: "Win a match without attempting a single bluff.",
    icon: "scales",
    progressTarget: 1,
    getProgress: (_stats, unlocked) => (unlocked ? 1 : 0),
    isUnlockedBy: (_stats, match) =>
      match !== null && match.won && match.bluffsAttempted === 0,
  },
  {
    id: "regicide",
    title: "Regicide",
    description: "Defeat an Expert bot in a completed match.",
    icon: "swords",
    progressTarget: 1,
    getProgress: (stats, unlocked) =>
      unlocked ? 1 : Math.min(1, stats.vsDifficulty.expert.won),
    isUnlockedBy: (stats) => stats.vsDifficulty.expert.won >= 1,
  },
  {
    id: "full_court_victor",
    title: "Full Court Victor",
    description: "Win a full 6-player match.",
    icon: "castle",
    progressTarget: 1,
    getProgress: (_stats, unlocked) => (unlocked ? 1 : 0),
    isUnlockedBy: (_stats, match) =>
      match !== null && match.won && match.playerCount === 6,
  },
  {
    id: "untouchable",
    title: "Untouchable",
    description: "Win a match without losing either influence card.",
    icon: "shield",
    progressTarget: 1,
    getProgress: (stats, unlocked) =>
      unlocked ? 1 : Math.min(1, stats.perfectWins),
    isUnlockedBy: (stats) => stats.perfectWins >= 1,
  },
  {
    id: "iron_treasury",
    title: "Iron Treasury",
    description: "Accumulate 100 lifetime coins earned.",
    icon: "coins",
    progressTarget: 100,
    getProgress: (stats, unlocked) =>
      unlocked ? 100 : Math.min(100, stats.coinsEarned),
    isUnlockedBy: (stats) => stats.coinsEarned >= 100,
  },
  {
    id: "court_veteran",
    title: "Veteran of the Court",
    description: "Complete 10 matches in the Darbar.",
    icon: "laurel",
    progressTarget: 10,
    getProgress: (stats, unlocked) =>
      unlocked ? 10 : Math.min(10, stats.gamesPlayed),
    isUnlockedBy: (stats) => stats.gamesPlayed >= 10,
  },
] as const;

// ---------------------------------------------------------------------------
// Utility & Crypto Helpers
// ---------------------------------------------------------------------------

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function safeNonNegativeInt(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

function stripControlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += input[i];
    }
  }
  return out;
}

function sanitizeDisplayName(input: string): string {
  return stripControlChars(input).trim().slice(0, 22).trim();
}

function sanitizeAvatarId(value: unknown, fallback = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const int = Math.trunc(value);
  return Math.max(0, Math.min(5, int));
}

function defaultDataFilePath(): string {
  try {
    const perm = Deno.permissions.querySync({
      name: "env",
      variable: "DARBAR_ACCOUNTS_PATH",
    });
    if (perm.state === "granted") {
      const override = Deno.env.get("DARBAR_ACCOUNTS_PATH")?.trim();
      if (override) return override;
    }
  } catch {
    // Ignore when env permission is not granted
  }
  const url = new URL("../../data/accounts.json", import.meta.url);
  let path = decodeURIComponent(url.pathname);
  if (/^\/[A-Za-z]:\//.test(path)) {
    path = path.slice(1);
  }
  return path;
}

function getParentDir(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  if (idx < 0) return ".";
  if (idx === 0) return "/";
  return normalized.slice(0, idx);
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (typeof hex !== "string" || hex.length === 0 || hex.length % 2 !== 0) {
    return null;
  }
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    const hi = parseInt(hex[i * 2], 16);
    const lo = parseInt(hex[i * 2 + 1], 16);
    if (Number.isNaN(hi) || Number.isNaN(lo)) {
      return null;
    }
    out[i] = (hi << 4) | lo;
  }
  return out;
}

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    const av = i < a.length ? a[i] : 0;
    const bv = i < b.length ? b[i] : 0;
    diff |= av ^ bv;
  }
  return diff === 0;
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(new ArrayBuffer(byteCount));
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function derivePasswordHashHex(
  password: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<string> {
  const saltBytes = hexToBytes(saltHex);
  if (!saltBytes) {
    throw new Error("Invalid password salt encoding.");
  }
  const encoded = new TextEncoder().encode(password);
  const passwordBuf = new Uint8Array(new ArrayBuffer(encoded.length));
  passwordBuf.set(encoded);

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    passwordBuf,
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    PASSWORD_HASH_BYTES * 8,
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

async function verifyPassword(
  password: string,
  saltHex: string,
  expectedHashHex: string,
  iterations: number,
): Promise<boolean> {
  const expectedBytes = hexToBytes(expectedHashHex);
  if (!expectedBytes) return false;
  try {
    const actualHex = await derivePasswordHashHex(password, saltHex, iterations);
    const actualBytes = hexToBytes(actualHex);
    if (!actualBytes) return false;
    return constantTimeEqualBytes(actualBytes, expectedBytes);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Progression, Stats & Normalization Helpers
// ---------------------------------------------------------------------------

export function getRankTitle(level: number): string {
  if (level <= 1) return "Page of the Court";
  if (level === 2) return "Initiate Envoy";
  if (level === 3) return "Guild Factor";
  if (level === 4) return "Court Strategist";
  if (level <= 6) return "Shadow Consigliere";
  if (level <= 8) return "Grand Magistrate";
  if (level <= 11) return "Sovereign Regent";
  return "Imperial Archon";
}

export function computeLevelProgress(totalXp: number): LevelProgress {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let remaining = safeXp;
  let span = 100;

  while (remaining >= span) {
    remaining -= span;
    level += 1;
    span = 100 + (level - 1) * 50;
  }

  return {
    level,
    currentLevelXp: remaining,
    nextLevelXp: span,
    levelProgressPct: round1((remaining / span) * 100),
    rankTitle: getRankTitle(level),
  };
}

function createEmptyRoleClaims(): Record<Role, number> {
  return {
    Yuvaraj: 0,
    Senapati: 0,
    Jasoos: 0,
    Mantri: 0,
    Tahsildar: 0,
    Vetal: 0,
  };
}

function createEmptyRawStats(): RawAccountStats {
  return {
    gamesPlayed: 0,
    gamesWon: 0,
    gamesLost: 0,
    currentWinStreak: 0,
    bestWinStreak: 0,
    perfectWins: 0,
    totalTurnsPlayed: 0,
    roleClaimsMade: 0,
    bluffsAttempted: 0,
    bluffsSucceeded: 0,
    bluffsCaught: 0,
    challengesMade: 0,
    challengesWon: 0,
    blocksMade: 0,
    blocksSucceeded: 0,
    coupsLaunched: 0,
    assassinationsLanded: 0,
    stealsSucceeded: 0,
    eliminationsScored: 0,
    coinsEarned: 0,
    rolesClaimed: createEmptyRoleClaims(),
    byMode: {
      solo: { played: 0, won: 0 },
      online: { played: 0, won: 0 },
      pass_and_play: { played: 0, won: 0 },
    },
    vsDifficulty: {
      easy: { played: 0, won: 0 },
      intermediate: { played: 0, won: 0 },
      expert: { played: 0, won: 0 },
      grandmaster: { played: 0, won: 0 },
    },
  };
}

function normalizeModeRecord(raw: unknown): ModeRecord {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    played: safeNonNegativeInt(rec.played),
    won: safeNonNegativeInt(rec.won),
  };
}

function normalizeRawStats(raw: unknown): RawAccountStats {
  const base = createEmptyRawStats();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;

  base.gamesPlayed = safeNonNegativeInt(r.gamesPlayed);
  base.gamesWon = safeNonNegativeInt(r.gamesWon);
  base.gamesLost = safeNonNegativeInt(r.gamesLost);
  base.currentWinStreak = safeNonNegativeInt(r.currentWinStreak);
  base.bestWinStreak = safeNonNegativeInt(r.bestWinStreak);
  base.perfectWins = safeNonNegativeInt(r.perfectWins);
  base.totalTurnsPlayed = safeNonNegativeInt(r.totalTurnsPlayed);
  base.roleClaimsMade = safeNonNegativeInt(r.roleClaimsMade);
  base.bluffsAttempted = safeNonNegativeInt(r.bluffsAttempted);
  base.bluffsSucceeded = safeNonNegativeInt(r.bluffsSucceeded);
  base.bluffsCaught = safeNonNegativeInt(r.bluffsCaught);
  base.challengesMade = safeNonNegativeInt(r.challengesMade);
  base.challengesWon = safeNonNegativeInt(r.challengesWon);
  base.blocksMade = safeNonNegativeInt(r.blocksMade);
  base.blocksSucceeded = safeNonNegativeInt(r.blocksSucceeded);
  base.coupsLaunched = safeNonNegativeInt(r.coupsLaunched);
  base.assassinationsLanded = safeNonNegativeInt(r.assassinationsLanded);
  base.stealsSucceeded = safeNonNegativeInt(r.stealsSucceeded);
  base.eliminationsScored = safeNonNegativeInt(r.eliminationsScored);
  base.coinsEarned = safeNonNegativeInt(r.coinsEarned);

  if (r.rolesClaimed && typeof r.rolesClaimed === "object") {
    const rc = r.rolesClaimed as Record<string, unknown>;
    for (const role of ALL_ROLES) {
      base.rolesClaimed[role] = safeNonNegativeInt(rc[role]);
    }
  }

  if (r.byMode && typeof r.byMode === "object") {
    const bm = r.byMode as Record<string, unknown>;
    base.byMode.solo = normalizeModeRecord(bm.solo);
    base.byMode.online = normalizeModeRecord(bm.online);
    base.byMode.pass_and_play = normalizeModeRecord(bm.pass_and_play);
  }

  if (r.vsDifficulty && typeof r.vsDifficulty === "object") {
    const vd = r.vsDifficulty as Record<string, unknown>;
    base.vsDifficulty.easy = normalizeModeRecord(vd.easy);
    base.vsDifficulty.intermediate = normalizeModeRecord(vd.intermediate);
    base.vsDifficulty.expert = normalizeModeRecord(vd.expert);
    base.vsDifficulty.grandmaster = normalizeModeRecord(vd.grandmaster);
  }

  return base;
}

function computeFavoriteRole(rolesClaimed: Record<Role, number>): Role | null {
  let bestRole: Role | null = null;
  let bestCount = 0;
  for (const role of ALL_ROLES) {
    const count = rolesClaimed[role] ?? 0;
    if (count > bestCount) {
      bestCount = count;
      bestRole = role;
    }
  }
  return bestRole;
}

function computeLifetimeStats(raw: RawAccountStats): AccountLifetimeStats {
  const gamesPlayed = raw.gamesPlayed;
  const gamesWon = raw.gamesWon;
  const roleClaimsMade = raw.roleClaimsMade;
  const bluffsAttempted = raw.bluffsAttempted;
  const bluffsSucceeded = raw.bluffsSucceeded;
  const challengesMade = raw.challengesMade;
  const challengesWon = raw.challengesWon;

  const rolesClaimed: Record<Role, number> = {
    Yuvaraj: raw.rolesClaimed.Yuvaraj ?? 0,
    Senapati: raw.rolesClaimed.Senapati ?? 0,
    Jasoos: raw.rolesClaimed.Jasoos ?? 0,
    Mantri: raw.rolesClaimed.Mantri ?? 0,
    Tahsildar: raw.rolesClaimed.Tahsildar ?? 0,
    Vetal: raw.rolesClaimed.Vetal ?? 0,
  };

  return {
    gamesPlayed,
    gamesWon,
    gamesLost: raw.gamesLost,
    winRatePct: gamesPlayed > 0 ? round1((gamesWon / gamesPlayed) * 100) : 0,
    currentWinStreak: raw.currentWinStreak,
    bestWinStreak: raw.bestWinStreak,
    perfectWins: raw.perfectWins,
    totalTurnsPlayed: raw.totalTurnsPlayed,
    roleClaimsMade,
    bluffsAttempted,
    bluffsSucceeded,
    bluffsCaught: raw.bluffsCaught,
    bluffRatePct: roleClaimsMade > 0
      ? Math.min(100, round1((bluffsAttempted / roleClaimsMade) * 100))
      : 0,
    bluffSuccessRatePct: bluffsAttempted > 0
      ? Math.min(100, round1((bluffsSucceeded / bluffsAttempted) * 100))
      : 0,
    challengesMade,
    challengesWon,
    challengesLost: Math.max(0, challengesMade - challengesWon),
    challengeAccuracyPct: challengesMade > 0
      ? Math.min(100, round1((challengesWon / challengesMade) * 100))
      : 0,
    blocksMade: raw.blocksMade,
    blocksSucceeded: raw.blocksSucceeded,
    coupsLaunched: raw.coupsLaunched,
    assassinationsLanded: raw.assassinationsLanded,
    stealsSucceeded: raw.stealsSucceeded,
    eliminationsScored: raw.eliminationsScored,
    coinsEarned: raw.coinsEarned,
    avgCoinsPerGame: gamesPlayed > 0
      ? round1(raw.coinsEarned / gamesPlayed)
      : 0,
    favoriteRole: computeFavoriteRole(rolesClaimed),
    rolesClaimed,
    byMode: {
      solo: { ...raw.byMode.solo },
      online: { ...raw.byMode.online },
      pass_and_play: { ...raw.byMode.pass_and_play },
    },
    vsDifficulty: {
      easy: { ...raw.vsDifficulty.easy },
      intermediate: { ...raw.vsDifficulty.intermediate },
      expert: { ...raw.vsDifficulty.expert },
      grandmaster: { ...raw.vsDifficulty.grandmaster },
    },
  };
}

function buildAchievementsList(
  stats: AccountLifetimeStats,
  unlockedMap: Record<string, number>,
): AchievementStatus[] {
  return ACHIEVEMENT_DEFS.map((def) => {
    const unlockedAt = typeof unlockedMap[def.id] === "number"
      ? unlockedMap[def.id]
      : null;
    const unlocked = unlockedAt !== null;
    return {
      id: def.id,
      title: def.title,
      description: def.description,
      icon: def.icon,
      unlocked,
      unlockedAt,
      progressCurrent: def.getProgress(stats, unlocked),
      progressTarget: def.progressTarget,
    };
  });
}

function computeMatchXpBreakdown(params: {
  won: boolean;
  liveCardsRemaining: number;
  bluffsSucceeded: number;
  challengesWon: number;
  eliminationsScored: number;
  botDifficulties: BotDifficulty[];
  playerCount: number;
}): { total: number; breakdown: Array<{ label: string; amount: number }> } {
  const breakdown: Array<{ label: string; amount: number }> = [];

  breakdown.push({ label: "Participation", amount: 25 });

  if (params.won) {
    breakdown.push({ label: "Victory Bonus", amount: 65 });
  }

  if (params.won && params.liveCardsRemaining === 2) {
    breakdown.push({ label: "Perfect Victory", amount: 20 });
  }

  const bluffXp = Math.min(50, safeNonNegativeInt(params.bluffsSucceeded) * 10);
  if (bluffXp > 0) {
    breakdown.push({ label: "Successful Bluffs", amount: bluffXp });
  }

  const challengeXp = Math.min(
    48,
    safeNonNegativeInt(params.challengesWon) * 12,
  );
  if (challengeXp > 0) {
    breakdown.push({ label: "Challenges Won", amount: challengeXp });
  }

  const eliminationXp = safeNonNegativeInt(params.eliminationsScored) * 15;
  if (eliminationXp > 0) {
    breakdown.push({ label: "Eliminations Scored", amount: eliminationXp });
  }

  if (params.won) {
    if (params.botDifficulties.includes("grandmaster")) {
      breakdown.push({ label: "Defeated Grandmaster Court", amount: 55 });
    } else if (params.botDifficulties.includes("expert")) {
      breakdown.push({ label: "Defeated Expert Court", amount: 35 });
    } else if (params.botDifficulties.includes("intermediate")) {
      breakdown.push({ label: "Defeated Intermediate Court", amount: 15 });
    }

    if (params.playerCount >= 5) {
      breakdown.push({ label: "Full Court Bonus (5–6 Players)", amount: 15 });
    }
  }

  const total = breakdown.reduce((sum, item) => sum + item.amount, 0);
  return { total, breakdown };
}

function getOpponentBotDifficulties(
  state: GameState,
  playerId: string,
): BotDifficulty[] {
  const found = new Set<BotDifficulty>();
  for (const other of state.players) {
    if (other.id === playerId || other.kind !== "bot") continue;
    const seatDifficulty = state.config.seats.find(
      (s) => s.seatIndex === other.seatIndex,
    )?.botDifficulty;
    const diff = other.botDifficulty ?? seatDifficulty;
    if (
      diff === "easy" ||
      diff === "intermediate" ||
      diff === "expert" ||
      diff === "grandmaster"
    ) {
      found.add(diff);
    }
  }
  return DIFFICULTY_ORDER.filter((d) => found.has(d));
}

function cloneMatchHistoryEntry(entry: MatchHistoryEntry): MatchHistoryEntry {
  return {
    ...entry,
    opponents: Array.isArray(entry.opponents) ? [...entry.opponents] : [],
    botDifficulties: Array.isArray(entry.botDifficulties)
      ? [...entry.botDifficulties]
      : [],
  };
}

// ---------------------------------------------------------------------------
// AccountStore
// ---------------------------------------------------------------------------

export class AccountStore {
  private readonly filePath: string | null;
  private readonly accounts = new Map<string, StoredAccount>();
  private readonly usernameToId = new Map<string, string>();
  private readonly sessions = new Map<string, StoredSession>();
  private readonly recordedMatchIds = new Set<string>();
  private recordedMatchOrder: string[] = [];

  private readonly db: DarbarDatabase | null;

  constructor(options?: { filePath?: string | null; db?: DarbarDatabase | null }) {
    this.db = options?.db ?? null;
    if (this.db) {
      this.filePath = null;
      this.load();
      return;
    }
    if (options && "filePath" in options) {
      this.filePath = options.filePath ?? null;
    } else {
      this.filePath = defaultDataFilePath();
    }

    if (this.filePath !== null) {
      this.load();
    }
  }

  /**
   * Loads persisted accounts, active sessions, and recorded match IDs from SQLite or JSON disk.
   * Safe to invoke on boot when the store is empty.
   */
  load(): void {
    if (!this.db && this.filePath === null) return;

    this.accounts.clear();
    this.usernameToId.clear();
    this.sessions.clear();
    this.recordedMatchIds.clear();
    this.recordedMatchOrder = [];

    let rawText: string | null = null;
    if (this.db) {
      rawText = this.db.loadAccountStoreSnapshot();
      if (!rawText) return;
    } else {
      try {
        rawText = Deno.readTextFileSync(this.filePath!);
      } catch (err) {
        if (err instanceof Deno.errors.NotFound) {
          return;
        }
        throw err;
      }
    }

    if (!rawText.trim()) return;

    let parsed: Partial<PersistedStorePayload>;
    try {
      parsed = JSON.parse(rawText) as Partial<PersistedStorePayload>;
    } catch (err) {
      console.warn(
        `[AccountStore] Failed to parse ${this.filePath}, starting fresh:`,
        err,
      );
      return;
    }

    if (Array.isArray(parsed.accounts)) {
      for (const item of parsed.accounts) {
        if (
          !item ||
          typeof item !== "object" ||
          typeof item.id !== "string" ||
          typeof item.username !== "string" ||
          typeof item.passwordSalt !== "string" ||
          typeof item.passwordHash !== "string"
        ) {
          continue;
        }
        const normalizedUsername = item.username.trim();
        const usernameKey = normalizedUsername.toLowerCase();
        if (!normalizedUsername || this.usernameToId.has(usernameKey)) {
          continue;
        }

        const unlockedAchievements: Record<string, number> = {};
        if (
          item.unlockedAchievements &&
          typeof item.unlockedAchievements === "object"
        ) {
          for (const [k, v] of Object.entries(item.unlockedAchievements)) {
            if (typeof v === "number" && Number.isFinite(v)) {
              unlockedAchievements[k] = v;
            }
          }
        }

        const recentMatches: MatchHistoryEntry[] = Array.isArray(
          item.recentMatches,
        )
          ? item.recentMatches
            .slice(0, MAX_RECENT_MATCHES)
            .map((entry) => cloneMatchHistoryEntry(entry))
          : [];

        const account: StoredAccount = {
          id: item.id,
          username: normalizedUsername,
          displayName: sanitizeDisplayName(
            typeof item.displayName === "string"
              ? item.displayName
              : normalizedUsername,
          ) || normalizedUsername,
          avatarId: sanitizeAvatarId(item.avatarId, 0),
          passwordSalt: item.passwordSalt,
          passwordHash: item.passwordHash,
          passwordIterations:
            typeof item.passwordIterations === "number" &&
              item.passwordIterations >= 1_000
              ? Math.floor(item.passwordIterations)
              : PBKDF2_ITERATIONS,
          createdAt: typeof item.createdAt === "number"
            ? item.createdAt
            : Date.now(),
          lastPlayedAt: typeof item.lastPlayedAt === "number"
            ? item.lastPlayedAt
            : null,
          xp: safeNonNegativeInt(item.xp),
          stats: normalizeRawStats(item.stats),
          unlockedAchievements,
          recentMatches,
        };

        this.accounts.set(account.id, account);
        this.usernameToId.set(usernameKey, account.id);
      }
    }

    const now = Date.now();
    if (Array.isArray(parsed.sessions)) {
      for (const s of parsed.sessions) {
        if (
          !s ||
          typeof s !== "object" ||
          typeof s.token !== "string" ||
          typeof s.accountId !== "string" ||
          typeof s.expiresAt !== "number"
        ) {
          continue;
        }
        if (s.expiresAt <= now) continue;
        if (!this.accounts.has(s.accountId)) continue;
        this.sessions.set(s.token, {
          token: s.token,
          accountId: s.accountId,
          createdAt: typeof s.createdAt === "number" ? s.createdAt : now,
          expiresAt: s.expiresAt,
        });
      }
    }

    if (Array.isArray(parsed.recordedMatchIds)) {
      for (const id of parsed.recordedMatchIds) {
        if (typeof id === "string" && id.length > 0 && !this.recordedMatchIds.has(id)) {
          this.recordedMatchIds.add(id);
          this.recordedMatchOrder.push(id);
        }
      }
      if (this.recordedMatchOrder.length > MAX_RECORDED_MATCH_IDS) {
        const excess = this.recordedMatchOrder.length - MAX_RECORDED_MATCH_IDS;
        const removed = this.recordedMatchOrder.splice(0, excess);
        for (const id of removed) {
          this.recordedMatchIds.delete(id);
        }
      }
    }
  }

  private persist(): void {
    if (!this.db && this.filePath === null) return;

    const now = Date.now();
    const activeSessions: StoredSession[] = [];
    for (const [token, session] of this.sessions.entries()) {
      if (session.expiresAt <= now || !this.accounts.has(session.accountId)) {
        this.sessions.delete(token);
      } else {
        activeSessions.push(session);
      }
    }

    const payload: PersistedStorePayload = {
      version: STORE_SCHEMA_VERSION,
      accounts: Array.from(this.accounts.values()),
      sessions: activeSessions,
      recordedMatchIds: this.recordedMatchOrder,
    };

    if (this.db) {
      this.db.saveAccountStoreSnapshot(JSON.stringify(payload));
      return;
    }

    const parentDir = getParentDir(this.filePath!);
    Deno.mkdirSync(parentDir, { recursive: true });

    const tmpPath = `${this.filePath}.${crypto.randomUUID()}.tmp`;
    try {
      Deno.writeTextFileSync(tmpPath, JSON.stringify(payload, null, 2));
      Deno.renameSync(tmpPath, this.filePath!);
    } catch (err) {
      try {
        Deno.removeSync(tmpPath);
      } catch {
        // Ignore cleanup failure when original write failed.
      }
      throw err;
    }
  }

  private createSession(accountId: string, now: number): string {
    // Prune expired sessions and cap active sessions per account.
    const accountSessions: StoredSession[] = [];
    for (const [token, session] of this.sessions.entries()) {
      if (session.expiresAt <= now) {
        this.sessions.delete(token);
      } else if (session.accountId === accountId) {
        accountSessions.push(session);
      }
    }
    if (accountSessions.length >= MAX_SESSIONS_PER_ACCOUNT) {
      accountSessions.sort((a, b) => a.createdAt - b.createdAt);
      const toDrop = accountSessions.length - MAX_SESSIONS_PER_ACCOUNT + 1;
      for (let i = 0; i < toDrop; i++) {
        this.sessions.delete(accountSessions[i].token);
      }
    }

    const token = randomHex(SESSION_TOKEN_BYTES);
    this.sessions.set(token, {
      token,
      accountId,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    return token;
  }

  private buildProfile(account: StoredAccount): PlayerProfile {
    const levelInfo = computeLevelProgress(account.xp);
    const stats = computeLifetimeStats(account.stats);
    const achievements = buildAchievementsList(
      stats,
      account.unlockedAchievements,
    );
    const unlockedAchievementCount = achievements.reduce(
      (count, item) => count + (item.unlocked ? 1 : 0),
      0,
    );

    const ratingSnap = this.db
      ? this.db.getRating(account.id)
      : { rating: INITIAL_ELO, peakRating: INITIAL_ELO, rankedPlayed: 0, rankedWon: 0 };

    return {
      id: account.id,
      username: account.username,
      displayName: account.displayName,
      avatarId: account.avatarId,
      createdAt: account.createdAt,
      lastPlayedAt: account.lastPlayedAt,
      xp: account.xp,
      level: levelInfo.level,
      rankTitle: levelInfo.rankTitle,
      rating: ratingSnap.rating,
      peakRating: ratingSnap.peakRating,
      ratingTier: getRatingTier(ratingSnap.rating, ratingSnap.rankedPlayed),
      rankedPlayed: ratingSnap.rankedPlayed,
      rankedWon: ratingSnap.rankedWon,
      currentLevelXp: levelInfo.currentLevelXp,
      nextLevelXp: levelInfo.nextLevelXp,
      levelProgressPct: levelInfo.levelProgressPct,
      stats,
      achievements,
      unlockedAchievementCount,
      recentMatches: account.recentMatches.map(cloneMatchHistoryEntry),
    };
  }

  async register(input: {
    username: string;
    password: string;
    displayName?: string;
    avatarId?: number;
  }): Promise<AuthResult> {
    if (!input || typeof input.username !== "string") {
      return { ok: false, error: "Username is required." };
    }
    const username = input.username.trim();
    if (username.length < 2 || username.length > 20 || !USERNAME_REGEX.test(username)) {
      return {
        ok: false,
        error:
          "Username must be 2–20 characters, begin with a letter or number, and use only letters, numbers, spaces, hyphens, or underscores.",
      };
    }

    if (typeof input.password !== "string") {
      return { ok: false, error: "Password is required." };
    }
    if (input.password.length < 4) {
      return { ok: false, error: "Password must be at least 4 characters." };
    }
    if (input.password.length > 128) {
      return { ok: false, error: "Password must be at most 128 characters." };
    }

    const usernameKey = username.toLowerCase();
    if (this.usernameToId.has(usernameKey)) {
      return { ok: false, error: "That username is already taken." };
    }

    const sanitizedDisplay = typeof input.displayName === "string"
      ? sanitizeDisplayName(input.displayName)
      : "";
    const displayName = sanitizedDisplay.length > 0 ? sanitizedDisplay : username;
    const avatarId = sanitizeAvatarId(input.avatarId, 0);

    const passwordSalt = randomHex(PASSWORD_SALT_BYTES);
    const passwordHash = await derivePasswordHashHex(
      input.password,
      passwordSalt,
      PBKDF2_ITERATIONS,
    );

    // Re-check uniqueness after async key derivation to prevent race conditions.
    if (this.usernameToId.has(usernameKey)) {
      return { ok: false, error: "That username is already taken." };
    }

    const now = Date.now();
    const account: StoredAccount = {
      id: `acct_${crypto.randomUUID()}`,
      username,
      displayName,
      avatarId,
      passwordSalt,
      passwordHash,
      passwordIterations: PBKDF2_ITERATIONS,
      createdAt: now,
      lastPlayedAt: null,
      xp: 0,
      stats: createEmptyRawStats(),
      unlockedAchievements: {},
      recentMatches: [],
    };

    this.accounts.set(account.id, account);
    this.usernameToId.set(usernameKey, account.id);
    const sessionToken = this.createSession(account.id, now);
    this.persist();

    return {
      ok: true,
      sessionToken,
      profile: this.buildProfile(account),
    };
  }

  async login(input: {
    username: string;
    password: string;
  }): Promise<AuthResult> {
    if (
      !input ||
      typeof input.username !== "string" ||
      typeof input.password !== "string"
    ) {
      return { ok: false, error: "Invalid username or password." };
    }

    const usernameKey = input.username.trim().toLowerCase();
    if (!usernameKey || input.password.length === 0) {
      return { ok: false, error: "Invalid username or password." };
    }

    const accountId = this.usernameToId.get(usernameKey);
    if (!accountId) {
      return { ok: false, error: "Invalid username or password." };
    }

    const account = this.accounts.get(accountId);
    if (!account) {
      return { ok: false, error: "Invalid username or password." };
    }

    const matches = await verifyPassword(
      input.password,
      account.passwordSalt,
      account.passwordHash,
      account.passwordIterations,
    );
    if (!matches) {
      return { ok: false, error: "Invalid username or password." };
    }

    const now = Date.now();
    const sessionToken = this.createSession(account.id, now);
    this.persist();

    return {
      ok: true,
      sessionToken,
      profile: this.buildProfile(account),
    };
  }

  logout(sessionToken: string): void {
    if (typeof sessionToken !== "string") return;
    const token = sessionToken.trim();
    if (!token) return;
    if (this.sessions.delete(token)) {
      this.persist();
    }
  }

  getAccountByToken(
    sessionToken: string | null | undefined,
  ): PlayerProfile | null {
    if (!sessionToken || typeof sessionToken !== "string") return null;
    const token = sessionToken.trim();
    if (!token) return null;

    const session = this.sessions.get(token);
    if (!session) return null;

    if (session.expiresAt <= Date.now()) {
      this.sessions.delete(token);
      this.persist();
      return null;
    }

    const account = this.accounts.get(session.accountId);
    if (!account) {
      this.sessions.delete(token);
      this.persist();
      return null;
    }

    return this.buildProfile(account);
  }

  getAccountById(accountId: string): PlayerProfile | null {
    if (!accountId || typeof accountId !== "string") return null;
    const account = this.accounts.get(accountId);
    return account ? this.buildProfile(account) : null;
  }

  getAccountByUsername(username: string): PlayerProfile | null {
    if (!username || typeof username !== "string") return null;
    const accountId = this.usernameToId.get(username.trim().toLowerCase());
    if (!accountId) return null;
    return this.getAccountById(accountId);
  }

  updateProfile(
    accountId: string,
    patch: { displayName?: string; avatarId?: number },
  ): { ok: boolean; error?: string; profile?: PlayerProfile } {
    if (!accountId || typeof accountId !== "string") {
      return { ok: false, error: "Account not found." };
    }
    const account = this.accounts.get(accountId);
    if (!account) {
      return { ok: false, error: "Account not found." };
    }
    if (!patch || typeof patch !== "object") {
      return { ok: false, error: "Invalid profile update." };
    }

    let nextDisplayName = account.displayName;
    if (patch.displayName !== undefined) {
      if (typeof patch.displayName !== "string") {
        return { ok: false, error: "Display name must be a string." };
      }
      const cleaned = sanitizeDisplayName(patch.displayName);
      if (cleaned.length === 0) {
        return { ok: false, error: "Display name cannot be empty." };
      }
      nextDisplayName = cleaned;
    }

    let nextAvatarId = account.avatarId;
    if (patch.avatarId !== undefined) {
      if (typeof patch.avatarId !== "number" || !Number.isFinite(patch.avatarId)) {
        return { ok: false, error: "Avatar ID must be a valid number." };
      }
      nextAvatarId = sanitizeAvatarId(patch.avatarId, account.avatarId);
    }

    account.displayName = nextDisplayName;
    account.avatarId = nextAvatarId;
    this.persist();

    return { ok: true, profile: this.buildProfile(account) };
  }

  listAccountsSummary(): AccountSummary[] {
    const profiles = Array.from(this.accounts.values()).map((acc) =>
      this.buildProfile(acc)
    );
    profiles.sort((a, b) =>
      b.xp - a.xp ||
      a.username.toLowerCase().localeCompare(b.username.toLowerCase())
    );
    return profiles.map((p) => ({
      id: p.id,
      username: p.username,
      displayName: p.displayName,
      avatarId: p.avatarId,
      level: p.level,
      rankTitle: p.rankTitle,
      winRatePct: p.stats.winRatePct,
      gamesPlayed: p.stats.gamesPlayed,
    }));
  }

  getLeaderboard(): LeaderboardEntry[] {
    const profiles = Array.from(this.accounts.values()).map((acc) =>
      this.buildProfile(acc)
    );

    profiles.sort((a, b) =>
      ((b.rankedPlayed ?? 0) > 0 ? 1 : 0) - ((a.rankedPlayed ?? 0) > 0 ? 1 : 0) ||
      (b.rating ?? INITIAL_ELO) - (a.rating ?? INITIAL_ELO) ||
      b.xp - a.xp ||
      b.stats.winRatePct - a.stats.winRatePct ||
      b.stats.gamesWon - a.stats.gamesWon ||
      a.username.toLowerCase().localeCompare(b.username.toLowerCase())
    );

    return profiles.map((p, idx) => ({
      rank: idx + 1,
      id: p.id,
      username: p.username,
      displayName: p.displayName,
      avatarId: p.avatarId,
      level: p.level,
      rankTitle: p.rankTitle,
      rating: p.rating ?? INITIAL_ELO,
      peakRating: p.peakRating ?? INITIAL_ELO,
      ratingTier: p.ratingTier ?? "Unranked",
      rankedPlayed: p.rankedPlayed ?? 0,
      rankedWon: p.rankedWon ?? 0,
      xp: p.xp,
      gamesPlayed: p.stats.gamesPlayed,
      gamesWon: p.stats.gamesWon,
      winRatePct: p.stats.winRatePct,
      bluffRatePct: p.stats.bluffRatePct,
      bluffSuccessRatePct: p.stats.bluffSuccessRatePct,
      challengeAccuracyPct: p.stats.challengeAccuracyPct,
      eliminationsScored: p.stats.eliminationsScored,
      bestWinStreak: p.stats.bestWinStreak,
      favoriteRole: p.stats.favoriteRole,
      unlockedAchievementCount: p.unlockedAchievementCount,
      totalAchievements: ACHIEVEMENT_DEFS.length,
    }));
  }

  /**
   * Records a completed GameState (phase === "GAME_OVER") for all human players
   * linked to an accountId. Idempotent by matchId.
   */
  recordCompletedMatch(state: GameState): MatchProgressDelta[] {
    if (!state || state.phase !== "GAME_OVER") {
      return [];
    }
    if (typeof state.matchId !== "string" || state.matchId.trim().length === 0) {
      return [];
    }
    if (this.recordedMatchIds.has(state.matchId)) {
      return [];
    }

    // Resolve linked human players (deduplicated by accountId if the same
    // account somehow sits in two seats, preferring the winning seat).
    const linkedByAccount = new Map<string, PlayerState>();
    for (const player of state.players) {
      if (player.kind !== "human") continue;
      const seatAccountId = state.config.seats.find(
        (s) => s.seatIndex === player.seatIndex,
      )?.accountId ?? null;
      const resolvedAccountId = player.accountId ?? seatAccountId;
      if (!resolvedAccountId || !this.accounts.has(resolvedAccountId)) continue;

      const existing = linkedByAccount.get(resolvedAccountId);
      if (!existing || state.winnerId === player.id) {
        linkedByAccount.set(resolvedAccountId, player);
      }
    }

    if (linkedByAccount.size === 0) {
      return [];
    }

    this.recordedMatchIds.add(state.matchId);
    this.recordedMatchOrder.push(state.matchId);
    if (this.recordedMatchOrder.length > MAX_RECORDED_MATCH_IDS) {
      const oldest = this.recordedMatchOrder.shift();
      if (oldest) {
        this.recordedMatchIds.delete(oldest);
      }
    }

    const now = Date.now();
    const playerCount = state.players.length;
    const playMode = state.config.playMode;
    const isRanked = Boolean(state.config.ranked || playMode === "online");
    const eloDeltas = this.db && isRanked
      ? this.db.applyMatchEloUpdates(
        state.matchId,
        state.players.map((p) => ({
          accountId: p.kind === "human"
            ? (p.accountId ?? state.config.seats.find((s) => s.seatIndex === p.seatIndex)?.accountId ?? null)
            : null,
          won: state.winnerId === p.id,
          isBot: p.kind === "bot",
          botDifficulty: p.botDifficulty,
        })),
        now,
      )
      : new Map<string, { before: number; after: number; delta: number }>();
    const deltas: MatchProgressDelta[] = [];

    for (const [accountId, player] of linkedByAccount.entries()) {
      const account = this.accounts.get(accountId);
      if (!account) continue;

      const previousLevel = computeLevelProgress(account.xp).level;
      const won = state.winnerId === player.id;
      const liveCardsRemaining = player.cards.filter((c) => !c.revealed).length;
      const botDifficulties = getOpponentBotDifficulties(state, player.id);

      const mStats = player.stats;
      const turnsTaken = safeNonNegativeInt(mStats.turnsTaken);
      const roleClaimsMade = safeNonNegativeInt(mStats.roleClaimsMade);
      const bluffsAttempted = safeNonNegativeInt(mStats.bluffsAttempted);
      const bluffsSucceeded = safeNonNegativeInt(mStats.bluffsSucceeded);
      const bluffsCaught = safeNonNegativeInt(mStats.bluffsCaught);
      const challengesMade = safeNonNegativeInt(mStats.challengesMade);
      const challengesWon = safeNonNegativeInt(mStats.challengesWon);
      const blocksMade = safeNonNegativeInt(mStats.blocksMade);
      const blocksSucceeded = safeNonNegativeInt(mStats.blocksSucceeded);
      const coupsLaunched = safeNonNegativeInt(mStats.coupsLaunched);
      const assassinationsLanded = safeNonNegativeInt(
        mStats.assassinationsLanded,
      );
      const stealsSucceeded = safeNonNegativeInt(mStats.stealsSucceeded);
      const eliminationsScored = safeNonNegativeInt(mStats.eliminationsScored);
      const coinsEarned = safeNonNegativeInt(mStats.coinsEarned);

      // 1. Update lifetime raw counters
      const raw = account.stats;
      raw.gamesPlayed += 1;
      if (won) {
        raw.gamesWon += 1;
        raw.currentWinStreak += 1;
        if (raw.currentWinStreak > raw.bestWinStreak) {
          raw.bestWinStreak = raw.currentWinStreak;
        }
        if (liveCardsRemaining === 2) {
          raw.perfectWins += 1;
        }
      } else {
        raw.gamesLost += 1;
        raw.currentWinStreak = 0;
      }

      raw.totalTurnsPlayed += turnsTaken;
      raw.roleClaimsMade += roleClaimsMade;
      raw.bluffsAttempted += bluffsAttempted;
      raw.bluffsSucceeded += bluffsSucceeded;
      raw.bluffsCaught += bluffsCaught;
      raw.challengesMade += challengesMade;
      raw.challengesWon += challengesWon;
      raw.blocksMade += blocksMade;
      raw.blocksSucceeded += blocksSucceeded;
      raw.coupsLaunched += coupsLaunched;
      raw.assassinationsLanded += assassinationsLanded;
      raw.stealsSucceeded += stealsSucceeded;
      raw.eliminationsScored += eliminationsScored;
      raw.coinsEarned += coinsEarned;

      for (const role of ALL_ROLES) {
        raw.rolesClaimed[role] += safeNonNegativeInt(
          mStats.rolesClaimed?.[role],
        );
      }

      if (
        playMode === "solo" ||
        playMode === "online" ||
        playMode === "pass_and_play"
      ) {
        raw.byMode[playMode].played += 1;
        if (won) {
          raw.byMode[playMode].won += 1;
        }
      }

      for (const diff of botDifficulties) {
        raw.vsDifficulty[diff].played += 1;
        if (won) {
          raw.vsDifficulty[diff].won += 1;
        }
      }

      // 2. Compute Match XP & Level progression
      const { total: xpEarned, breakdown: xpBreakdown } =
        computeMatchXpBreakdown({
          won,
          liveCardsRemaining,
          bluffsSucceeded,
          challengesWon,
          eliminationsScored,
          botDifficulties,
          playerCount,
        });

      account.xp += xpEarned;
      account.lastPlayedAt = now;

      const elo = eloDeltas.get(accountId);
      // 3. Prepend match history entry (cap at 20)
      const historyEntry: MatchHistoryEntry = {
        matchId: state.matchId,
        timestamp: now,
        playMode,
        playerCount,
        won,
        liveCardsRemaining,
        turns: state.turnNumber > 0 ? state.turnNumber : turnsTaken,
        roleClaimsMade,
        bluffsAttempted,
        bluffsSucceeded,
        bluffsCaught,
        challengesMade,
        challengesWon,
        blocksMade,
        blocksSucceeded,
        eliminationsScored,
        coinsEarned,
        xpEarned,
        ranked: isRanked,
        ...(elo
          ? { ratingBefore: elo.before, ratingAfter: elo.after, ratingDelta: elo.delta }
          : {}),
        opponents: state.players
          .filter((other) => other.id !== player.id)
          .map((other) => other.name),
        botDifficulties: [...botDifficulties],
      };

      account.recentMatches = [historyEntry, ...account.recentMatches].slice(
        0,
        MAX_RECENT_MATCHES,
      );

      // 4. Evaluate all 10 Court Achievements
      const updatedStats = computeLifetimeStats(raw);
      const matchContext: MatchAchievementContext = {
        won,
        playerCount,
        bluffsAttempted,
        bluffsSucceeded,
      };
      const newlyUnlockedAchievements: AchievementStatus[] = [];

      for (const def of ACHIEVEMENT_DEFS) {
        if (typeof account.unlockedAchievements[def.id] === "number") {
          continue;
        }
        if (def.isUnlockedBy(updatedStats, matchContext)) {
          account.unlockedAchievements[def.id] = now;
          newlyUnlockedAchievements.push({
            id: def.id,
            title: def.title,
            description: def.description,
            icon: def.icon,
            unlocked: true,
            unlockedAt: now,
            progressCurrent: def.progressTarget,
            progressTarget: def.progressTarget,
          });
        }
      }

      // 5. Build updated profile & delta
      const profile = this.buildProfile(account);
      deltas.push({
        accountId: account.id,
        playerId: player.id,
        username: account.username,
        displayName: account.displayName,
        won,
        xpEarned,
        xpBreakdown,
        previousLevel,
        newLevel: profile.level,
        leveledUp: profile.level > previousLevel,
        ...(elo
          ? { ratingBefore: elo.before, ratingAfter: elo.after, ratingDelta: elo.delta }
          : {}),
        rankTitle: profile.rankTitle,
        newlyUnlockedAchievements,
        profile,
      });
    }

    if (this.db) {
      this.db.recordMatch({
        id: state.matchId,
        playMode,
        ranked: isRanked,
        playerCount,
        winnerId: state.winnerId,
        turns: state.turnNumber,
        winReason: state.winReason,
        createdAt: now,
        participants: state.players.map((p) => {
          const aid = p.kind === "human"
            ? (p.accountId ?? state.config.seats.find((s) => s.seatIndex === p.seatIndex)?.accountId ?? null)
            : null;
          const elo = aid ? eloDeltas.get(aid) : undefined;
          const delta = aid ? deltas.find((d) => d.accountId === aid) : undefined;
          return {
            accountId: aid,
            playerName: p.name,
            isBot: p.kind === "bot",
            botDifficulty: p.botDifficulty ?? null,
            won: state.winnerId === p.id,
            liveCards: p.cards.filter((c) => !c.revealed).length,
            ratingBefore: elo?.before ?? null,
            ratingAfter: elo?.after ?? null,
            ratingDelta: elo?.delta ?? null,
            xpEarned: delta?.xpEarned ?? 0,
            statsJson: JSON.stringify(p.stats),
          };
        }),
      });
    }

    this.persist();
    return deltas;
  }
}
