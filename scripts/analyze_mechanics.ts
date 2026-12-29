import { BotBrainManager } from "../server/ai/botEngine.ts";
import { ALL_ROLES, buildDefaultSeats, getActiveRoles } from "../server/constants.ts";
import {
  applyCommand,
  createGame,
  getPendingResponderIds,
  sanitizeGameState,
  type RngFn,
} from "../server/engine/gameEngine.ts";
import type { ActionType, BotDifficulty, MatchConfig, Role } from "../server/types.ts";

function makeRng(seed: number): RngFn {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function median(arr: number[]): number {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function p90(arr: number[]): number {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))];
}

function pct(num: number, den: number): string {
  if (den <= 0) return "0.0%";
  return `${((num / den) * 100).toFixed(1)}%`;
}

function simulateBatch(
  playerCount: number,
  games: number,
  difficulties: BotDifficulty[],
  seedOffset: number,
) {
  const turns: number[] = [];
  const commands: number[] = [];
  const firstElimTurns: number[] = [];
  const seatWins = new Array<number>(playerCount).fill(0);
  const actionCounts: Partial<Record<ActionType, number>> = {};
  const roleStartGames: Record<Role, number> = {
    Yuvaraj: 0, Senapati: 0, Jasoos: 0, Mantri: 0, Tahsildar: 0, Vetal: 0,
  };
  const roleStartWins: Record<Role, number> = {
    Yuvaraj: 0, Senapati: 0, Jasoos: 0, Mantri: 0, Tahsildar: 0, Vetal: 0,
  };
  let totalClaims = 0;
  let totalBluffs = 0;
  let totalBluffsSucceeded = 0;
  let totalBluffsCaught = 0;
  let totalChallenges = 0;
  let totalChallengesWon = 0;
  let totalAntiDrawWins = 0;
  let totalLeaderAtMidWins = 0;
  let leaderSampled = 0;
  let minTreasury = Infinity;
  let vetalDealtGames = 0;
  let vetalHolderWins = 0;
  let stalls = 0;
  let elimByReason: Record<string, number> = {};

  for (let g = 0; g < games; g++) {
    const rng = makeRng(seedOffset + g * 31 + playerCount * 997);
    const seats = buildDefaultSeats(0, playerCount, "expert");
    for (let i = 0; i < playerCount; i++) {
      seats[i].botDifficulty = difficulties[i % difficulties.length];
    }
    const config: MatchConfig = {
      playMode: "spectator",
      seats,
      twoPlayerVariant: "standard",
      responseTimerSec: 0,
      showCardTracker: true,
      botSpeedMs: 1,
    };
    const state = createGame(config, rng);
    const brain = new BotBrainManager(state.matchId);

    const startingRolesByPlayer = new Map<string, Set<Role>>();
    let vetalOwnerId: string | null = null;
    for (const p of state.players) {
      const roles = new Set(p.cards.map((c) => c.role));
      startingRolesByPlayer.set(p.id, roles);
      for (const r of roles) roleStartGames[r] += 1;
      if (roles.has("Vetal")) vetalOwnerId = p.id;
    }
    if (vetalOwnerId) vetalDealtGames += 1;

    let cmdCount = 0;
    let firstElimTurn: number | null = null;
    let midLeaderId: string | null = null;
    const midTurnTarget = playerCount * 2;

    while (state.phase !== "GAME_OVER" && cmdCount < 800) {
      const pending = getPendingResponderIds(state);
      if (pending.length === 0) break;
      const botId = pending[0];
      const player = state.players.find((p) => p.id === botId)!;
      const pub = sanitizeGameState(state, botId, false);
      const dec = brain.decide(pub, botId, player.botDifficulty ?? "expert", rng);
      if (!dec) break;
      const res = applyCommand(state, dec.command, rng);
      cmdCount += 1;
      if (state.treasury < minTreasury) minTreasury = state.treasury;

      if (res.ok && res.newEvents.length > 0) {
        brain.observeEvents(sanitizeGameState(state, null, false), res.newEvents);
        for (const ev of res.newEvents) {
          if (ev.type === "action_declared" && ev.action) {
            actionCounts[ev.action] = (actionCounts[ev.action] ?? 0) + 1;
          }
          if (ev.type === "influence_lost") {
            const m = ev.message.match(/\(([^)]+)\)\./);
            const reason = m ? m[1] : "unknown";
            elimByReason[reason] = (elimByReason[reason] ?? 0) + 1;
          }
          if (ev.type === "player_eliminated" && firstElimTurn === null) {
            firstElimTurn = state.turnNumber;
          }
        }
      }

      if (midLeaderId === null && state.turnNumber >= midTurnTarget) {
        const alive = state.players.filter((p) => !p.eliminated);
        if (alive.length > 1) {
          const sorted = [...alive].sort((a, b) => {
            const scoreA = a.cards.filter((c) => !c.revealed).length * 10 + a.coins;
            const scoreB = b.cards.filter((c) => !c.revealed).length * 10 + b.coins;
            return scoreB - scoreA;
          });
          midLeaderId = sorted[0].id;
        }
      }
    }

    if (state.phase !== "GAME_OVER") {
      stalls += 1;
      continue;
    }

    turns.push(state.turnNumber);
    commands.push(cmdCount);
    if (firstElimTurn !== null) firstElimTurns.push(firstElimTurn);
    if (state.winReason === "balidhaan_anti_draw") totalAntiDrawWins += 1;

    const winIdx = state.players.findIndex((p) => p.id === state.winnerId);
    if (winIdx >= 0) {
      seatWins[winIdx] += 1;
      const wRoles = startingRolesByPlayer.get(state.winnerId!)!;
      for (const r of wRoles) roleStartWins[r] += 1;
      if (vetalOwnerId && state.winnerId === vetalOwnerId) vetalHolderWins += 1;
      if (midLeaderId !== null) {
        leaderSampled += 1;
        if (midLeaderId === state.winnerId) totalLeaderAtMidWins += 1;
      }
    }

    for (const p of state.players) {
      totalClaims += p.stats.roleClaimsMade;
      totalBluffs += p.stats.bluffsAttempted;
      totalBluffsSucceeded += p.stats.bluffsSucceeded;
      totalBluffsCaught += p.stats.bluffsCaught;
      totalChallenges += p.stats.challengesMade;
      totalChallengesWon += p.stats.challengesWon;
    }
  }

  const finished = turns.length;
  const avgTurns = turns.reduce((a, b) => a + b, 0) / finished;
  const avgCmds = commands.reduce((a, b) => a + b, 0) / finished;
  const avgFirstElim = firstElimTurns.length
    ? firstElimTurns.reduce((a, b) => a + b, 0) / firstElimTurns.length
    : 0;
  const totalActions = Object.values(actionCounts).reduce((a, b) => a + (b ?? 0), 0);
  const expectedSeatWin = 1 / playerCount;
  const chiSq = seatWins.reduce((sum, w) => {
    const exp = finished * expectedSeatWin;
    return sum + ((w - exp) ** 2) / exp;
  }, 0);

  return {
    playerCount,
    finished,
    stalls,
    avgTurns: Number(avgTurns.toFixed(2)),
    medTurns: median(turns),
    p90Turns: p90(turns),
    avgRounds: Number((avgTurns / playerCount).toFixed(2)),
    avgCmds: Number(avgCmds.toFixed(1)),
    avgFirstElimTurn: Number(avgFirstElim.toFixed(2)),
    downtimePct: Number((((avgTurns - avgFirstElim) / avgTurns) * 100).toFixed(1)),
    seatWinPcts: seatWins.map((w) => Number(((w / finished) * 100).toFixed(1))),
    seatChiSq: Number(chiSq.toFixed(2)),
    bluffRatePct: Number(((totalBluffs / Math.max(1, totalClaims)) * 100).toFixed(1)),
    bluffSuccessPct: Number(((totalBluffsSucceeded / Math.max(1, totalBluffs)) * 100).toFixed(1)),
    bluffCaughtPct: Number(((totalBluffsCaught / Math.max(1, totalBluffs)) * 100).toFixed(1)),
    challengeAccPct: Number(((totalChallengesWon / Math.max(1, totalChallenges)) * 100).toFixed(1)),
    challengesPerGame: Number((totalChallenges / finished).toFixed(2)),
    antiDrawWinPct: Number(((totalAntiDrawWins / finished) * 100).toFixed(2)),
    snowballMidLeadWinPct: Number(((totalLeaderAtMidWins / Math.max(1, leaderSampled)) * 100).toFixed(1)),
    minTreasury,
    vetalDealtPct: Number(((vetalDealtGames / finished) * 100).toFixed(1)),
    vetalOwnerWinPct: vetalDealtGames > 0 ? Number(((vetalHolderWins / vetalDealtGames) * 100).toFixed(1)) : 0,
    actionShares: Object.fromEntries(
      Object.entries(actionCounts)
        .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
        .map(([k, v]) => [k, `${(((v ?? 0) / totalActions) * 100).toFixed(1)}%`]),
    ),
    roleStartWinRates: Object.fromEntries(
      getActiveRoles(playerCount).map((r) => [
        r,
        roleStartGames[r] > 0
          ? `${((roleStartWins[r] / roleStartGames[r]) * 100).toFixed(1)}%`
          : "n/a",
      ]),
    ),
    elimByReason,
  };
}

