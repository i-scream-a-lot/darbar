import {
  ACHIEVEMENT_DEFS,
  AccountStore,
  MAX_RECENT_MATCHES,
  PBKDF2_ITERATIONS,
  computeLevelProgress,
  getRankTitle,
} from "../accounts/accountStore.ts";
import type {
  BotDifficulty,
  GameState,
  InfluenceCard,
  PlayMode,
  PlayerMatchStats,
  PlayerState,
  Role,
  SeatConfig,
} from "../types.ts";

// ---------------------------------------------------------------------------
// Zero-dependency assertion helpers
// ---------------------------------------------------------------------------

function assert(
  condition: unknown,
  message = "Assertion failed",
): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEquals<T>(actual: T, expected: T, message?: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(
      `${message ? `${message}: ` : ""}Expected ${b}, got ${a}`,
    );
  }
}

function makeStats(
  partial: Partial<Omit<PlayerMatchStats, "rolesClaimed">> & {
    rolesClaimed?: Partial<Record<Role, number>>;
  } = {},
): PlayerMatchStats {
  return {
    turnsTaken: partial.turnsTaken ?? 5,
    roleClaimsMade: partial.roleClaimsMade ?? 0,
    bluffsAttempted: partial.bluffsAttempted ?? 0,
    bluffsSucceeded: partial.bluffsSucceeded ?? 0,
    bluffsCaught: partial.bluffsCaught ?? 0,
    challengesMade: partial.challengesMade ?? 0,
    challengesWon: partial.challengesWon ?? 0,
    blocksMade: partial.blocksMade ?? 0,
    blocksSucceeded: partial.blocksSucceeded ?? 0,
    coupsLaunched: partial.coupsLaunched ?? 0,
    assassinationsLanded: partial.assassinationsLanded ?? 0,
    stealsSucceeded: partial.stealsSucceeded ?? 0,
    lootsLaunched: partial.lootsLaunched ?? 0,
    maarkaatsLaunched: partial.maarkaatsLaunched ?? 0,
    balidhaansLaunched: partial.balidhaansLaunched ?? 0,
    eliminationsScored: partial.eliminationsScored ?? 0,
    coinsEarned: partial.coinsEarned ?? 0,
    rolesClaimed: {
      Yuvaraj: partial.rolesClaimed?.Yuvaraj ?? 0,
      Senapati: partial.rolesClaimed?.Senapati ?? 0,
      Jasoos: partial.rolesClaimed?.Jasoos ?? 0,
      Mantri: partial.rolesClaimed?.Mantri ?? 0,
      Tahsildar: partial.rolesClaimed?.Tahsildar ?? 0,
      Vetal: partial.rolesClaimed?.Vetal ?? 0,
    },
  };
}

function makeCards(liveCount: number, prefix: string): InfluenceCard[] {
  return [
    { id: `${prefix}-c1`, role: "Tahsildar", revealed: liveCount < 1 },
    { id: `${prefix}-c2`, role: "Yuvaraj", revealed: liveCount < 2 },
  ];
}

interface SyntheticPlayerInput {
  id: string;
  name: string;
  kind: "human" | "bot";
  accountId?: string | null;
  accountUsername?: string | null;
  botDifficulty?: BotDifficulty;
  liveCards?: number;
  stats?: Partial<Omit<PlayerMatchStats, "rolesClaimed">> & {
    rolesClaimed?: Partial<Record<Role, number>>;
  };
}

function makeCompletedGameState(params: {
  matchId: string;
  playMode?: PlayMode;
  turnNumber?: number;
  winnerId: string;
  players: SyntheticPlayerInput[];
  phase?: GameState["phase"];
}): GameState {
  const playMode = params.playMode ?? "solo";
  const seats: SeatConfig[] = params.players.map((p, idx) => ({
    seatIndex: idx,
    kind: p.kind,
    name: p.name,
    botDifficulty: p.botDifficulty ?? "intermediate",
    avatarId: idx % 6,
    occupiedByClientId: p.kind === "human" ? `client-${idx}` : null,
    connected: true,
    isHost: idx === 0,
    accountId: p.accountId ?? null,
    accountUsername: p.accountUsername ?? null,
  }));

  const players: PlayerState[] = params.players.map((p, idx) => {
    const liveCards = p.liveCards ?? (p.id === params.winnerId ? 1 : 0);
    return {
      id: p.id,
      seatIndex: idx,
      name: p.name,
      kind: p.kind,
      botDifficulty: p.kind === "bot"
        ? (p.botDifficulty ?? "intermediate")
        : undefined,
      avatarId: idx % 6,
      accountId: p.accountId ?? null,
      accountUsername: p.accountUsername ?? null,
      coins: 2,
      cards: makeCards(liveCards, p.id),
      eliminated: liveCards === 0,
      connected: true,
      stats: makeStats(p.stats),
    };
  });

  return {
    matchId: params.matchId,
    config: {
      playMode,
      seats,
      twoPlayerVariant: "standard",
      responseTimerSec: 15,
      showCardTracker: true,
      botSpeedMs: 800,
    },
    phase: params.phase ?? "GAME_OVER",
    turnNumber: params.turnNumber ?? 10,
    currentTurnPlayerId: params.winnerId,
    players,
    courtDeck: [],
    treasury: 40,
    hasVetal: players.length >= 4,
    pendingAction: null,
    pendingLoss: null,
    pendingExchange: null,
    winnerId: params.winnerId,
    winReason: "last_standing",
    events: [],
    nextEventSeq: 1,
    phaseDeadlineMs: null,
  };
}

