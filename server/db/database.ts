/**
 * DARBAR (दरबार) — Embedded SQL Relational Database (node:sqlite, WAL mode)
 * Zero external dependencies. Normalized tables for:
 *  - accounts (with ELO skill rating & career stats)
 *  - sessions (token hashes)
 *  - matches & match_participants & rating_history
 *  - scheduled_rooms & scheduled_room_members
 *
 * Configure file location via DARBAR_DB_PATH (default: data/darbar.sqlite).
 */

import { DatabaseSync } from "node:sqlite";

export interface DbScheduledMember {
  scheduleCode: string;
  memberKey: string;
  name: string;
  accountId: string | null;
  joinedAt: number;
}

export interface DbScheduledRoom {
  code: string;
  roomCode: string | null;
  title: string;
  hostName: string;
  hostKey: string;
  hostAccountId: string | null;
  scheduledForMs: number;
  maxPlayers: number;
  fillWithBots: boolean;
  botDifficulty: "easy" | "intermediate" | "expert" | "grandmaster";
  responseTimerSec: number;
  ranked: boolean;
  status: "scheduled" | "open" | "cancelled";
  createdAt: number;
  members: DbScheduledMember[];
}

export interface DbRatingSnapshot {
  accountId: string;
  rating: number;
  peakRating: number;
  rankedPlayed: number;
  rankedWon: number;
}

export interface DbRatingHistoryPoint {
  id: number;
  accountId: string;
  matchId: string;
  rating: number;
  delta: number;
  createdAt: number;
}

export interface DbMatchRecord {
  id: string;
  playMode: string;
  ranked: boolean;
  playerCount: number;
  winnerId: string | null;
  turns: number;
  winReason: string | null;
  createdAt: number;
  participants: Array<{
    accountId: string | null;
    playerName: string;
    isBot: boolean;
    botDifficulty: string | null;
    won: boolean;
    liveCards: number;
    ratingBefore: number | null;
    ratingAfter: number | null;
    ratingDelta: number | null;
    xpEarned: number;
    statsJson: string;
  }>;
}

export const INITIAL_ELO = 1200;

export const BOT_ELO_BY_DIFFICULTY: Record<
  "easy" | "intermediate" | "expert" | "grandmaster",
  number
> = {
  easy: 900,
  intermediate: 1200,
  expert: 1500,
  grandmaster: 1800,
};

export function getRatingTier(rating: number, rankedPlayed: number): string {
  if (rankedPlayed < 3) return "Unranked";
  if (rating >= 1750) return "Samrat";
  if (rating >= 1580) return "Maharaja";
  if (rating >= 1420) return "Senapati";
  if (rating >= 1280) return "Vizier";
  if (rating >= 1140) return "Diwan";
  if (rating >= 1000) return "Courtier";
  return "Novice";
}

export function resolveDbPath(): string {
  try {
    const perm = Deno.permissions.querySync({ name: "env", variable: "DARBAR_DB_PATH" });
    if (perm.state === "granted") {
      const override = Deno.env.get("DARBAR_DB_PATH")?.trim();
      if (override) return override;
    }
  } catch {
    // Ignore permission errors in restricted contexts
  }
  return "data/darbar.sqlite";
}

function ensureParentDir(filePath: string): void {
  if (filePath === ":memory:") return;
  const slash = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  if (slash <= 0) return;
  const dir = filePath.slice(0, slash);
  try {
    Deno.mkdirSync(dir, { recursive: true });
  } catch {
    // Ignore if exists or read-only
  }
}

export class DarbarDatabase {
  public readonly filePath: string;
  private readonly db: DatabaseSync;