function runSkillCheck(playerCount: number, games: number, difficulties: BotDifficulty[], seedOffset: number) {
  const winsByDiff: Record<string, { games: number; wins: number }> = {};
  for (let g = 0; g < games; g++) {
    const rng = makeRng(seedOffset + g * 53);
    // Rotate seat order each game to eliminate seat bias!
    const rotated = difficulties.map((_, i) => difficulties[(i + g) % difficulties.length]);
    const seats = buildDefaultSeats(0, playerCount, "expert");
    for (let i = 0; i < playerCount; i++) seats[i].botDifficulty = rotated[i];
    const state = createGame(
      {
        playMode: "spectator",
        seats,
        twoPlayerVariant: "standard",
        responseTimerSec: 0,
        showCardTracker: true,
        botSpeedMs: 1,
      },
      rng,
    );
    const brain = new BotBrainManager(state.matchId);
    let cmds = 0;
    while (state.phase !== "GAME_OVER" && cmds < 800) {
      const pending = getPendingResponderIds(state);
      if (pending.length === 0) break;
      const botId = pending[0];
      const p = state.players.find((x) => x.id === botId)!;
      const dec = brain.decide(sanitizeGameState(state, botId, false), botId, p.botDifficulty!, rng);
      if (!dec) break;
      const res = applyCommand(state, dec.command, rng);
      cmds += 1;
      if (res.ok && res.newEvents.length > 0) {
        brain.observeEvents(sanitizeGameState(state, null, false), res.newEvents);
      }
    }
    for (const p of state.players) {
      const d = p.botDifficulty!;
      winsByDiff[d] = winsByDiff[d] ?? { games: 0, wins: 0 };
      winsByDiff[d].games += 1;
      if (state.winnerId === p.id) winsByDiff[d].wins += 1;
    }
  }
  return Object.fromEntries(
    Object.entries(winsByDiff).map(([d, v]) => [d, pct(v.wins, v.games)]),
  );
}