// ---------------------------------------------------------------------------
// 1. Registration, Validation, Login, Salt Uniqueness, Sessions & Profile
// ---------------------------------------------------------------------------

Deno.test("AccountStore: registration validation, case-insensitive uniqueness, sanitization", async () => {
  const store = new AccountStore({ filePath: null });

  // Invalid usernames
  assertEquals(
    (await store.register({ username: "a", password: "secret" })).ok,
    false,
    "1-char username should fail",
  );
  assertEquals(
    (await store.register({
      username: "a".repeat(21),
      password: "secret",
    })).ok,
    false,
    "21-char username should fail",
  );
  assertEquals(
    (await store.register({ username: "_leading", password: "secret" })).ok,
    false,
    "Leading underscore should fail",
  );
  assertEquals(
    (await store.register({ username: "bad@char", password: "secret" })).ok,
    false,
    "Special symbols should fail",
  );

  // Invalid passwords
  assertEquals(
    (await store.register({ username: "ValidUser", password: "123" })).ok,
    false,
    "3-char password should fail",
  );
  assertEquals(
    (await store.register({
      username: "ValidUser",
      password: "x".repeat(129),
    })).ok,
    false,
    "129-char password should fail",
  );

  // Valid registration with displayName sanitization & avatarId clamping
  const reg1 = await store.register({
    username: "  Lady_Vex-1  ",
    password: "pass",
    displayName: "  \u0000\u0007Rani Meera of the Grand Darbar Court\u007f  ",
    avatarId: 99,
  });
  assert(reg1.ok && reg1.sessionToken && reg1.profile, "Expected valid reg1");
  assertEquals(reg1.sessionToken.length, 64, "32-byte hex session token");
  assertEquals(reg1.profile.username, "Lady_Vex-1");
  assertEquals(reg1.profile.displayName, "Rani Meera of the Gran");
  assertEquals(reg1.profile.displayName.length, 22);
  assertEquals(reg1.profile.avatarId, 5, "avatarId clamped to 5");
  assertEquals(reg1.profile.level, 1);
  assertEquals(reg1.profile.rankTitle, "Page of the Court");
  assertEquals(reg1.profile.xp, 0);
  assertEquals(reg1.profile.achievements.length, 10);
  assertEquals(reg1.profile.unlockedAchievementCount, 0);

  // Case-insensitive duplicate rejection
  const dup = await store.register({
    username: "lady_vex-1",
    password: "another-password",
  });
  assertEquals(dup.ok, false, "Duplicate case-insensitive username rejected");

  // Default displayName & negative avatarId clamping
  const reg2 = await store.register({
    username: "ab",
    password: "p".repeat(128),
    avatarId: -7,
  });
  assert(reg2.ok && reg2.profile, "Expected valid 2-char username & 128-char password");
  assertEquals(reg2.profile.displayName, "ab");
  assertEquals(reg2.profile.avatarId, 0);
});

Deno.test("AccountStore: login, session tokens, logout, profile updates & PBKDF2 salt uniqueness", async () => {
  const tmpDir = Deno.makeTempDirSync({ prefix: "darbar-accounts-crypto-" });
  const filePath = `${tmpDir}/accounts.json`;

  try {
    const store = new AccountStore({ filePath });

    // Register two accounts with the exact same password
    const r1 = await store.register({
      username: "Machiavelli",
      password: "SharedPassword123!",
      avatarId: 2,
    });
    const r2 = await store.register({
      username: "Borgia",
      password: "SharedPassword123!",
      avatarId: 4,
    });
    assert(r1.ok && r1.sessionToken && r1.profile);
    assert(r2.ok && r2.sessionToken && r2.profile);

    // Inspect raw persisted JSON to confirm distinct random PBKDF2 salts & hashes
    const persisted = JSON.parse(Deno.readTextFileSync(filePath)) as {
      accounts: Array<{
        username: string;
        passwordSalt: string;
        passwordHash: string;
        passwordIterations: number;
      }>;
    };
    assertEquals(persisted.accounts.length, 2);
    const [a1, a2] = persisted.accounts;
    assertEquals(a1.passwordSalt.length, 32, "16-byte hex salt");
    assertEquals(a2.passwordSalt.length, 32, "16-byte hex salt");
    assert(a1.passwordSalt !== a2.passwordSalt, "Salts must be unique");
    assertEquals(a1.passwordHash.length, 64, "32-byte derived hash hex");
    assert(a1.passwordHash !== a2.passwordHash, "Hashes must differ per salt");
    assertEquals(a1.passwordIterations, PBKDF2_ITERATIONS);

    // Password fields must never appear on PlayerProfile
    assertEquals(
      "passwordHash" in (r1.profile as unknown as Record<string, unknown>),
      false,
    );
    assertEquals(
      "passwordSalt" in (r1.profile as unknown as Record<string, unknown>),
      false,
    );

    // Login failure cases
    assertEquals(
      (await store.login({ username: "Machiavelli", password: "wrong" })).ok,
      false,
    );
    assertEquals(
      (await store.login({ username: "NonExistent", password: "SharedPassword123!" })).ok,
      false,
    );

    // Case-insensitive login success issues distinct session token
    const loginRes = await store.login({
      username: "  machiavelli ",
      password: "SharedPassword123!",
    });
    assert(loginRes.ok && loginRes.sessionToken && loginRes.profile);
    assert(loginRes.sessionToken !== r1.sessionToken);
    assertEquals(loginRes.profile.id, r1.profile.id);

    // Token & lookup queries
    assertEquals(
      store.getAccountByToken(r1.sessionToken)?.id,
      r1.profile.id,
    );
    assertEquals(
      store.getAccountByToken(loginRes.sessionToken)?.id,
      r1.profile.id,
    );
    assertEquals(store.getAccountByToken(null), null);
    assertEquals(store.getAccountByToken(undefined), null);
    assertEquals(store.getAccountByToken("invalid-token"), null);
    assertEquals(
      store.getAccountByUsername("MACHIAVELLI")?.id,
      r1.profile.id,
    );
    assertEquals(store.getAccountById(r1.profile.id)?.username, "Machiavelli");

    // Logout revokes only the logged-out token
    store.logout(r1.sessionToken);
    assertEquals(store.getAccountByToken(r1.sessionToken), null);
    assertEquals(
      store.getAccountByToken(loginRes.sessionToken)?.id,
      r1.profile.id,
    );

    // Profile update
    const badUpdate = store.updateProfile(r1.profile.id, {
      displayName: "  \u0000\u001f  ",
    });
    assertEquals(badUpdate.ok, false, "Empty sanitized displayName rejected");

    const missingUpdate = store.updateProfile("acct_missing", { avatarId: 1 });
    assertEquals(missingUpdate.ok, false);

    const goodUpdate = store.updateProfile(r1.profile.id, {
      displayName: "Niccolo\u0007 the Fox",
      avatarId: 8,
    });
    assert(goodUpdate.ok && goodUpdate.profile);
    assertEquals(goodUpdate.profile.displayName, "Niccolo the Fox");
    assertEquals(goodUpdate.profile.avatarId, 5);

    const summary = store.listAccountsSummary();
    assertEquals(summary.length, 2);
    const machSummary = summary.find((s) => s.id === r1.profile!.id);
    assert(machSummary);
    assertEquals(machSummary.displayName, "Niccolo the Fox");
    assertEquals(machSummary.avatarId, 5);
  } finally {
    Deno.removeSync(tmpDir, { recursive: true });
  }
});

