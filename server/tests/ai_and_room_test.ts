import { BotBrainManager } from "../ai/botEngine.ts";
import { buildDefaultSeats } from "../constants.ts";
import {
  applyCommand,
  createGame,
  getPendingResponderIds,
  sanitizeGameState,
  type RngFn,
} from "../engine/gameEngine.ts";
import type { BotDifficulty, MatchConfig } from "../types.ts";

function assert(condition: unknown, message = "Assertion failed"): asserts condition {
  if (!condition) throw new Error(message);
}

function makeSeededRng(seed: number): RngFn {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function runHeadlessGame(
  playerCount: number,
  difficulties: BotDifficulty[],
  seed: number,
): { winnerId: string | null; turns: number; commands: number; illegal: number; winReason: string | null } {
  const rng = makeSeededRng(seed);
  const seats = buildDefaultSeats(0, playerCount, "intermediate");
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
  let commands = 0;
  let illegal = 0;

  while (state.phase !== "GAME_OVER" && commands < 600) {
    const pending = getPendingResponderIds(state);
    if (pending.length === 0) {
      throw new Error(`Deadlock in phase ${state.phase} (turn ${state.turnNumber})`);
    }
    const botId = pending[0];
    const player = state.players.find((p) => p.id === botId)!;
    const pub = sanitizeGameState(state, botId, false);
    const decision = brain.decide(pub, botId, player.botDifficulty ?? "intermediate", rng);
    if (!decision) throw new Error(`Bot ${botId} returned null in phase ${state.phase}`);
    const res = applyCommand(state, decision.command, rng);
    commands += 1;
    if (!res.ok) {
      illegal += 1;
      throw new Error(`Illegal bot command ${JSON.stringify(decision.command)}: ${res.error}`);
    }
    if (res.newEvents.length > 0) {
      brain.observeEvents(sanitizeGameState(state, null, false), res.newEvents);
    }
  }

  return {
    winnerId: state.winnerId,
    turns: state.turnNumber,
    commands,
    illegal,
    winReason: state.winReason,
  };
}

Deno.test("AI Stress Suite: 100 full Darbar games across 2P-6P (0 illegal commands, 0 deadlocks)", () => {
  let maxCmds = 0;
  for (const n of [2, 3, 4, 5, 6]) {
    for (let i = 0; i < 20; i++) {
      const result = runHeadlessGame(n, ["expert", "intermediate", "easy", "expert", "intermediate", "easy"], n * 1000 + i);
      assert(result.winnerId !== null, `Game ${n}P #${i} did not finish`);
      assert(result.illegal === 0, "Illegal command detected");
      if (result.commands > maxCmds) maxCmds = result.commands;
    }
  }
  console.log(`\n[Darbar Stress] Passed 100/100 full games (max commands: ${maxCmds}).`);
});