console.log("=== DARBAR GAME MECHANICS ANALYSIS (Expert vs Expert, 300 games/count) ===");
for (const n of [2, 3, 4, 5, 6]) {
  const res = simulateBatch(n, 300, Array(n).fill("expert"), n * 10000);
  console.log(`\n--- ${n} Players (${res.finished} finished, ${res.stalls} stalled) ---`);
  console.log(JSON.stringify(res, null, 2));
}

console.log("\n=== SKILL GRADIENT (seat-rotated) ===");
console.log("1v1 Expert vs Easy (300g):", runSkillCheck(2, 300, ["expert", "easy"], 500001));
console.log("1v1 Expert vs Intermediate (300g):", runSkillCheck(2, 300, ["expert", "intermediate"], 600001));
console.log("4P [1 Exp, 1 Int, 2 Easy] (300g):", runSkillCheck(4, 300, ["expert", "intermediate", "easy", "easy"], 700001));

console.log("\n=== EXACT COMBINATORIAL PROBABILITIES ===");
const c = (n: number, k: number) => {
  if (k > n || k < 0) return 0;
  let num = 1, den = 1;
  for (let i = 0; i < k; i++) { num *= (n - i); den *= (i + 1); }
  return num / den;
};
for (const [label, deck] of [["2-3P (20 cards)", 20], ["4-6P (21 cards)", 21]] as const) {
  const pMantriPair = c(4, 2) / c(deck, 2);
  const pAnyPair = (5 * c(4, 2)) / c(deck, 2);
  console.log(`${label}: P(2 Mantris start) = ${(pMantriPair * 100).toFixed(2)}%, P(any block pair start) = ${(pAnyPair * 100).toFixed(2)}%`);
}
for (const n of [4, 5, 6]) {
  console.log(`${n}P: P(Vetal dealt at start) = ${((2 * n / 21) * 100).toFixed(1)}%, P(actor has Vetal | you don't) = ${((2 / 19) * 100).toFixed(1)}%`);
}
console.log("All roles:", ALL_ROLES.join(", "));