// ---------------------------------------------------------------------------
// 2. Level Curve & Court Rank Titles
// ---------------------------------------------------------------------------

Deno.test("AccountStore: level curve thresholds and court rank titles", () => {
  const cases: Array<[number, number, number, number, string]> = [
    [0, 1, 0, 100, "Page of the Court"],
    [50, 1, 50, 100, "Page of the Court"],
    [99, 1, 99, 100, "Page of the Court"],
    [100, 2, 0, 150, "Initiate Envoy"],
    [175, 2, 75, 150, "Initiate Envoy"],
    [250, 3, 0, 200, "Guild Factor"],
    [450, 4, 0, 250, "Court Strategist"],
    [700, 5, 0, 300, "Shadow Consigliere"],
    [1000, 6, 0, 350, "Shadow Consigliere"],
    [1350, 7, 0, 400, "Grand Magistrate"],
    [1750, 8, 0, 450, "Grand Magistrate"],
    [2200, 9, 0, 500, "Sovereign Regent"],
    [3250, 11, 0, 600, "Sovereign Regent"],
    [3850, 12, 0, 650, "Imperial Archon"],
    [6000, 15, 50, 800, "Imperial Archon"],
  ];

  for (const [xp, level, curr, next, title] of cases) {
    const p = computeLevelProgress(xp);
    assertEquals(p.level, level, `xp=${xp} level`);
    assertEquals(p.currentLevelXp, curr, `xp=${xp} currentLevelXp`);
    assertEquals(p.nextLevelXp, next, `xp=${xp} nextLevelXp`);
    assertEquals(p.rankTitle, title, `xp=${xp} rankTitle`);
    assertEquals(getRankTitle(level), title, `getRankTitle(${level})`);
  }

  // Level progress rounding to 1 decimal place (1/3 of 150 = 50 -> 33.3%, 2/3 -> 66.7%)
  assertEquals(computeLevelProgress(150).levelProgressPct, 33.3);
  assertEquals(computeLevelProgress(200).levelProgressPct, 66.7);
});

// ---------------------------------------------------------------------------
// 3. Atomic Disk Persistence & Session Reload Across Restarts
// ---------------------------------------------------------------------------