  constructor(filePath: string = resolveDbPath()) {
    this.filePath = filePath;
    ensureParentDir(filePath);
    this.db = new DatabaseSync(filePath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS kv_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS account_ratings (
        account_id TEXT PRIMARY KEY,
        rating REAL NOT NULL DEFAULT 1200,
        peak_rating REAL NOT NULL DEFAULT 1200,
        ranked_played INTEGER NOT NULL DEFAULT 0,
        ranked_won INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        play_mode TEXT NOT NULL,
        ranked INTEGER NOT NULL DEFAULT 0,
        player_count INTEGER NOT NULL,
        winner_id TEXT,
        turns INTEGER NOT NULL DEFAULT 0,
        win_reason TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS match_participants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id TEXT NOT NULL,
        account_id TEXT,
        player_name TEXT NOT NULL,
        is_bot INTEGER NOT NULL DEFAULT 0,
        bot_difficulty TEXT,
        won INTEGER NOT NULL DEFAULT 0,
        live_cards INTEGER NOT NULL DEFAULT 0,
        rating_before REAL,
        rating_after REAL,
        rating_delta REAL,
        xp_earned INTEGER NOT NULL DEFAULT 0,
        stats_json TEXT NOT NULL,
        FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_mp_account ON match_participants(account_id);

      CREATE TABLE IF NOT EXISTS rating_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id TEXT NOT NULL,
        match_id TEXT NOT NULL,
        rating REAL NOT NULL,
        delta REAL NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_rh_account ON rating_history(account_id);

      CREATE TABLE IF NOT EXISTS scheduled_rooms (
        code TEXT PRIMARY KEY,
        room_code TEXT,
        title TEXT NOT NULL,
        host_name TEXT NOT NULL,
        host_key TEXT NOT NULL,
        host_account_id TEXT,
        scheduled_for_ms INTEGER NOT NULL,
        max_players INTEGER NOT NULL DEFAULT 4,
        fill_with_bots INTEGER NOT NULL DEFAULT 1,
        bot_difficulty TEXT NOT NULL DEFAULT 'intermediate',
        response_timer_sec INTEGER NOT NULL DEFAULT 15,
        ranked INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'scheduled',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scheduled_room_members (
        schedule_code TEXT NOT NULL,
        member_key TEXT NOT NULL,
        name TEXT NOT NULL,
        account_id TEXT,
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (schedule_code, member_key),
        FOREIGN KEY (schedule_code) REFERENCES scheduled_rooms(code) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS account_store_snapshot (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        payload TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      // Already closed
    }
  }

  getHealth(): { engine: string; path: string; matches: number; scheduledRooms: number; ratedAccounts: number } {
    const matches = Number((this.db.prepare("SELECT COUNT(*) AS c FROM matches").get() as { c: number }).c);
    const scheduledRooms = Number(
      (this.db.prepare("SELECT COUNT(*) AS c FROM scheduled_rooms WHERE status != 'cancelled'").get() as { c: number }).c,
    );
    const ratedAccounts = Number(
      (this.db.prepare("SELECT COUNT(*) AS c FROM account_ratings").get() as { c: number }).c,
    );
    return {
      engine: "sqlite-wal",
      path: this.filePath,
      matches,
      scheduledRooms,
      ratedAccounts,
    };
  }

  // ---- Account Store SQLite Snapshot (durable accounts + sessions) ----

  loadAccountStoreSnapshot(): string | null {
    const row = this.db
      .prepare("SELECT payload FROM account_store_snapshot WHERE id = 1")
      .get() as { payload: string } | undefined;
    return row ? row.payload : null;
  }

  saveAccountStoreSnapshot(payload: string): void {
    this.db
      .prepare(
        `INSERT INTO account_store_snapshot (id, payload, updated_at)
         VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
      )
      .run(payload, Date.now());
  }

  // ---- ELO Skill Ratings ----

  getRating(accountId: string): DbRatingSnapshot {
    const row = this.db
      .prepare(
        "SELECT account_id, rating, peak_rating, ranked_played, ranked_won FROM account_ratings WHERE account_id = ?",
      )
      .get(accountId) as
      | {
          account_id: string;
          rating: number;
          peak_rating: number;
          ranked_played: number;
          ranked_won: number;
        }
      | undefined;
    if (!row) {
      return {
        accountId,
        rating: INITIAL_ELO,
        peakRating: INITIAL_ELO,
        rankedPlayed: 0,
        rankedWon: 0,
      };
    }
    return {
      accountId: row.account_id,
      rating: Math.round(row.rating),
      peakRating: Math.round(row.peak_rating),
      rankedPlayed: row.ranked_played,
      rankedWon: row.ranked_won,
    };
  }

  getAllRatings(): Map<string, DbRatingSnapshot> {
    const rows = this.db
      .prepare("SELECT account_id, rating, peak_rating, ranked_played, ranked_won FROM account_ratings")
      .all() as Array<{
      account_id: string;
      rating: number;
      peak_rating: number;
      ranked_played: number;
      ranked_won: number;
    }>;
    const map = new Map<string, DbRatingSnapshot>();
    for (const r of rows) {
      map.set(r.account_id, {
        accountId: r.account_id,
        rating: Math.round(r.rating),
        peakRating: Math.round(r.peak_rating),
        rankedPlayed: r.ranked_played,
        rankedWon: r.ranked_won,
      });
    }
    return map;
  }

  applyMatchEloUpdates(
    matchId: string,
    players: Array<{
      accountId: string | null;
      won: boolean;
      isBot: boolean;
      botDifficulty?: "easy" | "intermediate" | "expert" | "grandmaster";
    }>,
    now = Date.now(),
  ): Map<string, { before: number; after: number; delta: number }> {
    const results = new Map<string, { before: number; after: number; delta: number }>();
    const humanCount = players.filter((p) => !p.isBot && p.accountId).length;
    if (humanCount === 0 || players.length < 2) return results;

    // Lower K when bots fill seats so leaderboard ratings stay fair
    const kFactor = humanCount >= players.length ? 32 : 16;

    const currentRatings = players.map((p) => {
      if (p.isBot || !p.accountId) {
        return BOT_ELO_BY_DIFFICULTY[p.botDifficulty ?? "intermediate"];
      }
      return this.getRating(p.accountId).rating;
    });

    const upsert = this.db.prepare(
      `INSERT INTO account_ratings (account_id, rating, peak_rating, ranked_played, ranked_won, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET
         rating = excluded.rating,
         peak_rating = MAX(account_ratings.peak_rating, excluded.peak_rating),
         ranked_played = excluded.ranked_played,
         ranked_won = excluded.ranked_won,
         updated_at = excluded.updated_at`,
    );
    const insertHist = this.db.prepare(
      `INSERT INTO rating_history (account_id, match_id, rating, delta, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );

    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.isBot || !p.accountId) continue;

      const ri = currentRatings[i];
      let deltaSum = 0;
      const opponents = players.length - 1;
      for (let j = 0; j < players.length; j++) {
        if (i === j) continue;
        const rj = currentRatings[j];
        const expected = 1 / (1 + Math.pow(10, (rj - ri) / 400));
        const actual = p.won ? 1 : players[j].won ? 0 : 0.5;
        deltaSum += (kFactor / opponents) * (actual - expected);
      }

      const delta = Math.round(deltaSum);
      const after = Math.max(100, Math.round(ri + delta));
      const snap = this.getRating(p.accountId);
      const peak = Math.max(snap.peakRating, after);

      upsert.run(
        p.accountId,
        after,
        peak,
        snap.rankedPlayed + 1,
        snap.rankedWon + (p.won ? 1 : 0),
        now,
      );
      insertHist.run(p.accountId, matchId, after, delta, now);
      results.set(p.accountId, { before: ri, after, delta });
    }

    return results;
  }

  getRatingHistory(accountId: string, limit = 20): DbRatingHistoryPoint[] {
    const rows = this.db
      .prepare(
        `SELECT id, account_id, match_id, rating, delta, created_at
         FROM rating_history WHERE account_id = ? ORDER BY id DESC LIMIT ?`,
      )
      .all(accountId, limit) as Array<{
      id: number;
      account_id: string;
      match_id: string;
      rating: number;
      delta: number;
      created_at: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      accountId: r.account_id,
      matchId: r.match_id,
      rating: Math.round(r.rating),
      delta: Math.round(r.delta),
      createdAt: r.created_at,
    }));
  }

  // ---- Matches Ledger ----

  recordMatch(record: DbMatchRecord): void {
    const insertMatch = this.db.prepare(
      `INSERT OR IGNORE INTO matches (id, play_mode, ranked, player_count, winner_id, turns, win_reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const info = insertMatch.run(
      record.id,
      record.playMode,
      record.ranked ? 1 : 0,
      record.playerCount,
      record.winnerId,
      record.turns,
      record.winReason,
      record.createdAt,
    );
    if (Number(info.changes) === 0) return;

    const insertPart = this.db.prepare(
      `INSERT INTO match_participants (
         match_id, account_id, player_name, is_bot, bot_difficulty,
         won, live_cards, rating_before, rating_after, rating_delta, xp_earned, stats_json
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const part of record.participants) {
      insertPart.run(
        record.id,
        part.accountId,
        part.playerName,
        part.isBot ? 1 : 0,
        part.botDifficulty,
        part.won ? 1 : 0,
        part.liveCards,
        part.ratingBefore,
        part.ratingAfter,
        part.ratingDelta,
        part.xpEarned,
        part.statsJson,
      );
    }
  }

  // ---- Scheduled Rooms ----

  createScheduledRoom(room: Omit<DbScheduledRoom, "members">): DbScheduledRoom {
    this.db
      .prepare(
        `INSERT INTO scheduled_rooms (
           code, room_code, title, host_name, host_key, host_account_id,
           scheduled_for_ms, max_players, fill_with_bots, bot_difficulty,
           response_timer_sec, ranked, status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        room.code,
        room.roomCode,
        room.title,
        room.hostName,
        room.hostKey,
        room.hostAccountId,
        room.scheduledForMs,
        room.maxPlayers,
        room.fillWithBots ? 1 : 0,
        room.botDifficulty,
        room.responseTimerSec,
        room.ranked ? 1 : 0,
        room.status,
        room.createdAt,
      );

    this.addScheduledMember(room.code, room.hostKey, room.hostName, room.hostAccountId, room.createdAt);
    return this.getScheduledRoom(room.code)!;
  }

  addScheduledMember(
    scheduleCode: string,
    memberKey: string,
    name: string,
    accountId: string | null,
    joinedAt = Date.now(),
  ): { ok: boolean; error?: string } {
    const room = this.getScheduledRoom(scheduleCode);
    if (!room) return { ok: false, error: "Scheduled room not found." };
    if (room.status === "cancelled") return { ok: false, error: "This scheduled game was cancelled." };
    const already = room.members.some((m) => m.memberKey === memberKey);
    if (!already && room.members.length >= room.maxPlayers) {
      return { ok: false, error: "This scheduled room is full." };
    }
    this.db
      .prepare(
        `INSERT INTO scheduled_room_members (schedule_code, member_key, name, account_id, joined_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(schedule_code, member_key) DO UPDATE SET name = excluded.name, account_id = excluded.account_id`,
      )
      .run(scheduleCode, memberKey, name, accountId, joinedAt);
    return { ok: true };
  }

  removeScheduledMember(scheduleCode: string, memberKey: string): void {
    this.db
      .prepare("DELETE FROM scheduled_room_members WHERE schedule_code = ? AND member_key = ?")
      .run(scheduleCode, memberKey);
  }

  updateScheduledRoomStatus(
    code: string,
    status: "scheduled" | "open" | "cancelled",
    roomCode: string | null = null,
  ): DbScheduledRoom | null {
    this.db
      .prepare("UPDATE scheduled_rooms SET status = ?, room_code = COALESCE(?, room_code) WHERE code = ?")
      .run(status, roomCode, code);
    return this.getScheduledRoom(code);
  }

  getScheduledRoom(code: string): DbScheduledRoom | null {
    const row = this.db
      .prepare("SELECT * FROM scheduled_rooms WHERE code = ?")
      .get(code.toUpperCase()) as Record<string, unknown> | undefined;
    if (!row) return null;
    const members = this.db
      .prepare(
        "SELECT schedule_code, member_key, name, account_id, joined_at FROM scheduled_room_members WHERE schedule_code = ? ORDER BY joined_at ASC",
      )
      .all(String(row.code)) as Array<{
      schedule_code: string;
      member_key: string;
      name: string;
      account_id: string | null;
      joined_at: number;
    }>;
    return {
      code: String(row.code),
      roomCode: row.room_code ? String(row.room_code) : null,
      title: String(row.title),
      hostName: String(row.host_name),
      hostKey: String(row.host_key),
      hostAccountId: row.host_account_id ? String(row.host_account_id) : null,
      scheduledForMs: Number(row.scheduled_for_ms),
      maxPlayers: Number(row.max_players),
      fillWithBots: Boolean(row.fill_with_bots),
      botDifficulty: String(row.bot_difficulty) as DbScheduledRoom["botDifficulty"],
      responseTimerSec: Number(row.response_timer_sec),
      ranked: Boolean(row.ranked),
      status: String(row.status) as DbScheduledRoom["status"],
      createdAt: Number(row.created_at),
      members: members.map((m) => ({
        scheduleCode: m.schedule_code,
        memberKey: m.member_key,
        name: m.name,
        accountId: m.account_id,
        joinedAt: m.joined_at,
      })),
    };
  }

  listScheduledRooms(includePastMs = 2 * 60 * 60 * 1000): DbScheduledRoom[] {
    const cutoff = Date.now() - includePastMs;
    const rows = this.db
      .prepare(
        `SELECT code FROM scheduled_rooms
         WHERE status != 'cancelled' AND scheduled_for_ms >= ?
         ORDER BY scheduled_for_ms ASC LIMIT 40`,
      )
      .all(cutoff) as Array<{ code: string }>;
    return rows
      .map((r) => this.getScheduledRoom(r.code))
      .filter((r): r is DbScheduledRoom => r !== null);
  }
}
