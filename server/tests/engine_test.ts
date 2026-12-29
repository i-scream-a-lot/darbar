import {
  DECK_SIZE_NO_VETAL,
  DECK_SIZE_WITH_VETAL,
  STARTING_TREASURY,
  buildDefaultSeats,
  getActiveRoles,
  getRoleDeckCounts,
} from "../constants.ts";
import {
  applyCommand,
  createGame,
  getLegalMoves,
  handlePhaseTimeout,
  sanitizeGameState,
  type RngFn,
} from "../engine/gameEngine.ts";
import type { GameState, InfluenceCard, MatchConfig, Role } from "../types.ts";

function assert(condition: unknown, message = "Assertion failed"): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEquals<T>(actual: T, expected: T, message?: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${message ? `${message}: ` : ""}Expected ${b}, got ${a}`);
}

function makeSeededRng(seed = 42): RngFn {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function makeConfig(playerCount: number): MatchConfig {
  return {
    playMode: "solo",
    seats: buildDefaultSeats(1, playerCount - 1, "intermediate", "Alice"),
    twoPlayerVariant: "standard",
    responseTimerSec: 0,
    showCardTracker: true,
    botSpeedMs: 500,
  };
}

function setCoins(state: GameState, amounts: number[]): void {
  let sum = 0;
  for (let i = 0; i < amounts.length; i++) {
    state.players[i].coins = amounts[i];
    sum += amounts[i];
  }
  state.treasury = STARTING_TREASURY - sum;
}

function setExactHands(state: GameState, hands: Role[][]): void {
  const counts = getRoleDeckCounts(state.players.length);
  const pool: InfluenceCard[] = [];
  let idx = 0;
  for (const role of getActiveRoles(state.players.length)) {
    for (let c = 0; c < counts[role]; c++) {
      pool.push({ id: `card-${idx++}`, role, revealed: false });
    }
  }
  const take = (role: Role): InfluenceCard => {
    const pos = pool.findIndex((c) => c.role === role);
    if (pos === -1) throw new Error(`No remaining copy of ${role}`);
    return pool.splice(pos, 1)[0];
  };
  for (let i = 0; i < hands.length; i++) {
    state.players[i].cards = hands[i].map((r) => take(r));
    state.players[i].eliminated = false;
  }
  state.courtDeck = pool;
}

function assertInvariants(state: GameState): void {
  const expectedCards = state.players.length >= 4
    ? DECK_SIZE_WITH_VETAL
    : DECK_SIZE_NO_VETAL;
  const allCards = [
    ...state.players.flatMap((p) => p.cards),
    ...state.courtDeck,
    ...(state.pendingExchange?.drawnCards ?? []),
  ];
  assertEquals(allCards.length, expectedCards, "Card conservation violated");
  assertEquals(new Set(allCards.map((c) => c.id)).size, expectedCards, "Duplicate card IDs");

  const escrowed = state.pendingAction?.coinsEscrowed ?? 0;
  const totalCoins = state.players.reduce((s, p) => s + p.coins, 0) + state.treasury;
  assertEquals(totalCoins, STARTING_TREASURY, `Coin conservation violated (escrowed=${escrowed})`);
}

Deno.test("Setup invariants: 20-card deck for 2-3P (no Vetal), 21-card deck for 4-6P (1x Vetal)", () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const g = createGame(makeConfig(n), makeSeededRng(n * 100));
    assertEquals(g.hasVetal, n >= 4);
    assertInvariants(g);
    const totalVetal = [...g.players.flatMap((p) => p.cards), ...g.courtDeck].filter(
      (c) => c.role === "Vetal",
    ).length;
    assertEquals(totalVetal, n >= 4 ? 1 : 0);
  }
});

Deno.test("Mandatory 10+ coins rule: Hathya only in 2-3P, Hathya or Balidhaan in 4+P", () => {
  const g3 = createGame(makeConfig(3), makeSeededRng(1));
  g3.players[0].coins = 10;
  const moves3 = getLegalMoves(g3, "p-0");
  assertEquals(moves3.mustHathyaOrBalidhaan, true);
  assertEquals(moves3.allowedActions, ["hathya"]);
  assert(!applyCommand(g3, { type: "declare_action", playerId: "p-0", action: "kamaai" }).ok);

  const g4 = createGame(makeConfig(4), makeSeededRng(2));
  g4.players[0].coins = 10;
  const moves4 = getLegalMoves(g4, "p-0");
  assertEquals(moves4.mustHathyaOrBalidhaan, true);
  assertEquals(moves4.allowedActions, ["hathya", "balidhaan"]);
});

Deno.test("Hathya costs 8 coins (not 7) and eliminates 1 Influence", () => {
  const g = createGame(makeConfig(3), makeSeededRng(3));
  setCoins(g, [7, 2, 2]);
  assert(!applyCommand(g, { type: "declare_action", playerId: "p-0", action: "hathya", targetId: "p-1" }).ok);
  setCoins(g, [8, 2, 2]);
  const res = applyCommand(g, { type: "declare_action", playerId: "p-0", action: "hathya", targetId: "p-1" });
  assert(res.ok);
  assertEquals(g.players[0].coins, 0);
  assertEquals(g.phase, "CHOOSING_INFLUENCE_LOSS");
  assertInvariants(g);
});

Deno.test("Vadh (Senapati) escrow refunded on caught bluff, kept when blocked by Yuvaraj", () => {
  const g1 = createGame(makeConfig(3), makeSeededRng(10));
  setExactHands(g1, [["Jasoos", "Tahsildar"], ["Yuvaraj", "Mantri"], ["Jasoos", "Tahsildar"]]);
  setCoins(g1, [4, 2, 2]);
  assert(applyCommand(g1, { type: "declare_action", playerId: "p-0", action: "vadh", targetId: "p-1" }).ok);
  assertEquals(g1.players[0].coins, 1);
  // Challenge Senapati bluff -> refunded!
  assert(applyCommand(g1, { type: "challenge", playerId: "p-1" }).ok);
  assertEquals(g1.players[0].coins, 4);

  const g2 = createGame(makeConfig(3), makeSeededRng(11));
  setExactHands(g2, [["Senapati", "Tahsildar"], ["Yuvaraj", "Mantri"], ["Jasoos", "Tahsildar"]]);
  setCoins(g2, [4, 2, 2]);
  assert(applyCommand(g2, { type: "declare_action", playerId: "p-0", action: "vadh", targetId: "p-1" }).ok);
  assert(applyCommand(g2, { type: "block", playerId: "p-1", role: "Yuvaraj" }).ok);
  assert(applyCommand(g2, { type: "pass", playerId: "p-0" }).ok);
  assert(applyCommand(g2, { type: "pass", playerId: "p-2" }).ok);
  assertEquals(g2.players[0].coins, 1); // Spent & NOT refunded when blocked
  assertInvariants(g2);
});

Deno.test("Loot Single-Target: requires 2+ Influence, proves 2 Mantris, and supports named-pair block", () => {
  const g = createGame(makeConfig(4), makeSeededRng(20));
  setExactHands(g, [
    ["Mantri", "Mantri"],
    ["Tahsildar", "Tahsildar"],
    ["Jasoos", "Yuvaraj"],
    ["Senapati", "Yuvaraj"],
  ]);
  setCoins(g, [2, 5, 2, 2]);

  // Initiator declares Single-Target Loot on p-1
  assert(applyCommand(g, { type: "declare_action", playerId: "p-0", action: "loot_single", targetId: "p-1" }).ok);
  // p-2 challenges 2 Mantris -> fails! p-2 loses 1 card, p-0 swaps 2 Mantris
  assert(applyCommand(g, { type: "challenge", playerId: "p-2" }).ok);
  assertEquals(g.phase, "CHOOSING_INFLUENCE_LOSS");
  assert(applyCommand(g, { type: "choose_influence_loss", playerId: "p-2", cardId: g.players[2].cards[0].id }).ok);
  assertEquals(g.phase, "AWAITING_BLOCK");

  // p-1 blocks with 2 Tahsildars
  assert(applyCommand(g, { type: "block", playerId: "p-1", role: "Tahsildar" }).ok);
  assertEquals(g.phase, "AWAITING_BLOCK_CHALLENGE");
  // p-0 challenges p-1's pair -> p-1 proves 2 Tahsildars!
  assert(applyCommand(g, { type: "challenge", playerId: "p-0" }).ok);
  assertEquals(g.phase, "CHOOSING_INFLUENCE_LOSS");
  assertEquals(g.pendingLoss?.playerId, "p-0");
  assertInvariants(g);
});

Deno.test("Loot Table: clockwise escape, 0-coin skip, 1-card auto-yield, bluff caught pays 1 coin", () => {
  const g = createGame(makeConfig(4), makeSeededRng(30));
  setExactHands(g, [
    ["Mantri", "Mantri"],
    ["Jasoos", "Tahsildar"], // p-1: 2 cards, 3 coins -> will bluff pair and get caught
    ["Yuvaraj", "Senapati"],  // p-2: 0 coins -> skipped
    ["Yuvaraj", "Senapati"],  // p-3: 1 live card -> auto-pays 1
  ]);
  setCoins(g, [2, 3, 0, 2]);
  g.players[3].cards[0].revealed = true;

  assert(applyCommand(g, { type: "declare_action", playerId: "p-0", action: "loot_table" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-1" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-2" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-3" }).ok);

  // Now p-1 is asked in LOOT_TABLE_RESPONSE
  assertEquals(g.phase, "LOOT_TABLE_RESPONSE");
  assertEquals(g.pendingAction?.queuePlayerIds[g.pendingAction.queueIndex], "p-1");
  // p-1 bluffs 2 Tahsildars
  assert(applyCommand(g, { type: "block", playerId: "p-1", role: "Tahsildar" }).ok);
  assert(applyCommand(g, { type: "challenge", playerId: "p-0" }).ok);
  // Caught bluff -> p-1 chooses 1 card to lose, then pays 1 coin; p-2 skipped (0c); p-3 auto-pays 1c
  assert(applyCommand(g, { type: "choose_influence_loss", playerId: "p-1", cardId: g.players[1].cards[0].id }).ok);

  assertEquals(g.players[1].coins, 2);
  assertEquals(g.players[2].coins, 0);
  assertEquals(g.players[3].coins, 1);
  assertEquals(g.players[0].coins, 4); // started 2 + 1 from p-1 + 1 from p-3
  assertEquals(g.phase, "AWAITING_ACTION");
  assertInvariants(g);
});

Deno.test("MaarKaat: 5c non-refundable, absence bluff double-loss, challenge ladder 2-miss elimination", () => {
  const g = createGame(makeConfig(4), makeSeededRng(40));
  setExactHands(g, [
    ["Vetal", "Tahsildar"],
    ["Yuvaraj", "Mantri"],    // holds Yuvaraj -> will bluff absent & lose BOTH cards!
    ["Senapati", "Jasoos"],   // truthfully has no Yuvaraj
    ["Senapati", "Jasoos"],   // truthfully has no Yuvaraj
  ]);
  setCoins(g, [5, 2, 2, 2]);

  assert(applyCommand(g, {
    type: "declare_action",
    playerId: "p-0",
    action: "maarkaat",
    purgedRole: "Yuvaraj",
  }).ok);
  assertEquals(g.players[0].coins, 0);
  assert(applyCommand(g, { type: "pass", playerId: "p-1" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-2" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-3" }).ok);

  // p-1 lies about holding Yuvaraj
  assertEquals(g.phase, "MAARKAAT_RESPONSE");
  assert(applyCommand(g, { type: "maarkaat_claim_absent", playerId: "p-1" }).ok);
  assertEquals(g.phase, "MAARKAAT_CHALLENGE_DECISION");
  assert(applyCommand(g, { type: "challenge", playerId: "p-0" }).ok);
  // Caught! Loses Yuvaraj AND Mantri -> eliminated!
  assertEquals(g.players[1].eliminated, true);

  // p-2 truthfully claims absent -> p-0 wrong challenge #1 -> loses 1 card
  assertEquals(g.phase, "MAARKAAT_RESPONSE");
  assert(applyCommand(g, { type: "maarkaat_claim_absent", playerId: "p-2" }).ok);
  assert(applyCommand(g, { type: "challenge", playerId: "p-0" }).ok);
  assertEquals(g.phase, "CHOOSING_INFLUENCE_LOSS");
  assertEquals(g.pendingLoss?.playerId, "p-0");
  assert(applyCommand(g, { type: "choose_influence_loss", playerId: "p-0", cardId: g.players[0].cards[1].id }).ok);

  // p-3 truthfully claims absent -> p-0 wrong challenge #2 -> loses remaining influence (eliminated!)
  assertEquals(g.phase, "MAARKAAT_RESPONSE");
  assert(applyCommand(g, { type: "maarkaat_claim_absent", playerId: "p-3" }).ok);
  assert(applyCommand(g, { type: "challenge", playerId: "p-0" }).ok);
  assertEquals(g.players[0].eliminated, true);
  assertInvariants(g);
});

Deno.test("Balidhaan: anti-draw victory when resolving losses would leave 0 alive players", () => {
  const g = createGame(makeConfig(4), makeSeededRng(50));
  setExactHands(g, [
    ["Vetal", "Tahsildar"],
    ["Yuvaraj", "Mantri"],
    ["Senapati", "Jasoos"],
    ["Senapati", "Jasoos"],
  ]);
  // Put all 4 players at 1 live card, with defenders too poor to escape (coins < 5)
  for (const p of g.players) {
    p.cards[1].revealed = true;
  }
  setCoins(g, [10, 2, 2, 2]);

  assert(applyCommand(g, { type: "declare_action", playerId: "p-0", action: "balidhaan" }).ok);
  assertEquals(g.players[0].coins, 0);
  assert(applyCommand(g, { type: "pass", playerId: "p-1" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-2" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-3" }).ok);

  assertEquals(g.phase, "GAME_OVER");
  assertEquals(g.winnerId, "p-0");
  assertEquals(g.winReason, "balidhaan_anti_draw");
  assertInvariants(g);
});

Deno.test("Balidhaan: escape window lets rich defender pay 5 coins to survive", () => {
  const g = createGame(makeConfig(4), makeSeededRng(60));
  setExactHands(g, [
    ["Vetal", "Tahsildar"],
    ["Yuvaraj", "Mantri"],
    ["Senapati", "Jasoos"],
    ["Senapati", "Jasoos"],
  ]);
  for (const p of g.players) p.cards[1].revealed = true;
  setCoins(g, [10, 5, 0, 0]);

  assert(applyCommand(g, { type: "declare_action", playerId: "p-0", action: "balidhaan" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-1" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-2" }).ok);
  assert(applyCommand(g, { type: "pass", playerId: "p-3" }).ok);

  // p-1 pays 5 to escape -> p-0, p-2, p-3 all lose last card -> p-1 wins!
  assertEquals(g.phase, "BALIDHAAN_ESCAPE");
  assert(applyCommand(g, { type: "balidhaan_escape", playerId: "p-1" }).ok);
  assertEquals(g.phase, "GAME_OVER");
  assertEquals(g.winnerId, "p-1");
  assertEquals(g.winReason, "last_standing");
  assertEquals(g.players[1].coins, 0);
  assertInvariants(g);
});

Deno.test("sanitizeGameState strictly hides face-down opponent cards and phase timeout advances", () => {
  const g = createGame(makeConfig(4), makeSeededRng(70));
  const s = sanitizeGameState(g, "p-0", false);
  for (const p of s.players) {
    if (p.id === "p-0") assert(p.cards.every((c) => c.role !== null));
    else assert(p.cards.every((c) => c.role === null));
  }
  assert(applyCommand(g, { type: "declare_action", playerId: "p-0", action: "tax" }).ok);
  const t = handlePhaseTimeout(g);
  assert(t.ok);
  assertEquals(g.players[0].coins, 5);
  assertEquals(g.turnNumber, 2);
});