Deno.test("AccountStore: atomic JSON persistence reloads accounts, sessions, stats, achievements & idempotency", async () => {
  const tmpDir = Deno.makeTempDirSync({ prefix: "darbar-accounts-persist-" });
  const nestedDir = `${tmpDir}/nested/state`;
  const filePath = `${nestedDir}/accounts.json`;

  try {
    // Graceful boot when file does not exist
    const store1 = new AccountStore({ filePath });
    assertEquals(store1.listAccountsSummary().length, 0);

    const reg = await store1.register({
      username: "DuchessAria",
      password: "court-password",
      displayName: "Duchess Aria",
      avatarId: 3,
    });
    assert(reg.ok && reg.sessionToken && reg.profile);
    const accountId = reg.profile.id;
    const token = reg.sessionToken;

    const matchState = makeCompletedGameState({
      matchId: "match-persist-001",
      playMode: "solo",
      turnNumber: 12,
      winnerId: "p1",
      players: [
        {
          id: "p1",
          name: "Duchess Aria",
          kind: "human",
          accountId,
          liveCards: 2,
          stats: {
            turnsTaken: 6,
            roleClaimsMade: 4,
            bluffsAttempted: 0,
            bluffsSucceeded: 0,
            challengesMade: 2,
            challengesWon: 2,
            eliminationsScored: 1,
            coinsEarned: 18,
            rolesClaimed: { Tahsildar: 3, Jasoos: 1 },
          },
        },
        {
          id: "b1",
          name: "Raja Vikram",
          kind: "bot",
          botDifficulty: "expert",
          liveCards: 0,
        },
      ],
    });

    const deltas1 = store1.recordCompletedMatch(matchState);
    assertEquals(deltas1.length, 1);

    // Ensure no leftover .tmp files exist in directory
    const entries = Array.from(Deno.readDirSync(nestedDir)).map((e) => e.name);
    assertEquals(entries, ["accounts.json"]);

    // Inject an expired session into the JSON file to verify boot prunes expired tokens
    const rawJson = JSON.parse(Deno.readTextFileSync(filePath)) as {
      sessions: Array<{
        token: string;
        accountId: string;
        createdAt: number;
        expiresAt: number;
      }>;
    };
    rawJson.sessions.push({
      token: "expired-dead-token-1234",
      accountId,
      createdAt: Date.now() - 10_000,
      expiresAt: Date.now() - 1_000,
    });
    Deno.writeTextFileSync(filePath, JSON.stringify(rawJson, null, 2));

    // Re-instantiate brand new AccountStore pointing at same file
    const store2 = new AccountStore({ filePath });

    // Expired token rejected, active token works across restart
    assertEquals(store2.getAccountByToken("expired-dead-token-1234"), null);
    const reloaded = store2.getAccountByToken(token);
    assert(reloaded, "Active session token must persist across restart");

    assertEquals(reloaded.id, accountId);
    assertEquals(reloaded.username, "DuchessAria");
    assertEquals(reloaded.displayName, "Duchess Aria");
    assertEquals(reloaded.avatarId, 3);
    assertEquals(reloaded.xp, deltas1[0].profile.xp);
    assertEquals(reloaded.level, deltas1[0].profile.level);
    assertEquals(reloaded.stats, deltas1[0].profile.stats);
    assertEquals(reloaded.achievements, deltas1[0].profile.achievements);
    assertEquals(reloaded.recentMatches, deltas1[0].profile.recentMatches);

    // Login still works with persisted PBKDF2 salt + hash
    const reLogin = await store2.login({
      username: "DuchessAria",
      password: "court-password",
    });
    assert(reLogin.ok && reLogin.sessionToken);

    // Idempotency persists across restart!
    const dupDeltas = store2.recordCompletedMatch(matchState);
    assertEquals(
      dupDeltas.length,
      0,
      "Re-recording same matchId after restart must be ignored",
    );
    assertEquals(store2.getAccountById(accountId)?.stats.gamesPlayed, 1);
  } finally {
    Deno.removeSync(tmpDir, { recursive: true });
  }
});

// ---------------------------------------------------------------------------
// 4. Exact Stats Math, XP Breakdown, Caps, Streaks, History Cap & Idempotency
// ---------------------------------------------------------------------------

Deno.test("AccountStore: exact lifetime stats math, XP formula & caps, streaks, and idempotency", async () => {
  const store = new AccountStore({ filePath: null });
  const reg = await store.register({
    username: "Strategist",
    password: "password123",
  });
  assert(reg.ok && reg.profile);
  const accountId = reg.profile.id;

  // Non-GAME_OVER state must be ignored
  const inProgress = makeCompletedGameState({
    matchId: "m-in-progress",
    phase: "AWAITING_ACTION",
    winnerId: "p1",
    players: [
      { id: "p1", name: "Strategist", kind: "human", accountId, liveCards: 2 },
      { id: "b1", name: "Bot", kind: "bot", botDifficulty: "easy", liveCards: 1 },
    ],
  });
  assertEquals(store.recordCompletedMatch(inProgress).length, 0);

  // Match 1: Win 6-player solo match against 2 expert bots + 1 intermediate bot,
  // keeping 2 live cards (Perfect Victory), with stats testing XP caps!
  // XP expected:
  //   Participation: +25
  //   Victory: +65
  //   Perfect Victory: +20
  //   Successful Bluffs: min(50, 6*10) = +50
  //   Challenges Won: min(48, 5*12) = +48
  //   Eliminations: 2*15 = +30
  //   Expert bot bonus: +35 (NOT +15 for intermediate because "Else")
  //   5-6 player court: +15
  //   Total = 288 XP -> Lv 1 (0) -> Lv 2 (100) -> Lv 3 (250) with 38/200 XP!
  const match1 = makeCompletedGameState({
    matchId: "m-001",
    playMode: "solo",
    turnNumber: 14,
    winnerId: "p1",
    players: [
      {
        id: "p1",
        name: "Strategist",
        kind: "human",
        accountId,
        liveCards: 2,
        stats: {
          turnsTaken: 7,
          roleClaimsMade: 10,
          bluffsAttempted: 8,
          bluffsSucceeded: 6,
          bluffsCaught: 2,
          challengesMade: 6,
          challengesWon: 5,
          blocksMade: 3,
          blocksSucceeded: 2,
          coupsLaunched: 1,
          assassinationsLanded: 1,
          stealsSucceeded: 2,
          eliminationsScored: 2,
          coinsEarned: 24,
          rolesClaimed: {
            Tahsildar: 4,
            Mantri: 3,
            Senapati: 2,
            Jasoos: 1,
            Yuvaraj: 0,
            Vetal: 0,
          },
        },
      },
      { id: "b1", name: "Expert 1", kind: "bot", botDifficulty: "expert" },
      { id: "b2", name: "Expert 2", kind: "bot", botDifficulty: "expert" },
      { id: "b3", name: "Mid 1", kind: "bot", botDifficulty: "intermediate" },
      { id: "b4", name: "Easy 1", kind: "bot", botDifficulty: "easy" },
      { id: "b5", name: "Easy 2", kind: "bot", botDifficulty: "easy" },
    ],
  });

  const deltas1 = store.recordCompletedMatch(match1);
  assertEquals(deltas1.length, 1);
  const d1 = deltas1[0];

  assertEquals(d1.won, true);
  assertEquals(d1.xpEarned, 288);
  assertEquals(
    d1.xpBreakdown.reduce((s, item) => s + item.amount, 0),
    288,
  );
  assertEquals(d1.previousLevel, 1);
  assertEquals(d1.newLevel, 3);
  assertEquals(d1.leveledUp, true);
  assertEquals(d1.rankTitle, "Guild Factor");
  assertEquals(d1.profile.currentLevelXp, 38);
  assertEquals(d1.profile.nextLevelXp, 200);
  assertEquals(d1.profile.levelProgressPct, 19);

  // Verify exact stats after Match 1
  const s1 = d1.profile.stats;
  assertEquals(s1.gamesPlayed, 1);
  assertEquals(s1.gamesWon, 1);
  assertEquals(s1.gamesLost, 0);
  assertEquals(s1.winRatePct, 100);
  assertEquals(s1.currentWinStreak, 1);
  assertEquals(s1.bestWinStreak, 1);
  assertEquals(s1.perfectWins, 1);
  assertEquals(s1.totalTurnsPlayed, 7);
  assertEquals(s1.roleClaimsMade, 10);
  assertEquals(s1.bluffsAttempted, 8);
  assertEquals(s1.bluffsSucceeded, 6);
  assertEquals(s1.bluffsCaught, 2);
  assertEquals(s1.bluffRatePct, 80); // 8 / 10
  assertEquals(s1.bluffSuccessRatePct, 75); // 6 / 8
  assertEquals(s1.challengesMade, 6);
  assertEquals(s1.challengesWon, 5);
  assertEquals(s1.challengesLost, 1);
  assertEquals(s1.challengeAccuracyPct, 83.3); // 5 / 6 = 83.333 -> 83.3
  assertEquals(s1.avgCoinsPerGame, 24);
  assertEquals(s1.favoriteRole, "Tahsildar");
  assertEquals(s1.byMode.solo, { played: 1, won: 1 });
  // Each difficulty tier counted ONCE per match despite 2 expert + 2 easy bots!
  assertEquals(s1.vsDifficulty.expert, { played: 1, won: 1 });
  assertEquals(s1.vsDifficulty.intermediate, { played: 1, won: 1 });
  assertEquals(s1.vsDifficulty.easy, { played: 1, won: 1 });

  // Verify achievements unlocked in Match 1:
  // first_blood, silver_tongue (6>=5), master_deceiver (6/8 = 75%),
  // lie_detector (5>=5), regicide, full_court_victor (6p), untouchable (2 live cards)
  const unlockedIds1 = new Set(d1.newlyUnlockedAchievements.map((a) => a.id));
  for (
    const expectedId of [
      "first_blood",
      "silver_tongue",
      "master_deceiver",
      "lie_detector",
      "regicide",
      "full_court_victor",
      "untouchable",
    ]
  ) {
    assert(
      unlockedIds1.has(expectedId),
      `Expected ${expectedId} to unlock in Match 1`,
    );
  }
  assertEquals(unlockedIds1.has("clean_hands"), false);
  assertEquals(unlockedIds1.has("iron_treasury"), false);
  assertEquals(unlockedIds1.has("court_veteran"), false);

  // Idempotency check: second call with identical matchId does nothing
  const dupCall = store.recordCompletedMatch(match1);
  assertEquals(dupCall.length, 0);
  assertEquals(store.getAccountById(accountId)?.xp, 288);
  assertEquals(store.getAccountById(accountId)?.stats.gamesPlayed, 1);

  // Match 2: Loss in online mode vs intermediate bot -> breaks win streak,
  // updates blended percentages accurately, only awards Participation + Bluffs + Challenges + Elims
  const match2 = makeCompletedGameState({
    matchId: "m-002",
    playMode: "online",
    turnNumber: 9,
    winnerId: "b1",
    players: [
      {
        id: "p1",
        name: "Strategist",
        kind: "human",
        accountId,
        liveCards: 0,
        stats: {
          turnsTaken: 4,
          roleClaimsMade: 5,
          bluffsAttempted: 1,
          bluffsSucceeded: 0,
          bluffsCaught: 1,
          challengesMade: 2,
          challengesWon: 0,
          eliminationsScored: 1,
          coinsEarned: 11,
          rolesClaimed: { Mantri: 4, Tahsildar: 1 },
        },
      },
      { id: "b1", name: "Mid Bot", kind: "bot", botDifficulty: "intermediate", liveCards: 1 },
    ],
  });

  const deltas2 = store.recordCompletedMatch(match2);
  assertEquals(deltas2.length, 1);
  const d2 = deltas2[0];
  // Loss XP = 25 (participation) + 15 (1 elimination) = 40
  assertEquals(d2.xpEarned, 40);
  assertEquals(d2.won, false);
  assertEquals(d2.newlyUnlockedAchievements.length, 0);

  const s2 = d2.profile.stats;
  assertEquals(s2.gamesPlayed, 2);
  assertEquals(s2.gamesWon, 1);
  assertEquals(s2.gamesLost, 1);
  assertEquals(s2.winRatePct, 50);
  assertEquals(s2.currentWinStreak, 0);
  assertEquals(s2.bestWinStreak, 1);
  // Blended bluff rate: (8 + 1) / (10 + 5) = 9 / 15 = 60%
  assertEquals(s2.bluffRatePct, 60);
  // Blended bluff success rate: (6 + 0) / (8 + 1) = 6 / 9 = 66.7%
  assertEquals(s2.bluffSuccessRatePct, 66.7);
  // Blended challenge accuracy: (5 + 0) / (6 + 2) = 5 / 8 = 62.5%
  assertEquals(s2.challengeAccuracyPct, 62.5);
  assertEquals(s2.challengesLost, 3);
  // Average coins: (24 + 11) / 2 = 17.5
  assertEquals(s2.avgCoinsPerGame, 17.5);
  // Favorite role shifts to Mantri (3+4=7 > Tahsildar 4+1=5)
  assertEquals(s2.favoriteRole, "Mantri");
  assertEquals(s2.byMode.online, { played: 1, won: 0 });
  assertEquals(s2.vsDifficulty.intermediate, { played: 2, won: 1 });
  // Recent matches prepended (latest first)
  assertEquals(d2.profile.recentMatches.length, 2);
  assertEquals(d2.profile.recentMatches[0].matchId, "m-002");
  assertEquals(d2.profile.recentMatches[1].matchId, "m-001");
});

// ---------------------------------------------------------------------------
// 5. All 10 Achievements (Edge Cases + Progress Tracking + History Cap)
// ---------------------------------------------------------------------------

Deno.test("AccountStore: all 10 achievements edge cases, progress tracking & 20-match history cap", async () => {
  const store = new AccountStore({ filePath: null });
  const reg = await store.register({
    username: "Completionist",
    password: "password123",
  });
  assert(reg.ok && reg.profile);
  const accountId = reg.profile.id;

  // Match 1: Win with 1/1 bluff -> NOT master_deceiver (< 2 bluffs attempted),
  // NOT clean_hands (1 bluff), NOT untouchable (1 live card), NOT regicide (intermediate bot)
  const m1 = makeCompletedGameState({
    matchId: "ach-1",
    winnerId: "p1",
    players: [
      {
        id: "p1",
        name: "Completionist",
        kind: "human",
        accountId,
        liveCards: 1,
        stats: {
          roleClaimsMade: 2,
          bluffsAttempted: 1,
          bluffsSucceeded: 1,
          challengesMade: 2,
          challengesWon: 2,
          coinsEarned: 15,
        },
      },
      { id: "b1", name: "Bot", kind: "bot", botDifficulty: "intermediate" },
    ],
  });
  const d1 = store.recordCompletedMatch(m1)[0];
  // Intermediate win XP = 25 + 65 + 10 (bluff) + 24 (2 challenges) + 15 (intermediate) = 139
  assertEquals(d1.xpEarned, 139);
  assertEquals(d1.newlyUnlockedAchievements.map((a) => a.id), ["first_blood"]);

  const silverTongue1 = d1.profile.achievements.find(
    (a) => a.id === "silver_tongue",
  );
  assertEquals(silverTongue1?.progressCurrent, 1);
  assertEquals(silverTongue1?.progressTarget, 5);
  assertEquals(silverTongue1?.unlocked, false);

  // Match 2: Win with 2/3 bluffs (66.7%) -> still NOT master_deceiver (< 75%)
  const m2 = makeCompletedGameState({
    matchId: "ach-2",
    winnerId: "p1",
    players: [
      {
        id: "p1",
        name: "Completionist",
        kind: "human",
        accountId,
        liveCards: 1,
        stats: {
          roleClaimsMade: 3,
          bluffsAttempted: 3,
          bluffsSucceeded: 2,
          bluffsCaught: 1,
          coinsEarned: 15,
        },
      },
      { id: "b1", name: "Bot", kind: "bot", botDifficulty: "easy" },
    ],
  });
  const d2 = store.recordCompletedMatch(m2)[0];
  assertEquals(d2.newlyUnlockedAchievements.length, 0);

  // Match 3: Win with 0 bluffs (Clean Hands) & 2 live cards (Untouchable) in 5-player game
  // (5-player game should NOT unlock full_court_victor, which requires 6 players)
  const m3 = makeCompletedGameState({
    matchId: "ach-3",
    winnerId: "p1",
    players: [
      {
        id: "p1",
        name: "Completionist",
        kind: "human",
        accountId,
        liveCards: 2,
        stats: { bluffsAttempted: 0, coinsEarned: 20 },
      },
      { id: "b1", name: "B1", kind: "bot", botDifficulty: "easy" },
      { id: "b2", name: "B2", kind: "bot", botDifficulty: "easy" },
      { id: "b3", name: "B3", kind: "bot", botDifficulty: "easy" },
      { id: "b4", name: "B4", kind: "bot", botDifficulty: "easy" },
    ],
  });
  const d3 = store.recordCompletedMatch(m3)[0];
  // XP: 25 + 65 + 20 (perfect) + 15 (5-6p court) = 125
  assertEquals(d3.xpEarned, 125);
  assertEquals(
    d3.newlyUnlockedAchievements.map((a) => a.id).sort(),
    ["clean_hands", "untouchable"],
  );

  // Match 4: Win 6-player match vs Expert bot with 3/4 bluffs (75%) + 3 challenges won + 50 coins
  // Unlocks: silver_tongue (1+2+3=6>=5), master_deceiver (3/4=75%), lie_detector (2+3=5>=5),
  //          regicide, full_court_victor, iron_treasury (15+15+20+50=100)
  const m4 = makeCompletedGameState({
    matchId: "ach-4",
    winnerId: "p1",
    players: [
      {
        id: "p1",
        name: "Completionist",
        kind: "human",
        accountId,
        liveCards: 1,
        stats: {
          roleClaimsMade: 4,
          bluffsAttempted: 4,
          bluffsSucceeded: 3,
          bluffsCaught: 1,
          challengesMade: 3,
          challengesWon: 3,
          coinsEarned: 50,
        },
      },
      { id: "b1", name: "E1", kind: "bot", botDifficulty: "expert" },
      { id: "b2", name: "E2", kind: "bot", botDifficulty: "easy" },
      { id: "b3", name: "E3", kind: "bot", botDifficulty: "easy" },
      { id: "b4", name: "E4", kind: "bot", botDifficulty: "easy" },
      { id: "b5", name: "E5", kind: "bot", botDifficulty: "easy" },
    ],
  });
  const d4 = store.recordCompletedMatch(m4)[0];
  assertEquals(
    d4.newlyUnlockedAchievements.map((a) => a.id).sort(),
    [
      "full_court_victor",
      "iron_treasury",
      "lie_detector",
      "master_deceiver",
      "regicide",
      "silver_tongue",
    ],
  );
  assertEquals(d4.profile.unlockedAchievementCount, 9);

  // Play 6 more matches to reach 10 total -> unlocks court_veteran
  for (let i = 5; i <= 10; i++) {
    const m = makeCompletedGameState({
      matchId: `ach-${i}`,
      winnerId: "b1",
      players: [
        { id: "p1", name: "Completionist", kind: "human", accountId, liveCards: 0 },
        { id: "b1", name: "Bot", kind: "bot", botDifficulty: "easy", liveCards: 1 },
      ],
    });
    const d = store.recordCompletedMatch(m)[0];
    if (i < 10) {
      assertEquals(d.newlyUnlockedAchievements.length, 0);
    } else {
      assertEquals(d.newlyUnlockedAchievements.map((a) => a.id), ["court_veteran"]);
    }
  }

  const completedProfile = store.getAccountById(accountId)!;
  assertEquals(completedProfile.unlockedAchievementCount, ACHIEVEMENT_DEFS.length);
  assertEquals(completedProfile.unlockedAchievementCount, 10);
  for (const ach of completedProfile.achievements) {
    assert(ach.unlocked, `${ach.id} should be unlocked`);
    assert(typeof ach.unlockedAt === "number", `${ach.id} unlockedAt set`);
    assertEquals(ach.progressCurrent, ach.progressTarget);
  }

  // Play 15 more matches (25 total) and verify recentMatches caps at 20 with newest first
  for (let i = 11; i <= 25; i++) {
    store.recordCompletedMatch(
      makeCompletedGameState({
        matchId: `ach-${i}`,
        winnerId: "p1",
        players: [
          { id: "p1", name: "Completionist", kind: "human", accountId, liveCards: 1 },
          { id: "b1", name: "Bot", kind: "bot", botDifficulty: "easy" },
        ],
      }),
    );
  }

  const finalProfile = store.getAccountById(accountId)!;
  assertEquals(finalProfile.stats.gamesPlayed, 25);
  assertEquals(finalProfile.recentMatches.length, MAX_RECENT_MATCHES);
  assertEquals(finalProfile.recentMatches[0].matchId, "ach-25");
  assertEquals(finalProfile.recentMatches[19].matchId, "ach-6");
});

// ---------------------------------------------------------------------------
// 6. Multi-Human Match Recording & Leaderboard Ordering / Tie-Breaking
// ---------------------------------------------------------------------------

Deno.test("AccountStore: multi-human match recording and leaderboard ordering with tie-breakers", async () => {
  const store = new AccountStore({ filePath: null });

  const alice = (await store.register({ username: "Alice", password: "pw12" })).profile!;
  const bob = (await store.register({ username: "Bob", password: "pw12" })).profile!;
  const charlie = (await store.register({ username: "Charlie", password: "pw12" })).profile!;
  const dave = (await store.register({ username: "Dave", password: "pw12" })).profile!;

  // Multi-human pass-and-play match: Alice beats Bob
  // Alice: 25 + 65 = 90 XP (1W/0L = 100%)
  // Bob: 25 XP (0W/1L = 0%)
  const deltas = store.recordCompletedMatch(
    makeCompletedGameState({
      matchId: "pnp-1",
      playMode: "pass_and_play",
      winnerId: "p-alice",
      players: [
        {
          id: "p-alice",
          name: "Alice",
          kind: "human",
          accountId: alice.id,
          liveCards: 1,
        },
        {
          id: "p-bob",
          name: "Bob",
          kind: "human",
          accountId: bob.id,
          liveCards: 0,
        },
      ],
    }),
  );
  assertEquals(deltas.length, 2);
  assertEquals(store.getAccountById(alice.id)!.stats.byMode.pass_and_play, {
    played: 1,
    won: 1,
  });
  assertEquals(store.getAccountById(bob.id)!.stats.byMode.pass_and_play, {
    played: 1,
    won: 0,
  });

  // Give Bob 2 losses + 1 win? Let's craft exact XP ties!
  // Alice currently has 90 XP, 100% win rate, 1 win.
  // Give Charlie 90 XP, 100% win rate, 1 win -> ties Alice on XP, winRate, gamesWon;
  //   username asc puts Alice before Charlie!
  store.recordCompletedMatch(
    makeCompletedGameState({
      matchId: "tie-charlie",
      playMode: "solo",
      winnerId: "p-c",
      players: [
        { id: "p-c", name: "Charlie", kind: "human", accountId: charlie.id, liveCards: 1 },
        { id: "b1", name: "Easy", kind: "bot", botDifficulty: "easy" },
      ],
    }),
  );

  // Give Bob 65 more XP via losses/eliminations so Bob ALSO has 90 XP (25 + 25 + 40 = 90)
  // Wait: Bob has 25 XP (0W/1L). Give him a loss with 1 elim (+40 -> 65) and another loss (+25 -> 90).
  // So Bob has 90 XP, 0% win rate -> ranks BELOW Alice & Charlie!
  store.recordCompletedMatch(
    makeCompletedGameState({
      matchId: "tie-bob-2",
      winnerId: "b1",
      players: [
        {
          id: "p-b",
          name: "Bob",
          kind: "human",
          accountId: bob.id,
          liveCards: 0,
          stats: { eliminationsScored: 1 },
        },
        { id: "b1", name: "Bot", kind: "bot", botDifficulty: "easy", liveCards: 1 },
      ],
    }),
  );
  store.recordCompletedMatch(
    makeCompletedGameState({
      matchId: "tie-bob-3",
      winnerId: "b1",
      players: [
        { id: "p-b", name: "Bob", kind: "human", accountId: bob.id, liveCards: 0 },
        { id: "b1", name: "Bot", kind: "bot", botDifficulty: "easy", liveCards: 1 },
      ],
    }),
  );

  // Give Dave highest XP (perfect win vs expert = 25+65+20+35 = 145 XP)
  store.recordCompletedMatch(
    makeCompletedGameState({
      matchId: "dave-1",
      winnerId: "p-d",
      players: [
        { id: "p-d", name: "Dave", kind: "human", accountId: dave.id, liveCards: 2 },
        { id: "b1", name: "Exp", kind: "bot", botDifficulty: "expert" },
      ],
    }),
  );

  // Add Zara (2 wins, 180 XP, 100% WR) and Aaron (1 win, 180 XP, 100% WR)
  // to verify gamesWon tie-breaker beats alphabetical username order!
  const zara = (await store.register({ username: "Zara", password: "pw12" })).profile!;
  const aaron = (await store.register({ username: "Aaron", password: "pw12" })).profile!;

  store.recordCompletedMatch(
    makeCompletedGameState({
      matchId: "zara-1",
      winnerId: "p-z",
      players: [
        { id: "p-z", name: "Zara", kind: "human", accountId: zara.id, liveCards: 1 },
        { id: "b1", name: "Easy", kind: "bot", botDifficulty: "easy" },
      ],
    }),
  );
  store.recordCompletedMatch(
    makeCompletedGameState({
      matchId: "zara-2",
      winnerId: "p-z",
      players: [
        { id: "p-z", name: "Zara", kind: "human", accountId: zara.id, liveCards: 1 },
        { id: "b1", name: "Easy", kind: "bot", botDifficulty: "easy" },
      ],
    }),
  );
  // Aaron: 1 win = 25 + 65 + 20 (perfect) + 40 (4 bluffs) + 30 (2 elims) = 180 XP
  store.recordCompletedMatch(
    makeCompletedGameState({
      matchId: "aaron-1",
      winnerId: "p-a",
      players: [
        {
          id: "p-a",
          name: "Aaron",
          kind: "human",
          accountId: aaron.id,
          liveCards: 2,
          stats: {
            roleClaimsMade: 4,
            bluffsAttempted: 4,
            bluffsSucceeded: 4,
            eliminationsScored: 2,
          },
        },
        { id: "b1", name: "Easy", kind: "bot", botDifficulty: "easy" },
      ],
    }),
  );

  const board = store.getLeaderboard();
  assertEquals(board.length, 6);
  assertEquals(
    board.map((e) => [e.rank, e.username, e.xp, e.winRatePct, e.gamesWon]),
    [
      [1, "Zara", 180, 100, 2],
      [2, "Aaron", 180, 100, 1],
      [3, "Dave", 145, 100, 1],
      [4, "Alice", 90, 100, 1],
      [5, "Charlie", 90, 100, 1],
      [6, "Bob", 90, 0, 0],
    ],
  );
  for (const entry of board) {
    assertEquals(entry.totalAchievements, 10);
  }
});
