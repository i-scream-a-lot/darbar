import {
  ACTION_DEFS,
  BALIDHAAN_COST,
  BALIDHAAN_ESCAPE_COST,
  CHORI_AMOUNT,
  HATHYA_COST,
  KAMAAI_AMOUNT,
  LOOT_SINGLE_AMOUNT,
  LOOT_TABLE_AMOUNT,
  MAARKAAT_COST,
  MANDATORY_ACTION_COINS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  QARZ_AMOUNT,
  STARTING_CARDS,
  STARTING_COINS,
  STARTING_TREASURY,
  TAX_AMOUNT,
  VADH_COST,
  VETAL_MIN_PLAYERS,
  getActiveRoles,
  getRoleDeckCounts,
} from "../constants.ts";
import type {
  ActionType,
  CommandResult,
  GameCommand,
  GameEvent,
  GameEventType,
  GameState,
  InfluenceCard,
  InfluenceLossReason,
  LegalMoves,
  MatchConfig,
  PendingAction,
  PlayerMatchStats,
  PlayerState,
  PostLossContinuation,
  PublicGameState,
  PublicPlayerState,
  Role,
} from "../types.ts";

export type RngFn = () => number;

const ACTION_ORDER: readonly ActionType[] = [
  "kamaai",
  "qarz",
  "tax",
  "chori",
  "loot_single",
  "loot_table",
  "adal_badal",
  "vadh",
  "maarkaat",
  "hathya",
  "balidhaan",
] as const;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function createEmptyStats(): PlayerMatchStats {
  return {
    turnsTaken: 0,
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
    lootsLaunched: 0,
    maarkaatsLaunched: 0,
    balidhaansLaunched: 0,
    eliminationsScored: 0,
    coinsEarned: 0,
    rolesClaimed: {
      Yuvaraj: 0,
      Senapati: 0,
      Jasoos: 0,
      Mantri: 0,
      Tahsildar: 0,
      Vetal: 0,
    },
  };
}

function emptyRoleCounts(): Record<Role, number> {
  return {
    Yuvaraj: 0,
    Senapati: 0,
    Jasoos: 0,
    Mantri: 0,
    Tahsildar: 0,
    Vetal: 0,
  };
}

function cloneConfig(config: MatchConfig): MatchConfig {
  return {
    ...config,
    seats: config.seats.map((seat) => ({ ...seat })),
  };
}

function shuffleInPlace<T>(items: T[], rng: RngFn): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const raw = rng();
    const clamped = Number.isFinite(raw)
      ? Math.min(Math.max(raw, 0), 0.9999999999999999)
      : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

function buildFullDeck(playerCount: number): InfluenceCard[] {
  const counts = getRoleDeckCounts(playerCount);
  const cards: InfluenceCard[] = [];
  let idx = 0;
  for (const role of getActiveRoles(playerCount)) {
    for (let copy = 0; copy < counts[role]; copy++) {
      cards.push({
        id: `card-${idx++}`,
        role,
        revealed: false,
      });
    }
  }
  return cards;
}

function getPlayer(state: GameState, playerId: string): PlayerState | undefined {
  return state.players.find((p) => p.id === playerId);
}

function getLiveCards(player: PlayerState): InfluenceCard[] {
  return player.cards.filter((c) => !c.revealed);
}

function countLiveRole(player: PlayerState, role: Role): number {
  let count = 0;
  for (const c of player.cards) {
    if (!c.revealed && c.role === role) count += 1;
  }
  return count;
}

function hasLiveRoleCount(player: PlayerState, role: Role, needed: 1 | 2): boolean {
  return countLiveRole(player, role) >= needed;
}

function getClockwiseOtherAliveIds(state: GameState, actorId: string): string[] {
  const n = state.players.length;
  const startIdx = state.players.findIndex((p) => p.id === actorId);
  if (startIdx === -1) return [];
  const ids: string[] = [];
  for (let step = 1; step < n; step++) {
    const p = state.players[(startIdx + step) % n];
    if (!p.eliminated) ids.push(p.id);
  }
  return ids;
}

function setResponseDeadline(state: GameState): void {
  if (state.config.responseTimerSec > 0) {
    state.phaseDeadlineMs = Date.now() + state.config.responseTimerSec * 1000;
  } else {
    state.phaseDeadlineMs = null;
  }
}

function emitEvent(
  state: GameState,
  collector: GameEvent[],
  type: GameEventType,
  message: string,
  extra: Partial<Omit<GameEvent, "seq" | "timestamp" | "type" | "message">> = {},
): GameEvent {
  const event: GameEvent = {
    seq: state.nextEventSeq++,
    timestamp: Date.now(),
    type,
    message,
    ...extra,
  };
  state.events.push(event);
  collector.push(event);
  return event;
}

function fail(error: string): CommandResult {
  return { ok: false, error, newEvents: [] };
}

function formatLossReason(reason: InfluenceLossReason): string {
  switch (reason) {
    case "hathya":
      return "Hathya (Coup)";
    case "vadh":
      return "Vadh (Assassination)";
    case "maarkaat_purge":
      return "MaarKaat purge";
    case "maarkaat_bluff_caught":
      return "caught bluffing absence in MaarKaat";
    case "maarkaat_wrong_challenge":
      return "wrong MaarKaat challenge";
    case "balidhaan":
      return "Balidhaan sacrifice";
    case "failed_action_bluff":
      return "caught bluffing action";
    case "failed_action_challenge":
      return "failed action challenge";
    case "failed_block_bluff":
      return "caught bluffing block";
    case "failed_block_challenge":
      return "failed block challenge";
  }
}

function createBasePendingAction(
  type: ActionType,
  actorId: string,
  targetId: string | null,
  claimedRole: Role | null,
  claimedRoleCount: 1 | 2 = 1,
  purgedRole: Role | null = null,
  coinsEscrowed = 0,
): PendingAction {
  return {
    type,
    actorId,
    targetId,
    claimedRole,
    claimedRoleCount,
    purgedRole,
    coinsEscrowed,
    passedPlayerIds: [],
    blockerId: null,
    blockRole: null,
    blockRoleCount: 1,
    blockPassedPlayerIds: [],
    challengerId: null,
    actionChallengeResolved: false,
    queuePlayerIds: [],
    queueIndex: 0,
    escapedPlayerIds: [],
    maarkaatMisses: 0,
    maarkaatDefenderId: null,
    lootCollected: 0,
  };
}

function getEligibleBlockerIds(state: GameState): string[] {
  const pa = state.pendingAction;
  if (!pa) return [];
  if (state.phase === "LOOT_TABLE_RESPONSE") {
    const id = pa.queuePlayerIds[pa.queueIndex];
    if (!id) return [];
    const p = getPlayer(state, id);
    return p && !p.eliminated ? [p.id] : [];
  }
  if (state.phase !== "AWAITING_BLOCK") {
    return [];
  }
  if (pa.type === "qarz") {
    return state.players
      .filter((p) => !p.eliminated && p.id !== pa.actorId)
      .map((p) => p.id);
  }
  if (pa.type === "chori" || pa.type === "vadh") {
    if (!pa.targetId) return [];
    const target = getPlayer(state, pa.targetId);
    return target && !target.eliminated ? [target.id] : [];
  }
  if (pa.type === "loot_single") {
    if (!pa.targetId) return [];
    const target = getPlayer(state, pa.targetId);
    return target && !target.eliminated && getLiveCards(target).length >= 2
      ? [target.id]
      : [];
  }
  return [];
}

function swapProvenCards(
  state: GameState,
  player: PlayerState,
  role: Role,
  count: 1 | 2,
  rng: RngFn,
  events: GameEvent[],
): void {
  const matchingIndices: number[] = [];
  for (let i = 0; i < player.cards.length; i++) {
    if (!player.cards[i].revealed && player.cards[i].role === role) {
      matchingIndices.push(i);
      if (matchingIndices.length === count) break;
    }
  }
  if (matchingIndices.length === 0) return;

  const returned: InfluenceCard[] = [];
  for (const idx of matchingIndices) {
    const c = player.cards[idx];
    c.revealed = false;
    returned.push(c);
    state.courtDeck.push(c);
  }
  shuffleInPlace(state.courtDeck, rng);
  for (const idx of matchingIndices) {
    const replacement = state.courtDeck.shift()!;
    replacement.revealed = false;
    player.cards[idx] = replacement;
  }

  emitEvent(
    state,
    events,
    "card_swapped",
    `${player.name} returns ${matchingIndices.length === 2 ? `2 ${role}s` : role} to the Darbar Deck and draws replacement${matchingIndices.length === 2 ? "s" : ""}.`,
    {
      actorId: player.id,
      role,
      roleCount: matchingIndices.length === 2 ? 2 : 1,
      highlight: "neutral",
    },
  );
}

function checkAndHandleWinCondition(
  state: GameState,
  events: GameEvent[],
): boolean {
  const alive = state.players.filter((p) => !p.eliminated);
  if (alive.length <= 1) {
    const winner = alive[0] ?? null;
    state.winnerId = winner ? winner.id : null;
    state.winReason = winner ? "last_standing" : null;
    state.phase = "GAME_OVER";
    state.pendingAction = null;
    state.pendingLoss = null;
    state.pendingExchange = null;
    state.phaseDeadlineMs = null;

    emitEvent(
      state,
      events,
      "game_over",
      winner
        ? `${winner.name} claims the throne! "Hoon main Samrat."`
        : "The Darbar has ended.",
      {
        actorId: winner?.id,
        highlight: "gold",
      },
    );
    return true;
  }
  return false;
}

function endTurn(state: GameState, events: GameEvent[]): void {
  state.pendingAction = null;
  state.pendingLoss = null;
  state.pendingExchange = null;
  state.phaseDeadlineMs = null;

  if (checkAndHandleWinCondition(state, events)) {
    return;
  }

  const currentIdx = state.players.findIndex(
    (p) => p.id === state.currentTurnPlayerId,
  );
  const startIdx = currentIdx >= 0 ? currentIdx : 0;

  let nextPlayer: PlayerState | null = null;
  for (let step = 1; step <= state.players.length; step++) {
    const candidate = state.players[(startIdx + step) % state.players.length];
    if (!candidate.eliminated) {
      nextPlayer = candidate;
      break;
    }
  }

  if (!nextPlayer) {
    checkAndHandleWinCondition(state, events);
    return;
  }

  state.currentTurnPlayerId = nextPlayer.id;
  state.turnNumber += 1;
  state.phase = "AWAITING_ACTION";

  emitEvent(
    state,
    events,
    "turn_started",
    `Turn ${state.turnNumber}: ${nextPlayer.name}'s turn.`,
    {
      actorId: nextPlayer.id,
      highlight: "neutral",
    },
  );
}

function applyInfluenceLossToCard(
  state: GameState,
  victim: PlayerState,
  card: InfluenceCard,
  reason: InfluenceLossReason,
  causedByPlayerId: string | null,
  events: GameEvent[],
): void {
  card.revealed = true;

  emitEvent(
    state,
    events,
    "influence_lost",
    `${victim.name} loses ${card.role} (${formatLossReason(reason)}).`,
    {
      actorId: victim.id,
      targetId: causedByPlayerId ?? undefined,
      role: card.role,
      highlight: "danger",
    },
  );

  if (getLiveCards(victim).length === 0) {
    victim.eliminated = true;

    if (victim.coins > 0) {
      const returnedCoins = victim.coins;
      victim.coins = 0;
      state.treasury += returnedCoins;

      emitEvent(
        state,
        events,
        "coins_transferred",
        `${victim.name}'s ${returnedCoins} coin${returnedCoins === 1 ? "" : "s"} return to the Rajkosh.`,
        {
          fromId: victim.id,
          toId: "treasury",
          amount: returnedCoins,
          highlight: "gold",
        },
      );
    }

    if (causedByPlayerId && causedByPlayerId !== victim.id) {
      const killer = getPlayer(state, causedByPlayerId);
      if (killer) {
        killer.stats.eliminationsScored += 1;
      }
    }

    emitEvent(
      state,
      events,
      "player_eliminated",
      `${victim.name} has been eliminated from the Darbar!`,
      {
        actorId: victim.id,
        targetId: causedByPlayerId ?? undefined,
        highlight: "danger",
      },
    );
  }
}

function triggerInfluenceLoss(
  state: GameState,
  playerId: string,
  reason: InfluenceLossReason,
  causedByPlayerId: string | null,
  continuation: PostLossContinuation,
  rng: RngFn,
  events: GameEvent[],
  requiredRole?: Role,
): void {
  const victim = getPlayer(state, playerId);
  if (!victim) {
    runContinuation(state, continuation, rng, events);
    return;
  }

  const liveCards = getLiveCards(victim);
  if (liveCards.length === 0) {
    state.pendingLoss = null;
    runContinuation(state, continuation, rng, events);
    return;
  }

  if (requiredRole) {
    const match = liveCards.find((c) => c.role === requiredRole);
    if (match) {
      state.pendingLoss = null;
      applyInfluenceLossToCard(
        state,
        victim,
        match,
        reason,
        causedByPlayerId,
        events,
      );
      if (checkAndHandleWinCondition(state, events)) return;
      runContinuation(state, continuation, rng, events);
      return;
    }
  }

  if (liveCards.length === 1) {
    state.pendingLoss = null;
    applyInfluenceLossToCard(
      state,
      victim,
      liveCards[0],
      reason,
      causedByPlayerId,
      events,
    );
    if (checkAndHandleWinCondition(state, events)) {
      return;
    }
    runContinuation(state, continuation, rng, events);
    return;
  }

  state.pendingLoss = {
    playerId: victim.id,
    reason,
    causedByPlayerId,
    continuation,
    requiredRole,
  };
  state.phase = "CHOOSING_INFLUENCE_LOSS";
  state.phaseDeadlineMs = null;
}

function processLossQueue(
  state: GameState,
  queue: Array<{
    playerId: string;
    reason: InfluenceLossReason;
    causedByPlayerId: string | null;
  }>,
  rng: RngFn,
  events: GameEvent[],
): void {
  while (queue.length > 0) {
    const next = queue.shift()!;
    const victim = getPlayer(state, next.playerId);
    if (!victim || victim.eliminated) continue;
    const liveCards = getLiveCards(victim);
    if (liveCards.length === 0) continue;

    if (liveCards.length === 1) {
      applyInfluenceLossToCard(
        state,
        victim,
        liveCards[0],
        next.reason,
        next.causedByPlayerId,
        events,
      );
      if (checkAndHandleWinCondition(state, events)) {
        return;
      }
      continue;
    }

    // Victim has 2+ live cards — pause for choice, resume remaining queue after
    state.pendingLoss = {
      playerId: victim.id,
      reason: next.reason,
      causedByPlayerId: next.causedByPlayerId,
      continuation: { kind: "loss_queue", remaining: queue },
    };
    state.phase = "CHOOSING_INFLUENCE_LOSS";
    state.phaseDeadlineMs = null;
    return;
  }

  endTurn(state, events);
}

function stealCoinsFromVictim(
  state: GameState,
  actor: PlayerState,
  victim: PlayerState,
  maxAmount: number,
  action: ActionType,
  events: GameEvent[],
): number {
  const taken = Math.min(maxAmount, Math.max(0, victim.coins));
  if (taken <= 0) return 0;

  victim.coins -= taken;
  actor.coins += taken;
  actor.stats.coinsEarned += taken;
  actor.stats.stealsSucceeded += 1;

  emitEvent(
    state,
    events,
    "coins_transferred",
    `${actor.name} takes ${taken} coin${taken === 1 ? "" : "s"} from ${victim.name} (${ACTION_DEFS[action].label}).`,
    {
      fromId: victim.id,
      toId: actor.id,
      amount: taken,
      action,
      highlight: "gold",
    },
  );
  return taken;
}

function advanceLootTable(
  state: GameState,
  rng: RngFn,
  events: GameEvent[],
): void {
  const pa = state.pendingAction;
  if (!pa) {
    endTurn(state, events);
    return;
  }
  const actor = getPlayer(state, pa.actorId);
  if (!actor || actor.eliminated) {
    endTurn(state, events);
    return;
  }

  while (pa.queueIndex < pa.queuePlayerIds.length) {
    const defenderId = pa.queuePlayerIds[pa.queueIndex];
    const defender = getPlayer(state, defenderId);
    if (!defender || defender.eliminated) {
      pa.queueIndex += 1;
      continue;
    }
    if (defender.coins <= 0) {
      emitEvent(
        state,
        events,
        "player_passed",
        `${defender.name} has 0 coins and yields nothing to Table Loot.`,
        {
          actorId: defender.id,
          action: "loot_table",
          amount: 0,
          highlight: "neutral",
        },
      );
      pa.queueIndex += 1;
      continue;
    }
    if (getLiveCards(defender).length < 2) {
      // 1-Influence players cannot claim a pair to escape Table Loot
      const taken = stealCoinsFromVictim(
        state,
        actor,
        defender,
        LOOT_TABLE_AMOUNT,
        "loot_table",
        events,
      );
      pa.lootCollected += taken;
      pa.queueIndex += 1;
      continue;
    }

    pa.blockerId = null;
    pa.blockRole = null;
    pa.blockRoleCount = 2;
    pa.blockPassedPlayerIds = [];
    state.phase = "LOOT_TABLE_RESPONSE";
    setResponseDeadline(state);
    return;
  }

  emitEvent(
    state,
    events,
    "action_resolved",
    `${actor.name}'s Table Loot completes (+${pa.lootCollected} coin${pa.lootCollected === 1 ? "" : "s"} collected).`,
    {
      actorId: actor.id,
      action: "loot_table",
      role: "Mantri",
      roleCount: 2,
      amount: pa.lootCollected,
      highlight: "success",
    },
  );
  endTurn(state, events);
}

function advanceMaarKaat(
  state: GameState,
  rng: RngFn,
  events: GameEvent[],
): void {
  const pa = state.pendingAction;
  if (!pa || !pa.purgedRole) {
    endTurn(state, events);
    return;
  }
  const actor = getPlayer(state, pa.actorId);
  if (!actor || actor.eliminated) {
    endTurn(state, events);
    return;
  }

  while (pa.queueIndex < pa.queuePlayerIds.length) {
    const defenderId = pa.queuePlayerIds[pa.queueIndex];
    const defender = getPlayer(state, defenderId);
    if (!defender || defender.eliminated) {
      pa.queueIndex += 1;
      continue;
    }
    pa.maarkaatDefenderId = defender.id;
    state.phase = "MAARKAAT_RESPONSE";
    setResponseDeadline(state);
    return;
  }

  emitEvent(
    state,
    events,
    "action_resolved",
    `${actor.name}'s MaarKaat purge of ${pa.purgedRole} concludes.`,
    {
      actorId: actor.id,
      action: "maarkaat",
      role: pa.purgedRole,
      highlight: "success",
    },
  );
  endTurn(state, events);
}

function advanceBalidhaanEscape(
  state: GameState,
  rng: RngFn,
  events: GameEvent[],
): void {
  const pa = state.pendingAction;
  if (!pa) {
    endTurn(state, events);
    return;
  }
  const actor = getPlayer(state, pa.actorId);
  if (!actor || actor.eliminated) {
    endTurn(state, events);
    return;
  }

  while (pa.queueIndex < pa.queuePlayerIds.length) {
    const defenderId = pa.queuePlayerIds[pa.queueIndex];
    const defender = getPlayer(state, defenderId);
    if (!defender || defender.eliminated) {
      pa.queueIndex += 1;
      continue;
    }
    if (defender.coins < BALIDHAAN_ESCAPE_COST) {
      emitEvent(
        state,
        events,
        "player_passed",
        `${defender.name} lacks ${BALIDHAAN_ESCAPE_COST} coins to escape Balidhaan.`,
        {
          actorId: defender.id,
          action: "balidhaan",
          highlight: "neutral",
        },
      );
      pa.queueIndex += 1;
      continue;
    }
    state.phase = "BALIDHAAN_ESCAPE";
    setResponseDeadline(state);
    return;
  }

  resolveBalidhaanLosses(state, rng, events);
}

function resolveBalidhaanLosses(
  state: GameState,
  rng: RngFn,
  events: GameEvent[],
): void {
  const pa = state.pendingAction;
  if (!pa) {
    endTurn(state, events);
    return;
  }
  const actor = getPlayer(state, pa.actorId);
  const escapedSet = new Set(pa.escapedPlayerIds);

  // All alive non-escaped players AND the initiator lose 1 Influence.
  const orderedIds = [
    ...(actor && !actor.eliminated ? [actor.id] : []),
    ...pa.queuePlayerIds,
  ];
  const victims: PlayerState[] = [];
  for (const id of orderedIds) {
    const p = getPlayer(state, id);
    if (!p || p.eliminated) continue;
    if (p.id !== pa.actorId && escapedSet.has(p.id)) continue;
    victims.push(p);
  }

  // Anti-Draw check: if resolving these 1-Influence drops leaves 0 alive players,
  // the Balidhaan initiator wins immediately!
  const escapedAliveCount = state.players.filter(
    (p) => !p.eliminated && p.id !== pa.actorId && escapedSet.has(p.id),
  ).length;
  const victimsSurvivingCount = victims.filter(
    (v) => getLiveCards(v).length >= 2,
  ).length;

  if (actor && !actor.eliminated && escapedAliveCount + victimsSurvivingCount === 0) {
    state.winnerId = actor.id;
    state.winReason = "balidhaan_anti_draw";
    state.phase = "GAME_OVER";
    state.pendingAction = null;
    state.pendingLoss = null;
    state.pendingExchange = null;
    state.phaseDeadlineMs = null;

    emitEvent(
      state,
      events,
      "anti_draw_win",
      `Balidhaan would eliminate all remaining players! Anti-draw protection grants victory to ${actor.name}!`,
      {
        actorId: actor.id,
        action: "balidhaan",
        role: "Vetal",
        highlight: "gold",
      },
    );
    emitEvent(
      state,
      events,
      "game_over",
      `${actor.name} wins via Balidhaan anti-draw! "Hoon main Samrat."`,
      {
        actorId: actor.id,
        highlight: "gold",
      },
    );
    return;
  }

  emitEvent(
    state,
    events,
    "action_resolved",
    `Balidhaan executes! ${victims.map((v) => v.name).join(", ")} must each lose 1 Influence.`,
    {
      actorId: pa.actorId,
      action: "balidhaan",
      role: "Vetal",
      highlight: "danger",
    },
  );

  const lossQueue = victims.map((v) => ({
    playerId: v.id,
    reason: "balidhaan" as InfluenceLossReason,
    causedByPlayerId: pa.actorId,
  }));
  processLossQueue(state, lossQueue, rng, events);
}

function runContinuation(
  state: GameState,
  continuation: PostLossContinuation,
  rng: RngFn,
  events: GameEvent[],
): void {
  switch (continuation.kind) {
    case "end_turn":
      endTurn(state, events);
      return;

    case "proceed_to_block": {
      const pa = state.pendingAction;
      if (!pa) {
        endTurn(state, events);
        return;
      }
      if (pa.type === "loot_table") {
        pa.queuePlayerIds = getClockwiseOtherAliveIds(state, pa.actorId);
        pa.queueIndex = 0;
        advanceLootTable(state, rng, events);
        return;
      }
      const target = pa.targetId ? getPlayer(state, pa.targetId) : undefined;
      if (!target || target.eliminated) {
        resolveAction(state, rng, events);
        return;
      }
      if (pa.type === "loot_single" && getLiveCards(target).length < 2) {
        resolveAction(state, rng, events);
        return;
      }
      pa.passedPlayerIds = [];
      state.phase = "AWAITING_BLOCK";
      setResponseDeadline(state);
      return;
    }

    case "resolve_action": {
      if (!state.pendingAction) {
        endTurn(state, events);
        return;
      }
      resolveAction(state, rng, events);
      return;
    }

    case "finish_block_success": {
      const pa = state.pendingAction;
      if (pa && pa.blockerId && pa.blockRole) {
        const blocker = getPlayer(state, pa.blockerId);
        const actor = getPlayer(state, pa.actorId);
        if (blocker) {
          blocker.stats.blocksSucceeded += 1;
        }
        emitEvent(
          state,
          events,
          "action_blocked",
          `${blocker?.name ?? pa.blockerId}'s ${pa.blockRoleCount === 2 ? `2 ${pa.blockRole}s` : pa.blockRole} block succeeds against ${actor?.name ?? pa.actorId}'s ${ACTION_DEFS[pa.type].label}!`,
          {
            actorId: pa.blockerId,
            targetId: pa.actorId,
            role: pa.blockRole,
            roleCount: pa.blockRoleCount,
            action: pa.type,
            highlight: "block",
          },
        );
        if (pa.type === "loot_table") {
          pa.queueIndex += 1;
          advanceLootTable(state, rng, events);
          return;
        }
      }
      endTurn(state, events);
      return;
    }

    case "advance_loot_table": {
      const pa = state.pendingAction;
      if (!pa) {
        endTurn(state, events);
        return;
      }
      pa.queueIndex += 1;
      advanceLootTable(state, rng, events);
      return;
    }

    case "loot_table_steal_and_advance": {
      const pa = state.pendingAction;
      if (!pa) {
        endTurn(state, events);
        return;
      }
      const actor = getPlayer(state, pa.actorId);
      const victim = getPlayer(state, continuation.victimId);
      if (actor && !actor.eliminated && victim && !victim.eliminated && victim.coins > 0) {
        const taken = stealCoinsFromVictim(
          state,
          actor,
          victim,
          LOOT_TABLE_AMOUNT,
          "loot_table",
          events,
        );
        pa.lootCollected += taken;
      }
      pa.queueIndex += 1;
      advanceLootTable(state, rng, events);
      return;
    }

    case "advance_maarkaat": {
      const pa = state.pendingAction;
      if (!pa) {
        endTurn(state, events);
        return;
      }
      pa.queueIndex += 1;
      advanceMaarKaat(state, rng, events);
      return;
    }

    case "loss_queue": {
      processLossQueue(state, continuation.remaining, rng, events);
      return;
    }
  }
}

function resolveAction(
  state: GameState,
  rng: RngFn,
  events: GameEvent[],
): void {
  const pa = state.pendingAction;
  if (!pa) {
    endTurn(state, events);
    return;
  }

  const actor = getPlayer(state, pa.actorId);
  if (!actor || actor.eliminated) {
    endTurn(state, events);
    return;
  }

  // Credit successful bluff only if claim was not already proven in a challenge
  if (
    pa.claimedRole !== null &&
    !pa.actionChallengeResolved &&
    !hasLiveRoleCount(actor, pa.claimedRole, pa.claimedRoleCount)
  ) {
    actor.stats.bluffsSucceeded += 1;
  }

  switch (pa.type) {
    case "qarz": {
      state.treasury = Math.max(0, state.treasury - QARZ_AMOUNT);
      actor.coins += QARZ_AMOUNT;
      actor.stats.coinsEarned += QARZ_AMOUNT;
      emitEvent(
        state,
        events,
        "coins_transferred",
        `${actor.name} receives ${QARZ_AMOUNT} coins from the Rajkosh (Qarz).`,
        {
          fromId: "treasury",
          toId: actor.id,
          amount: QARZ_AMOUNT,
          highlight: "gold",
        },
      );
      emitEvent(
        state,
        events,
        "action_resolved",
        `${actor.name}'s Qarz succeeds (+${QARZ_AMOUNT} coins).`,
        {
          actorId: actor.id,
          action: "qarz",
          amount: QARZ_AMOUNT,
          highlight: "success",
        },
      );
      endTurn(state, events);
      return;
    }

    case "tax": {
      state.treasury = Math.max(0, state.treasury - TAX_AMOUNT);
      actor.coins += TAX_AMOUNT;
      actor.stats.coinsEarned += TAX_AMOUNT;
      emitEvent(
        state,
        events,
        "coins_transferred",
        `${actor.name} collects ${TAX_AMOUNT} coins from the Rajkosh (Tax).`,
        {
          fromId: "treasury",
          toId: actor.id,
          amount: TAX_AMOUNT,
          highlight: "gold",
        },
      );
      emitEvent(
        state,
        events,
        "action_resolved",
        `${actor.name}'s Tax succeeds (+${TAX_AMOUNT} coins).`,
        {
          actorId: actor.id,
          action: "tax",
          role: "Tahsildar",
          amount: TAX_AMOUNT,
          highlight: "success",
        },
      );
      endTurn(state, events);
      return;
    }

    case "chori": {
      const target = pa.targetId ? getPlayer(state, pa.targetId) : undefined;
      const taken = target && !target.eliminated
        ? stealCoinsFromVictim(state, actor, target, CHORI_AMOUNT, "chori", events)
        : 0;
      emitEvent(
        state,
        events,
        "action_resolved",
        taken > 0
          ? `${actor.name} steals ${taken} coin${taken === 1 ? "" : "s"} from ${target?.name}.`
          : `${actor.name}'s Chori resolves with 0 coins taken.`,
        {
          actorId: actor.id,
          targetId: target?.id,
          action: "chori",
          role: "Mantri",
          amount: taken,
          highlight: taken > 0 ? "success" : "neutral",
        },
      );
      endTurn(state, events);
      return;
    }

    case "loot_single": {
      const target = pa.targetId ? getPlayer(state, pa.targetId) : undefined;
      const taken = target && !target.eliminated
        ? stealCoinsFromVictim(state, actor, target, LOOT_SINGLE_AMOUNT, "loot_single", events)
        : 0;
      emitEvent(
        state,
        events,
        "action_resolved",
        taken > 0
          ? `${actor.name}'s Loot takes ${taken} coin${taken === 1 ? "" : "s"} from ${target?.name}!`
          : `${actor.name}'s Loot resolves with 0 coins taken.`,
        {
          actorId: actor.id,
          targetId: target?.id,
          action: "loot_single",
          role: "Mantri",
          roleCount: 2,
          amount: taken,
          highlight: taken > 0 ? "success" : "neutral",
        },
      );
      endTurn(state, events);
      return;
    }

    case "loot_table": {
      pa.queuePlayerIds = getClockwiseOtherAliveIds(state, actor.id);
      pa.queueIndex = 0;
      advanceLootTable(state, rng, events);
      return;
    }

    case "vadh": {
      const target = pa.targetId ? getPlayer(state, pa.targetId) : undefined;
      if (target && !target.eliminated) {
        actor.stats.assassinationsLanded += 1;
        emitEvent(
          state,
          events,
          "action_resolved",
          `${actor.name}'s Vadh strikes ${target.name}!`,
          {
            actorId: actor.id,
            targetId: target.id,
            action: "vadh",
            role: "Senapati",
            highlight: "danger",
          },
        );
        triggerInfluenceLoss(
          state,
          target.id,
          "vadh",
          actor.id,
          { kind: "end_turn" },
          rng,
          events,
        );
      } else {
        endTurn(state, events);
      }
      return;
    }

    case "adal_badal": {
      const liveCards = getLiveCards(actor);
      const drawCount = Math.min(2, state.courtDeck.length);
      const drawnCards = state.courtDeck.splice(0, drawCount);
      for (const card of drawnCards) card.revealed = false;

      state.pendingExchange = {
        playerId: actor.id,
        drawnCards,
        keepCount: liveCards.length,
      };
      state.phase = "CHOOSING_EXCHANGE";
      state.phaseDeadlineMs = null;

      emitEvent(
        state,
        events,
        "exchange_started",
        `${actor.name} draws ${drawnCards.length} card${drawnCards.length === 1 ? "" : "s"} from the Darbar Deck for Adal-Badal.`,
        {
          actorId: actor.id,
          role: "Jasoos",
          amount: drawnCards.length,
          highlight: "neutral",
        },
      );
      return;
    }

    case "maarkaat": {
      pa.queuePlayerIds = getClockwiseOtherAliveIds(state, actor.id);
      pa.queueIndex = 0;
      advanceMaarKaat(state, rng, events);
      return;
    }

    case "balidhaan": {
      pa.queuePlayerIds = getClockwiseOtherAliveIds(state, actor.id);
      pa.queueIndex = 0;
      advanceBalidhaanEscape(state, rng, events);
      return;
    }

    case "kamaai":
    case "hathya": {
      endTurn(state, events);
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// Command handlers
// ---------------------------------------------------------------------------

function handleDeclareAction(
  state: GameState,
  playerId: string,
  action: ActionType,
  targetId: string | null | undefined,
  purgedRole: Role | null | undefined,
  rng: RngFn,
): CommandResult {
  if (state.phase !== "AWAITING_ACTION") {
    return fail("Cannot declare an action in the current phase.");
  }
  if (state.currentTurnPlayerId !== playerId) {
    return fail("It is not your turn.");
  }
  const actor = getPlayer(state, playerId);
  if (!actor || actor.eliminated) {
    return fail("Active player is invalid or eliminated.");
  }
  const def = ACTION_DEFS[action];
  if (!def) {
    return fail(`Unknown action: ${String(action)}.`);
  }
  if (def.requiresVetal && !state.hasVetal) {
    return fail(`${def.label} requires Vetal (4+ players only).`);
  }
  if (actor.coins >= MANDATORY_ACTION_COINS) {
    const allowedMandatory = state.hasVetal
      ? action === "hathya" || action === "balidhaan"
      : action === "hathya";
    if (!allowedMandatory) {
      return fail(
        state.hasVetal
          ? `You have ${actor.coins} coins (10+) and must perform Hathya or Balidhaan.`
          : `You have ${actor.coins} coins (10+) and must perform Hathya.`,
      );
    }
  }
  if (actor.coins < def.cost) {
    return fail(
      `Not enough coins for ${def.label} (requires ${def.cost}, you have ${actor.coins}).`,
    );
  }
  if (def.requiresTwoInfluence && getLiveCards(actor).length < 2) {
    return fail(`${def.label} requires at least 2 live Influence cards.`);
  }

  let resolvedTarget: PlayerState | null = null;
  if (def.requiresTarget) {
    if (!targetId) {
      return fail(`${def.label} requires a target player.`);
    }
    if (targetId === actor.id) {
      return fail(`You cannot target yourself with ${def.label}.`);
    }
    const candidate = getPlayer(state, targetId);
    if (!candidate || candidate.eliminated) {
      return fail("Target player is invalid or eliminated.");
    }
    resolvedTarget = candidate;
  }

  let resolvedPurgeRole: Role | null = null;
  if (def.requiresPurgedRole) {
    const activeRoles = getActiveRoles(state.players.length);
    if (!purgedRole || !activeRoles.includes(purgedRole)) {
      return fail("MaarKaat requires naming a valid active role to purge.");
    }
    resolvedPurgeRole = purgedRole;
  }

  const events: GameEvent[] = [];
  actor.stats.turnsTaken += 1;
  if (def.claimedRole !== null) {
    actor.stats.roleClaimsMade += 1;
    actor.stats.rolesClaimed[def.claimedRole] += 1;
    if (!hasLiveRoleCount(actor, def.claimedRole, def.claimedRoleCount)) {
      actor.stats.bluffsAttempted += 1;
    }
  }

  switch (action) {
    case "kamaai": {
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} takes Kamaai (+${KAMAAI_AMOUNT} coin).`,
        {
          actorId: actor.id,
          action: "kamaai",
          amount: KAMAAI_AMOUNT,
          highlight: "neutral",
        },
      );
      state.treasury = Math.max(0, state.treasury - KAMAAI_AMOUNT);
      actor.coins += KAMAAI_AMOUNT;
      actor.stats.coinsEarned += KAMAAI_AMOUNT;
      emitEvent(
        state,
        events,
        "coins_transferred",
        `${actor.name} receives ${KAMAAI_AMOUNT} coin from the Rajkosh.`,
        {
          fromId: "treasury",
          toId: actor.id,
          amount: KAMAAI_AMOUNT,
          highlight: "gold",
        },
      );
      emitEvent(
        state,
        events,
        "action_resolved",
        `${actor.name}'s Kamaai succeeds (+${KAMAAI_AMOUNT} coin).`,
        {
          actorId: actor.id,
          action: "kamaai",
          amount: KAMAAI_AMOUNT,
          highlight: "success",
        },
      );
      endTurn(state, events);
      return { ok: true, newEvents: events };
    }

    case "hathya": {
      const target = resolvedTarget!;
      actor.coins -= HATHYA_COST;
      state.treasury += HATHYA_COST;
      actor.stats.coupsLaunched += 1;

      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} launches Hathya against ${target.name} (${HATHYA_COST} coins)!`,
        {
          actorId: actor.id,
          targetId: target.id,
          action: "hathya",
          amount: HATHYA_COST,
          highlight: "danger",
        },
      );
      emitEvent(
        state,
        events,
        "coins_transferred",
        `${actor.name} pays ${HATHYA_COST} coins to the Rajkosh for Hathya.`,
        {
          fromId: actor.id,
          toId: "treasury",
          amount: HATHYA_COST,
          highlight: "gold",
        },
      );
      triggerInfluenceLoss(
        state,
        target.id,
        "hathya",
        actor.id,
        { kind: "end_turn" },
        rng,
        events,
      );
      return { ok: true, newEvents: events };
    }

    case "qarz": {
      state.pendingAction = createBasePendingAction("qarz", actor.id, null, null);
      state.phase = "AWAITING_BLOCK";
      setResponseDeadline(state);
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} requests Qarz (+${QARZ_AMOUNT} coins).`,
        {
          actorId: actor.id,
          action: "qarz",
          amount: QARZ_AMOUNT,
          highlight: "neutral",
        },
      );
      return { ok: true, newEvents: events };
    }

    case "tax": {
      state.pendingAction = createBasePendingAction("tax", actor.id, null, "Tahsildar");
      state.phase = "AWAITING_ACTION_RESPONSE";
      setResponseDeadline(state);
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} claims Tahsildar to collect Tax (+${TAX_AMOUNT} coins).`,
        {
          actorId: actor.id,
          action: "tax",
          role: "Tahsildar",
          amount: TAX_AMOUNT,
          highlight: "neutral",
        },
      );
      return { ok: true, newEvents: events };
    }

    case "adal_badal": {
      state.pendingAction = createBasePendingAction("adal_badal", actor.id, null, "Jasoos");
      state.phase = "AWAITING_ACTION_RESPONSE";
      setResponseDeadline(state);
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} claims Jasoos for Adal-Badal (court swap).`,
        {
          actorId: actor.id,
          action: "adal_badal",
          role: "Jasoos",
          highlight: "neutral",
        },
      );
      return { ok: true, newEvents: events };
    }

    case "chori": {
      const target = resolvedTarget!;
      state.pendingAction = createBasePendingAction("chori", actor.id, target.id, "Mantri");
      state.phase = "AWAITING_ACTION_RESPONSE";
      setResponseDeadline(state);
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} claims Mantri for Chori against ${target.name}.`,
        {
          actorId: actor.id,
          targetId: target.id,
          action: "chori",
          role: "Mantri",
          highlight: "neutral",
        },
      );
      return { ok: true, newEvents: events };
    }

    case "loot_single": {
      const target = resolvedTarget!;
      actor.stats.lootsLaunched += 1;
      state.pendingAction = createBasePendingAction(
        "loot_single",
        actor.id,
        target.id,
        "Mantri",
        2,
      );
      state.phase = "AWAITING_ACTION_RESPONSE";
      setResponseDeadline(state);
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} claims 2 Mantris for Single-Target Loot against ${target.name} (up to 3 coins)!`,
        {
          actorId: actor.id,
          targetId: target.id,
          action: "loot_single",
          role: "Mantri",
          roleCount: 2,
          highlight: "gold",
        },
      );
      return { ok: true, newEvents: events };
    }

    case "loot_table": {
      actor.stats.lootsLaunched += 1;
      state.pendingAction = createBasePendingAction(
        "loot_table",
        actor.id,
        null,
        "Mantri",
        2,
      );
      state.phase = "AWAITING_ACTION_RESPONSE";
      setResponseDeadline(state);
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} claims 2 Mantris for Table Loot (1 coin from every other player)!`,
        {
          actorId: actor.id,
          action: "loot_table",
          role: "Mantri",
          roleCount: 2,
          highlight: "gold",
        },
      );
      return { ok: true, newEvents: events };
    }

    case "vadh": {
      const target = resolvedTarget!;
      actor.coins -= VADH_COST;
      state.treasury += VADH_COST;
      state.pendingAction = createBasePendingAction(
        "vadh",
        actor.id,
        target.id,
        "Senapati",
        1,
        null,
        VADH_COST,
      );
      state.phase = "AWAITING_ACTION_RESPONSE";
      setResponseDeadline(state);
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} claims Senapati and pays ${VADH_COST} coins for Vadh against ${target.name}!`,
        {
          actorId: actor.id,
          targetId: target.id,
          action: "vadh",
          role: "Senapati",
          amount: VADH_COST,
          highlight: "danger",
        },
      );
      emitEvent(
        state,
        events,
        "coins_transferred",
        `${actor.name} pays ${VADH_COST} coins to the Rajkosh for Vadh.`,
        {
          fromId: actor.id,
          toId: "treasury",
          amount: VADH_COST,
          highlight: "gold",
        },
      );
      return { ok: true, newEvents: events };
    }

    case "maarkaat": {
      actor.coins -= MAARKAAT_COST;
      state.treasury += MAARKAAT_COST;
      actor.stats.maarkaatsLaunched += 1;
      // 5-coin cost stays in Rajkosh even if bluff is caught (coinsEscrowed = 0)
      state.pendingAction = createBasePendingAction(
        "maarkaat",
        actor.id,
        null,
        "Vetal",
        1,
        resolvedPurgeRole,
        0,
      );
      state.phase = "AWAITING_ACTION_RESPONSE";
      setResponseDeadline(state);
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} claims Vetal and pays ${MAARKAAT_COST} coins for MaarKaat — purging ${resolvedPurgeRole}!`,
        {
          actorId: actor.id,
          action: "maarkaat",
          role: "Vetal",
          amount: MAARKAAT_COST,
          highlight: "danger",
        },
      );
      emitEvent(
        state,
        events,
        "coins_transferred",
        `${actor.name} pays ${MAARKAAT_COST} coins to the Rajkosh for MaarKaat.`,
        {
          fromId: actor.id,
          toId: "treasury",
          amount: MAARKAAT_COST,
          highlight: "gold",
        },
      );
      return { ok: true, newEvents: events };
    }

    case "balidhaan": {
      actor.coins -= BALIDHAAN_COST;
      state.treasury += BALIDHAAN_COST;
      actor.stats.balidhaansLaunched += 1;
      // 10-coin entry remains in Rajkosh even if bluff is caught (coinsEscrowed = 0)
      state.pendingAction = createBasePendingAction(
        "balidhaan",
        actor.id,
        null,
        "Vetal",
        1,
        null,
        0,
      );
      state.phase = "AWAITING_ACTION_RESPONSE";
      setResponseDeadline(state);
      emitEvent(
        state,
        events,
        "action_declared",
        `${actor.name} claims Vetal and pays ${BALIDHAAN_COST} coins for Balidhaan!`,
        {
          actorId: actor.id,
          action: "balidhaan",
          role: "Vetal",
          amount: BALIDHAAN_COST,
          highlight: "danger",
        },
      );
      emitEvent(
        state,
        events,
        "coins_transferred",
        `${actor.name} pays ${BALIDHAAN_COST} coins to the Rajkosh for Balidhaan.`,
        {
          fromId: actor.id,
          toId: "treasury",
          amount: BALIDHAAN_COST,
          highlight: "gold",
        },
      );
      return { ok: true, newEvents: events };
    }
  }
}

function handlePass(
  state: GameState,
  playerId: string,
  rng: RngFn,
): CommandResult {
  const player = getPlayer(state, playerId);
  if (!player || player.eliminated) {
    return fail("Player is invalid or eliminated.");
  }
  const pa = state.pendingAction;
  if (!pa) {
    return fail("There is no pending action to pass on.");
  }

  const events: GameEvent[] = [];

  if (state.phase === "AWAITING_ACTION_RESPONSE") {
    if (playerId === pa.actorId) {
      return fail("The acting player cannot pass on their own action.");
    }
    if (pa.passedPlayerIds.includes(playerId)) {
      return fail("You have already passed.");
    }
    pa.passedPlayerIds.push(playerId);
    emitEvent(state, events, "player_passed", `${player.name} allows the action.`, {
      actorId: player.id,
      action: pa.type,
      highlight: "neutral",
    });

    const aliveOpponents = state.players.filter(
      (p) => !p.eliminated && p.id !== pa.actorId,
    );
    if (aliveOpponents.every((p) => pa.passedPlayerIds.includes(p.id))) {
      resolveAction(state, rng, events);
    }
    return { ok: true, newEvents: events };
  }

  if (state.phase === "AWAITING_BLOCK") {
    const eligible = getEligibleBlockerIds(state);
    if (!eligible.includes(playerId)) {
      return fail("You are not eligible to respond to this block window.");
    }
    if (pa.passedPlayerIds.includes(playerId)) {
      return fail("You have already passed.");
    }
    pa.passedPlayerIds.push(playerId);
    emitEvent(state, events, "player_passed", `${player.name} declines to block.`, {
      actorId: player.id,
      action: pa.type,
      highlight: "neutral",
    });

    if (eligible.every((id) => pa.passedPlayerIds.includes(id))) {
      resolveAction(state, rng, events);
    }
    return { ok: true, newEvents: events };
  }

  if (state.phase === "LOOT_TABLE_RESPONSE") {
    const currentId = pa.queuePlayerIds[pa.queueIndex];
    if (playerId !== currentId) {
      return fail("It is not your turn to respond to Table Loot.");
    }
    const actor = getPlayer(state, pa.actorId);
    if (actor && !actor.eliminated) {
      const taken = stealCoinsFromVictim(
        state,
        actor,
        player,
        LOOT_TABLE_AMOUNT,
        "loot_table",
        events,
      );
      pa.lootCollected += taken;
    }
    pa.queueIndex += 1;
    advanceLootTable(state, rng, events);
    return { ok: true, newEvents: events };
  }

  if (state.phase === "AWAITING_BLOCK_CHALLENGE") {
    if (playerId === pa.blockerId) {
      return fail("The blocking player cannot pass on their own block.");
    }
    if (pa.blockPassedPlayerIds.includes(playerId)) {
      return fail("You have already passed.");
    }
    pa.blockPassedPlayerIds.push(playerId);
    const blocker = pa.blockerId ? getPlayer(state, pa.blockerId) : undefined;
    emitEvent(
      state,
      events,
      "player_passed",
      `${player.name} accepts ${blocker?.name ?? "the"}'s block.`,
      {
        actorId: player.id,
        targetId: pa.blockerId ?? undefined,
        action: pa.type,
        highlight: "neutral",
      },
    );

    const nonBlockers = state.players.filter(
      (p) => !p.eliminated && p.id !== pa.blockerId,
    );
    if (nonBlockers.every((p) => pa.blockPassedPlayerIds.includes(p.id))) {
      if (blocker) {
        blocker.stats.blocksSucceeded += 1;
        if (
          pa.blockRole &&
          !hasLiveRoleCount(blocker, pa.blockRole, pa.blockRoleCount)
        ) {
          blocker.stats.bluffsSucceeded += 1;
        }
      }
      const actor = getPlayer(state, pa.actorId);
      emitEvent(
        state,
        events,
        "action_blocked",
        `${blocker?.name ?? pa.blockerId} blocks ${actor?.name ?? pa.actorId}'s ${ACTION_DEFS[pa.type].label} with ${pa.blockRoleCount === 2 ? `2 ${pa.blockRole}s` : pa.blockRole}!`,
        {
          actorId: pa.blockerId ?? undefined,
          targetId: pa.actorId,
          role: pa.blockRole ?? undefined,
          roleCount: pa.blockRoleCount,
          action: pa.type,
          highlight: "block",
        },
      );
      if (pa.type === "loot_table") {
        pa.queueIndex += 1;
        advanceLootTable(state, rng, events);
      } else {
        endTurn(state, events);
      }
    }
    return { ok: true, newEvents: events };
  }

  if (state.phase === "MAARKAAT_CHALLENGE_DECISION") {
    if (playerId !== pa.actorId) {
      return fail("Only the MaarKaat initiator decides whether to challenge absence.");
    }
    const defender = pa.maarkaatDefenderId
      ? getPlayer(state, pa.maarkaatDefenderId)
      : undefined;
    emitEvent(
      state,
      events,
      "player_passed",
      `${player.name} accepts ${defender?.name ?? "defender"}'s absence claim.`,
      {
        actorId: player.id,
        targetId: defender?.id,
        action: "maarkaat",
        role: pa.purgedRole ?? undefined,
        highlight: "neutral",
      },
    );
    pa.maarkaatDefenderId = null;
    pa.queueIndex += 1;
    advanceMaarKaat(state, rng, events);
    return { ok: true, newEvents: events };
  }

  if (state.phase === "BALIDHAAN_ESCAPE") {
    const currentId = pa.queuePlayerIds[pa.queueIndex];
    if (playerId !== currentId) {
      return fail("It is not your turn to respond to Balidhaan.");
    }
    emitEvent(
      state,
      events,
      "player_passed",
      `${player.name} declines to pay 5 coins to escape Balidhaan.`,
      {
        actorId: player.id,
        action: "balidhaan",
        highlight: "neutral",
      },
    );
    pa.queueIndex += 1;
    advanceBalidhaanEscape(state, rng, events);
    return { ok: true, newEvents: events };
  }

  return fail("Pass is not allowed in the current phase.");
}

function handleBlock(
  state: GameState,
  playerId: string,
  role: Role,
): CommandResult {
  const blocker = getPlayer(state, playerId);
  if (!blocker || blocker.eliminated) {
    return fail("Player is invalid or eliminated.");
  }
  const pa = state.pendingAction;
  if (!pa) {
    return fail("There is no pending action to block.");
  }
  const def = ACTION_DEFS[pa.type];
  const activeRoles = getActiveRoles(state.players.length);

  if (state.phase === "AWAITING_ACTION_RESPONSE") {
    if (pa.type !== "chori" && pa.type !== "vadh" && pa.type !== "loot_single") {
      return fail(`${def.label} cannot be blocked right now.`);
    }
    if (pa.targetId !== playerId) {
      return fail(`Only the target of ${def.label} may block it.`);
    }
  } else if (state.phase === "AWAITING_BLOCK") {
    const eligible = getEligibleBlockerIds(state);
    if (!eligible.includes(playerId)) {
      return fail("You are not eligible to block this action.");
    }
  } else if (state.phase === "LOOT_TABLE_RESPONSE") {
    if (pa.queuePlayerIds[pa.queueIndex] !== playerId) {
      return fail("It is not your turn to escape Table Loot.");
    }
  } else {
    return fail("Blocking is not allowed in the current phase.");
  }

  const requiresPair = def.blockRequiresPair;
  if (requiresPair) {
    if (getLiveCards(blocker).length < 2) {
      return fail("Blocking or escaping Loot requires claiming a pair (2+ Influence).");
    }
    if (!activeRoles.includes(role)) {
      return fail(`Invalid role for pair block: ${role}.`);
    }
  } else if (!def.blockingRoles.includes(role)) {
    return fail(
      `${role} cannot block ${def.label} (allowed: ${def.blockingRoles.join(", ")}).`,
    );
  }

  const events: GameEvent[] = [];
  const blockCount: 1 | 2 = requiresPair ? 2 : 1;
  pa.blockerId = blocker.id;
  pa.blockRole = role;
  pa.blockRoleCount = blockCount;
  pa.blockPassedPlayerIds = [];
  pa.challengerId = null;

  blocker.stats.blocksMade += 1;
  blocker.stats.roleClaimsMade += 1;
  blocker.stats.rolesClaimed[role] += 1;
  if (!hasLiveRoleCount(blocker, role, blockCount)) {
    blocker.stats.bluffsAttempted += 1;
  }

  state.phase = "AWAITING_BLOCK_CHALLENGE";
  setResponseDeadline(state);

  const actor = getPlayer(state, pa.actorId);
  emitEvent(
    state,
    events,
    "block_declared",
    `${blocker.name} claims ${blockCount === 2 ? `2 ${role}s` : role} to ${pa.type === "loot_table" ? "escape" : "block"} ${actor?.name ?? pa.actorId}'s ${def.label}!`,
    {
      actorId: blocker.id,
      targetId: pa.actorId,
      role,
      roleCount: blockCount,
      action: pa.type,
      highlight: "block",
    },
  );
  return { ok: true, newEvents: events };
}

function handleChallenge(
  state: GameState,
  playerId: string,
  rng: RngFn,
): CommandResult {
  const challenger = getPlayer(state, playerId);
  if (!challenger || challenger.eliminated) {
    return fail("Player is invalid or eliminated.");
  }
  const pa = state.pendingAction;
  if (!pa) {
    return fail("There is nothing to challenge right now.");
  }

  const events: GameEvent[] = [];

  if (state.phase === "AWAITING_ACTION_RESPONSE") {
    if (playerId === pa.actorId) {
      return fail("You cannot challenge your own action.");
    }
    if (!pa.claimedRole) {
      return fail("This action cannot be challenged.");
    }
    const actor = getPlayer(state, pa.actorId);
    if (!actor) return fail("Acting player not found.");

    const claimedRole = pa.claimedRole;
    const needed = pa.claimedRoleCount;
    challenger.stats.challengesMade += 1;
    pa.challengerId = challenger.id;

    emitEvent(
      state,
      events,
      "action_challenged",
      `${challenger.name} challenges ${actor.name}'s ${needed === 2 ? `2 ${claimedRole}s` : claimedRole} claim!`,
      {
        actorId: challenger.id,
        targetId: actor.id,
        role: claimedRole,
        roleCount: needed,
        action: pa.type,
        highlight: "challenge",
      },
    );

    if (hasLiveRoleCount(actor, claimedRole, needed)) {
      emitEvent(
        state,
        events,
        "challenge_failed_proof_revealed",
        `${actor.name} reveals ${needed === 2 ? `2 ${claimedRole}s` : claimedRole}! ${challenger.name}'s challenge fails.`,
        {
          actorId: actor.id,
          targetId: challenger.id,
          role: claimedRole,
          roleCount: needed,
          action: pa.type,
          highlight: "success",
        },
      );

      swapProvenCards(state, actor, claimedRole, needed, rng, events);
      pa.actionChallengeResolved = true;
      pa.passedPlayerIds = [];

      const continuation: PostLossContinuation =
        pa.type === "chori" ||
        pa.type === "vadh" ||
        pa.type === "loot_single" ||
        pa.type === "loot_table"
          ? { kind: "proceed_to_block" }
          : { kind: "resolve_action" };

      triggerInfluenceLoss(
        state,
        challenger.id,
        "failed_action_challenge",
        actor.id,
        continuation,
        rng,
        events,
      );
      return { ok: true, newEvents: events };
    }

    // Bluff caught
    challenger.stats.challengesWon += 1;
    actor.stats.bluffsCaught += 1;
    emitEvent(
      state,
      events,
      "challenge_succeeded_bluff_caught",
      `${actor.name} was bluffing ${needed === 2 ? `2 ${claimedRole}s` : claimedRole}! ${challenger.name}'s challenge succeeds.`,
      {
        actorId: challenger.id,
        targetId: actor.id,
        role: claimedRole,
        roleCount: needed,
        action: pa.type,
        highlight: "challenge",
      },
    );

    // Refund Vadh coins ONLY (MaarKaat 5c and Balidhaan 10c stay in Rajkosh!)
    if (pa.type === "vadh" && pa.coinsEscrowed > 0) {
      const refund = pa.coinsEscrowed;
      pa.coinsEscrowed = 0;
      state.treasury = Math.max(0, state.treasury - refund);
      actor.coins += refund;
      emitEvent(
        state,
        events,
        "coins_transferred",
        `${actor.name} is refunded ${refund} coins from the Rajkosh.`,
        {
          fromId: "treasury",
          toId: actor.id,
          amount: refund,
          highlight: "gold",
        },
      );
    }

    triggerInfluenceLoss(
      state,
      actor.id,
      "failed_action_bluff",
      challenger.id,
      { kind: "end_turn" },
      rng,
      events,
    );
    return { ok: true, newEvents: events };
  }

  if (state.phase === "AWAITING_BLOCK_CHALLENGE") {
    if (!pa.blockerId || !pa.blockRole) {
      return fail("There is no active block to challenge.");
    }
    if (playerId === pa.blockerId) {
      return fail("You cannot challenge your own block.");
    }
    const blocker = getPlayer(state, pa.blockerId);
    if (!blocker) return fail("Blocking player not found.");

    const blockRole = pa.blockRole;
    const needed = pa.blockRoleCount;
    challenger.stats.challengesMade += 1;
    pa.challengerId = challenger.id;

    emitEvent(
      state,
      events,
      "block_challenged",
      `${challenger.name} challenges ${blocker.name}'s ${needed === 2 ? `2 ${blockRole}s` : blockRole} block!`,
      {
        actorId: challenger.id,
        targetId: blocker.id,
        role: blockRole,
        roleCount: needed,
        action: pa.type,
        highlight: "challenge",
      },
    );

    if (hasLiveRoleCount(blocker, blockRole, needed)) {
      emitEvent(
        state,
        events,
        "challenge_failed_proof_revealed",
        `${blocker.name} reveals ${needed === 2 ? `2 ${blockRole}s` : blockRole}! ${challenger.name}'s challenge fails.`,
        {
          actorId: blocker.id,
          targetId: challenger.id,
          role: blockRole,
          roleCount: needed,
          action: pa.type,
          highlight: "success",
        },
      );
      swapProvenCards(state, blocker, blockRole, needed, rng, events);
      triggerInfluenceLoss(
        state,
        challenger.id,
        "failed_block_challenge",
        blocker.id,
        { kind: "finish_block_success" },
        rng,
        events,
      );
      return { ok: true, newEvents: events };
    }

    challenger.stats.challengesWon += 1;
    blocker.stats.bluffsCaught += 1;
    emitEvent(
      state,
      events,
      "challenge_succeeded_bluff_caught",
      `${blocker.name} was bluffing ${needed === 2 ? `2 ${blockRole}s` : blockRole}! The block fails.`,
      {
        actorId: challenger.id,
        targetId: blocker.id,
        role: blockRole,
        roleCount: needed,
        action: pa.type,
        highlight: "challenge",
      },
    );

    const cont: PostLossContinuation = pa.type === "loot_table"
      ? { kind: "loot_table_steal_and_advance", victimId: blocker.id }
      : { kind: "resolve_action" };

    triggerInfluenceLoss(
      state,
      blocker.id,
      "failed_block_bluff",
      challenger.id,
      cont,
      rng,
      events,
    );
    return { ok: true, newEvents: events };
  }

  if (state.phase === "MAARKAAT_CHALLENGE_DECISION") {
    if (playerId !== pa.actorId) {
      return fail("Only the MaarKaat initiator may challenge an absence claim.");
    }
    if (!pa.maarkaatDefenderId || !pa.purgedRole) {
      return fail("No absence claim is pending.");
    }
    const defender = getPlayer(state, pa.maarkaatDefenderId);
    if (!defender || defender.eliminated) {
      pa.queueIndex += 1;
      advanceMaarKaat(state, rng, events);
      return { ok: true, newEvents: events };
    }
    const purgedRole = pa.purgedRole;
    challenger.stats.challengesMade += 1;
    pa.maarkaatDefenderId = null;

    if (countLiveRole(defender, purgedRole) >= 1) {
      // Caught bluffing absence: defender loses purged copy + 1 Influence for caught bluff!
      challenger.stats.challengesWon += 1;
      defender.stats.bluffsCaught += 1;
      emitEvent(
        state,
        events,
        "challenge_succeeded_bluff_caught",
        `${defender.name} lied about not holding ${purgedRole}! They lose ${purgedRole} AND 1 extra Influence!`,
        {
          actorId: challenger.id,
          targetId: defender.id,
          role: purgedRole,
          action: "maarkaat",
          highlight: "challenge",
        },
      );

      // Reveal purged copy first, then 1 more card (instant elimination if at 2)
      const purgeCard = defender.cards.find((c) => !c.revealed && c.role === purgedRole)!;
      applyInfluenceLossToCard(
        state,
        defender,
        purgeCard,
        "maarkaat_purge",
        challenger.id,
        events,
      );
      if (checkAndHandleWinCondition(state, events)) {
        return { ok: true, newEvents: events };
      }
      if (!defender.eliminated) {
        triggerInfluenceLoss(
          state,
          defender.id,
          "maarkaat_bluff_caught",
          challenger.id,
          { kind: "advance_maarkaat" },
          rng,
          events,
        );
      } else {
        pa.queueIndex += 1;
        advanceMaarKaat(state, rng, events);
      }
      return { ok: true, newEvents: events };
    }

    // Wrong challenge -> challenge ladder penalty!
    pa.maarkaatMisses += 1;
    emitEvent(
      state,
      events,
      "challenge_failed_proof_revealed",
      `${defender.name} truthfully holds no ${purgedRole}! ${challenger.name} suffers MaarKaat challenge penalty #${pa.maarkaatMisses}.`,
      {
        actorId: defender.id,
        targetId: challenger.id,
        role: purgedRole,
        action: "maarkaat",
        highlight: "danger",
      },
    );

    if (pa.maarkaatMisses >= 2) {
      // Second miss: lose all remaining Influence immediately
      const remaining = getLiveCards(challenger);
      for (const c of remaining) {
        applyInfluenceLossToCard(
          state,
          challenger,
          c,
          "maarkaat_wrong_challenge",
          defender.id,
          events,
        );
      }
      if (checkAndHandleWinCondition(state, events)) {
        return { ok: true, newEvents: events };
      }
      endTurn(state, events);
      return { ok: true, newEvents: events };
    }

    // First miss: forfeits replacement / loses 1 Influence (clean explicit rule)
    triggerInfluenceLoss(
      state,
      challenger.id,
      "maarkaat_wrong_challenge",
      defender.id,
      { kind: "advance_maarkaat" },
      rng,
      events,
    );
    return { ok: true, newEvents: events };
  }

  return fail("Challenge is not allowed in the current phase.");
}

function handleMaarKaatDiscard(
  state: GameState,
  playerId: string,
  rng: RngFn,
): CommandResult {
  if (state.phase !== "MAARKAAT_RESPONSE" || !state.pendingAction?.purgedRole) {
    return fail("No MaarKaat purge response is active.");
  }
  const pa = state.pendingAction;
  if (pa.queuePlayerIds[pa.queueIndex] !== playerId) {
    return fail("It is not your turn to respond to MaarKaat.");
  }
  const defender = getPlayer(state, playerId);
  if (!defender || defender.eliminated) {
    return fail("Defender is invalid or eliminated.");
  }
  const purgedRole = pa.purgedRole!;
  const card = defender.cards.find((c) => !c.revealed && c.role === purgedRole);
  if (!card) {
    return fail(`You do not hold ${purgedRole} to discard.`);
  }

  const events: GameEvent[] = [];
  emitEvent(
    state,
    events,
    "maarkaat_discard",
    `${defender.name} discards ${purgedRole} to the MaarKaat purge.`,
    {
      actorId: defender.id,
      role: purgedRole,
      action: "maarkaat",
      highlight: "danger",
    },
  );
  applyInfluenceLossToCard(
    state,
    defender,
    card,
    "maarkaat_purge",
    pa.actorId,
    events,
  );
  if (checkAndHandleWinCondition(state, events)) {
    return { ok: true, newEvents: events };
  }
  pa.queueIndex += 1;
  advanceMaarKaat(state, rng, events);
  return { ok: true, newEvents: events };
}

function handleMaarKaatClaimAbsent(
  state: GameState,
  playerId: string,
): CommandResult {
  if (state.phase !== "MAARKAAT_RESPONSE" || !state.pendingAction?.purgedRole) {
    return fail("No MaarKaat purge response is active.");
  }
  const pa = state.pendingAction;
  if (pa.queuePlayerIds[pa.queueIndex] !== playerId) {
    return fail("It is not your turn to respond to MaarKaat.");
  }
  const defender = getPlayer(state, playerId);
  if (!defender || defender.eliminated) {
    return fail("Defender is invalid or eliminated.");
  }
  const purgedRole = pa.purgedRole!;
  const events: GameEvent[] = [];
  defender.stats.roleClaimsMade += 1;
  if (countLiveRole(defender, purgedRole) >= 1) {
    defender.stats.bluffsAttempted += 1;
  }

  pa.maarkaatDefenderId = defender.id;
  state.phase = "MAARKAAT_CHALLENGE_DECISION";
  setResponseDeadline(state);

  emitEvent(
    state,
    events,
    "maarkaat_claim_absent",
    `${defender.name} declares they do NOT hold ${purgedRole}.`,
    {
      actorId: defender.id,
      targetId: pa.actorId,
      role: purgedRole,
      action: "maarkaat",
      highlight: "block",
    },
  );
  return { ok: true, newEvents: events };
}

function handleBalidhaanEscape(
  state: GameState,
  playerId: string,
  rng: RngFn,
): CommandResult {
  if (state.phase !== "BALIDHAAN_ESCAPE" || !state.pendingAction) {
    return fail("No Balidhaan escape window is active.");
  }
  const pa = state.pendingAction;
  if (pa.queuePlayerIds[pa.queueIndex] !== playerId) {
    return fail("It is not your turn to escape Balidhaan.");
  }
  const defender = getPlayer(state, playerId);
  if (!defender || defender.eliminated) {
    return fail("Player is invalid or eliminated.");
  }
  if (defender.coins < BALIDHAAN_ESCAPE_COST) {
    return fail(`Escaping Balidhaan requires ${BALIDHAAN_ESCAPE_COST} coins.`);
  }

  const events: GameEvent[] = [];
  defender.coins -= BALIDHAAN_ESCAPE_COST;
  state.treasury += BALIDHAAN_ESCAPE_COST;
  pa.escapedPlayerIds.push(defender.id);

  emitEvent(
    state,
    events,
    "balidhaan_escape",
    `${defender.name} pays ${BALIDHAAN_ESCAPE_COST} coins to escape Balidhaan!`,
    {
      actorId: defender.id,
      action: "balidhaan",
      amount: BALIDHAAN_ESCAPE_COST,
      highlight: "block",
    },
  );
  emitEvent(
    state,
    events,
    "coins_transferred",
    `${defender.name} pays ${BALIDHAAN_ESCAPE_COST} coins to the Rajkosh.`,
    {
      fromId: defender.id,
      toId: "treasury",
      amount: BALIDHAAN_ESCAPE_COST,
      highlight: "gold",
    },
  );
  pa.queueIndex += 1;
  advanceBalidhaanEscape(state, rng, events);
  return { ok: true, newEvents: events };
}

function handleChooseInfluenceLoss(
  state: GameState,
  playerId: string,
  cardId: string,
  rng: RngFn,
): CommandResult {
  if (state.phase !== "CHOOSING_INFLUENCE_LOSS" || !state.pendingLoss) {
    return fail("No influence loss choice is currently pending.");
  }
  if (state.pendingLoss.playerId !== playerId) {
    return fail("It is not your influence loss to choose.");
  }
  const victim = getPlayer(state, playerId);
  if (!victim || victim.eliminated) {
    return fail("Player is invalid or eliminated.");
  }
  const chosenCard = victim.cards.find((c) => c.id === cardId && !c.revealed);
  if (!chosenCard) {
    return fail("Invalid card selected for influence loss.");
  }
  if (state.pendingLoss.requiredRole && chosenCard.role !== state.pendingLoss.requiredRole) {
    return fail(`You must reveal ${state.pendingLoss.requiredRole}.`);
  }

  const events: GameEvent[] = [];
  const { reason, causedByPlayerId, continuation } = state.pendingLoss;
  state.pendingLoss = null;

  applyInfluenceLossToCard(state, victim, chosenCard, reason, causedByPlayerId, events);
  if (checkAndHandleWinCondition(state, events)) {
    return { ok: true, newEvents: events };
  }
  runContinuation(state, continuation, rng, events);
  return { ok: true, newEvents: events };
}

function handleChooseExchange(
  state: GameState,
  playerId: string,
  keepCardIds: string[],
  rng: RngFn,
): CommandResult {
  if (state.phase !== "CHOOSING_EXCHANGE" || !state.pendingExchange) {
    return fail("No Adal-Badal exchange is currently pending.");
  }
  if (state.pendingExchange.playerId !== playerId) {
    return fail("It is not your exchange to resolve.");
  }
  const actor = getPlayer(state, playerId);
  if (!actor || actor.eliminated) {
    return fail("Player is invalid or eliminated.");
  }
  const { drawnCards, keepCount } = state.pendingExchange;
  if (!Array.isArray(keepCardIds) || keepCardIds.length !== keepCount) {
    return fail(`You must choose exactly ${keepCount} card${keepCount === 1 ? "" : "s"} to keep.`);
  }
  const uniqueKeepIds = new Set(keepCardIds);
  if (uniqueKeepIds.size !== keepCardIds.length) {
    return fail("Duplicate card IDs are not allowed in exchange selection.");
  }

  const liveCards = getLiveCards(actor);
  const pool: InfluenceCard[] = [...liveCards, ...drawnCards];
  const poolById = new Map<string, InfluenceCard>(pool.map((c) => [c.id, c]));
  for (const id of keepCardIds) {
    if (!poolById.has(id)) {
      return fail(`Card ${id} is not available in this exchange.`);
    }
  }

  const keptCards = keepCardIds.map((id) => {
    const card = poolById.get(id)!;
    card.revealed = false;
    return card;
  });
  const returnedCards = pool.filter((c) => !uniqueKeepIds.has(c.id));

  let keepIdx = 0;
  actor.cards = actor.cards.map((c) => (c.revealed ? c : keptCards[keepIdx++]));
  for (const card of returnedCards) {
    card.revealed = false;
    state.courtDeck.push(card);
  }
  shuffleInPlace(state.courtDeck, rng);
  state.pendingExchange = null;

  const events: GameEvent[] = [];
  emitEvent(
    state,
    events,
    "exchange_completed",
    `${actor.name} returns ${returnedCards.length} card${returnedCards.length === 1 ? "" : "s"} to the Darbar Deck and shuffles.`,
    {
      actorId: actor.id,
      role: "Jasoos",
      amount: returnedCards.length,
      highlight: "neutral",
    },
  );
  emitEvent(
    state,
    events,
    "action_resolved",
    `${actor.name}'s Adal-Badal is complete.`,
    {
      actorId: actor.id,
      action: "adal_badal",
      role: "Jasoos",
      highlight: "success",
    },
  );
  endTurn(state, events);
  return { ok: true, newEvents: events };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function createGame(
  config: MatchConfig,
  rng: RngFn = Math.random,
): GameState {
  if (
    !config ||
    !Array.isArray(config.seats) ||
    config.seats.length < MIN_PLAYERS ||
    config.seats.length > MAX_PLAYERS
  ) {
    throw new Error(
      `Darbar requires between ${MIN_PLAYERS} and ${MAX_PLAYERS} seats (received ${config?.seats?.length ?? 0}).`,
    );
  }

  const clonedConfig = cloneConfig(config);
  const playerCount = clonedConfig.seats.length;
  const hasVetal = playerCount >= VETAL_MIN_PLAYERS;
  const usedSeatIndices = new Set<number>();

  const players: PlayerState[] = clonedConfig.seats.map((seat, idx) => {
    const seatIndex = usedSeatIndices.has(seat.seatIndex) ? idx : seat.seatIndex;
    usedSeatIndices.add(seatIndex);
    return {
      id: `p-${seatIndex}`,
      seatIndex,
      name: seat.name,
      kind: seat.kind,
      botDifficulty: seat.kind === "bot" ? seat.botDifficulty : undefined,
      avatarId: seat.avatarId,
      accountId: seat.kind === "human" ? (seat.accountId ?? null) : null,
      accountUsername: seat.kind === "human" ? (seat.accountUsername ?? null) : null,
      coins: STARTING_COINS,
      cards: [],
      eliminated: false,
      connected: seat.kind === "bot" ? true : seat.connected,
      stats: createEmptyStats(),
    };
  });

  const totalStartingCoins = players.reduce((sum, p) => sum + p.coins, 0);
  const treasury = STARTING_TREASURY - totalStartingCoins;
  const fullDeck = buildFullDeck(playerCount);
  shuffleInPlace(fullDeck, rng);
  for (const player of players) {
    player.cards = fullDeck.splice(0, STARTING_CARDS);
  }

  const state: GameState = {
    matchId: crypto.randomUUID(),
    config: clonedConfig,
    phase: "AWAITING_ACTION",
    turnNumber: 1,
    currentTurnPlayerId: players[0].id,
    players,
    courtDeck: fullDeck,
    treasury,
    hasVetal,
    pendingAction: null,
    pendingLoss: null,
    pendingExchange: null,
    winnerId: null,
    winReason: null,
    events: [],
    nextEventSeq: 1,
    phaseDeadlineMs: null,
  };

  const initEvents: GameEvent[] = [];
  emitEvent(
    state,
    initEvents,
    "game_started",
    `A ${playerCount}-player match of Darbar begins (${hasVetal ? "21-card deck with Vetal" : "20-card deck, Vetal omitted"}).`,
    { highlight: "gold" },
  );
  emitEvent(
    state,
    initEvents,
    "turn_started",
    `Turn 1: ${players[0].name}'s turn.`,
    { actorId: players[0].id, highlight: "neutral" },
  );

  return state;
}

export function applyCommand(
  state: GameState,
  command: GameCommand,
  rng: RngFn = Math.random,
): CommandResult {
  if (state.phase === "LOBBY" || state.phase === "GAME_OVER") {
    return fail(`Game is not active (phase: ${state.phase}).`);
  }
  const player = getPlayer(state, command.playerId);
  if (!player) {
    return fail(`Unknown player: ${command.playerId}.`);
  }
  if (player.eliminated) {
    return fail("Eliminated players cannot perform commands.");
  }

  switch (command.type) {
    case "declare_action":
      return handleDeclareAction(
        state,
        command.playerId,
        command.action,
        command.targetId,
        command.purgedRole,
        rng,
      );
    case "pass":
      return handlePass(state, command.playerId, rng);
    case "block":
      return handleBlock(state, command.playerId, command.role);
    case "challenge":
      return handleChallenge(state, command.playerId, rng);
    case "maarkaat_discard":
      return handleMaarKaatDiscard(state, command.playerId, rng);
    case "maarkaat_claim_absent":
      return handleMaarKaatClaimAbsent(state, command.playerId);
    case "balidhaan_escape":
      return handleBalidhaanEscape(state, command.playerId, rng);
    case "choose_influence_loss":
      return handleChooseInfluenceLoss(state, command.playerId, command.cardId, rng);
    case "choose_exchange":
      return handleChooseExchange(state, command.playerId, command.keepCardIds, rng);
    default: {
      const _exhaustive: never = command;
      return fail(`Unsupported command: ${String(_exhaustive)}.`);
    }
  }
}

export function handlePhaseTimeout(
  state: GameState,
  rng: RngFn = Math.random,
): CommandResult {
  const initialPhase = state.phase;
  const remaining = getPendingResponderIds(state);
  const allNewEvents: GameEvent[] = [];

  if (
    initialPhase !== "AWAITING_ACTION_RESPONSE" &&
    initialPhase !== "AWAITING_BLOCK" &&
    initialPhase !== "AWAITING_BLOCK_CHALLENGE" &&
    initialPhase !== "LOOT_TABLE_RESPONSE" &&
    initialPhase !== "MAARKAAT_RESPONSE" &&
    initialPhase !== "MAARKAAT_CHALLENGE_DECISION" &&
    initialPhase !== "BALIDHAAN_ESCAPE"
  ) {
    return fail("Current phase does not support response timeout.");
  }

  for (const responderId of remaining) {
    if (state.phase !== initialPhase) break;
    const cmd: GameCommand = initialPhase === "MAARKAAT_RESPONSE"
      ? { type: "maarkaat_claim_absent", playerId: responderId }
      : { type: "pass", playerId: responderId };
    const res = applyCommand(state, cmd, rng);
    if (res.ok) allNewEvents.push(...res.newEvents);
  }

  return { ok: true, newEvents: allNewEvents };
}

export function getPendingResponderIds(state: GameState): string[] {
  const pa = state.pendingAction;
  switch (state.phase) {
    case "LOBBY":
    case "GAME_OVER":
      return [];
    case "AWAITING_ACTION": {
      const current = getPlayer(state, state.currentTurnPlayerId);
      return current && !current.eliminated ? [current.id] : [];
    }
    case "AWAITING_ACTION_RESPONSE": {
      if (!pa) return [];
      return state.players
        .filter((p) => !p.eliminated && p.id !== pa.actorId && !pa.passedPlayerIds.includes(p.id))
        .map((p) => p.id);
    }
    case "AWAITING_BLOCK": {
      if (!pa) return [];
      return getEligibleBlockerIds(state).filter((id) => !pa.passedPlayerIds.includes(id));
    }
    case "AWAITING_BLOCK_CHALLENGE": {
      if (!pa || !pa.blockerId) return [];
      return state.players
        .filter(
          (p) => !p.eliminated && p.id !== pa.blockerId && !pa.blockPassedPlayerIds.includes(p.id),
        )
        .map((p) => p.id);
    }
    case "LOOT_TABLE_RESPONSE":
    case "MAARKAAT_RESPONSE":
    case "BALIDHAAN_ESCAPE": {
      if (!pa) return [];
      const currentId = pa.queuePlayerIds[pa.queueIndex];
      const p = currentId ? getPlayer(state, currentId) : undefined;
      return p && !p.eliminated ? [p.id] : [];
    }
    case "MAARKAAT_CHALLENGE_DECISION": {
      if (!pa) return [];
      const actor = getPlayer(state, pa.actorId);
      return actor && !actor.eliminated ? [actor.id] : [];
    }
    case "CHOOSING_INFLUENCE_LOSS":
      return state.pendingLoss ? [state.pendingLoss.playerId] : [];
    case "CHOOSING_EXCHANGE":
      return state.pendingExchange ? [state.pendingExchange.playerId] : [];
  }
}

export function getRevealedRoleCounts(state: GameState): Record<Role, number> {
  const counts = emptyRoleCounts();
  for (const player of state.players) {
    for (const card of player.cards) {
      if (card.revealed) {
        counts[card.role] += 1;
      }
    }
  }
  return counts;
}

export function getLegalMoves(
  state: GameState,
  playerId: string | null,
): LegalMoves {
  const empty: LegalMoves = {
    canDeclareAction: false,
    allowedActions: [],
    validTargetIdsByAction: {},
    allowedPurgeRoles: [],
    mustHathyaOrBalidhaan: false,
    canChallenge: false,
    canBlockWithRoles: [],
    blockRequiresPair: false,
    canPass: false,
    canChooseInfluenceLoss: false,
    canChooseExchange: false,
    canMaarKaatDiscard: false,
    canMaarKaatClaimAbsent: false,
    canBalidhaanEscape: false,
    ownedLiveRoles: [],
    ownedLiveRoleCounts: emptyRoleCounts(),
  };

  if (!playerId) return empty;
  const player = getPlayer(state, playerId);
  if (!player || player.eliminated) return empty;

  const ownedLiveRoleCounts = emptyRoleCounts();
  for (const c of getLiveCards(player)) {
    ownedLiveRoleCounts[c.role] += 1;
  }
  const ownedLiveRoles = [...new Set(getLiveCards(player).map((c) => c.role))];
  const moves: LegalMoves = {
    ...empty,
    ownedLiveRoles,
    ownedLiveRoleCounts,
  };
  const activeRoles = getActiveRoles(state.players.length);

  switch (state.phase) {
    case "AWAITING_ACTION": {
      if (state.currentTurnPlayerId !== player.id) return moves;
      const aliveOpponents = state.players
        .filter((p) => !p.eliminated && p.id !== player.id)
        .map((p) => p.id);
      const mustMandatory = player.coins >= MANDATORY_ACTION_COINS;

      moves.canDeclareAction = true;
      moves.mustHathyaOrBalidhaan = mustMandatory;

      if (mustMandatory) {
        if (aliveOpponents.length > 0) {
          moves.allowedActions.push("hathya");
          moves.validTargetIdsByAction.hathya = [...aliveOpponents];
        }
        if (state.hasVetal) {
          moves.allowedActions.push("balidhaan");
        }
        return moves;
      }

      for (const action of ACTION_ORDER) {
        const def = ACTION_DEFS[action];
        if (def.requiresVetal && !state.hasVetal) continue;
        if (player.coins < def.cost) continue;
        if (def.requiresTwoInfluence && getLiveCards(player).length < 2) continue;
        if (def.requiresTarget && aliveOpponents.length === 0) continue;
        moves.allowedActions.push(action);
        if (def.requiresTarget) {
          moves.validTargetIdsByAction[action] = [...aliveOpponents];
        }
        if (def.requiresPurgedRole) {
          moves.allowedPurgeRoles = [...activeRoles];
        }
      }
      return moves;
    }

    case "AWAITING_ACTION_RESPONSE": {
      const pa = state.pendingAction;
      if (!pa || player.id === pa.actorId) return moves;
      moves.canChallenge = pa.claimedRole !== null;
      moves.canPass = !pa.passedPlayerIds.includes(player.id);
      if ((pa.type === "chori" || pa.type === "vadh") && pa.targetId === player.id) {
        moves.canBlockWithRoles = [...ACTION_DEFS[pa.type].blockingRoles];
      } else if (
        pa.type === "loot_single" &&
        pa.targetId === player.id &&
        getLiveCards(player).length >= 2
      ) {
        moves.canBlockWithRoles = [...activeRoles];
        moves.blockRequiresPair = true;
      }
      return moves;
    }

    case "AWAITING_BLOCK": {
      const pa = state.pendingAction;
      if (!pa) return moves;
      const eligible = getEligibleBlockerIds(state);
      if (!eligible.includes(player.id)) return moves;
      moves.canPass = !pa.passedPlayerIds.includes(player.id);
      if (pa.type === "loot_single") {
        moves.canBlockWithRoles = [...activeRoles];
        moves.blockRequiresPair = true;
      } else {
        moves.canBlockWithRoles = [...ACTION_DEFS[pa.type].blockingRoles];
      }
      return moves;
    }

    case "LOOT_TABLE_RESPONSE": {
      const pa = state.pendingAction;
      if (!pa || pa.queuePlayerIds[pa.queueIndex] !== player.id) return moves;
      moves.canPass = true;
      if (getLiveCards(player).length >= 2) {
        moves.canBlockWithRoles = [...activeRoles];
        moves.blockRequiresPair = true;
      }
      return moves;
    }

    case "AWAITING_BLOCK_CHALLENGE": {
      const pa = state.pendingAction;
      if (!pa || !pa.blockerId || player.id === pa.blockerId) return moves;
      moves.canChallenge = true;
      moves.canPass = !pa.blockPassedPlayerIds.includes(player.id);
      return moves;
    }

    case "MAARKAAT_RESPONSE": {
      const pa = state.pendingAction;
      if (!pa || !pa.purgedRole || pa.queuePlayerIds[pa.queueIndex] !== player.id) {
        return moves;
      }
      moves.canMaarKaatClaimAbsent = true;
      moves.canMaarKaatDiscard = ownedLiveRoleCounts[pa.purgedRole] >= 1;
      return moves;
    }

    case "MAARKAAT_CHALLENGE_DECISION": {
      const pa = state.pendingAction;
      if (!pa || pa.actorId !== player.id) return moves;
      moves.canChallenge = true;
      moves.canPass = true;
      return moves;
    }

    case "BALIDHAAN_ESCAPE": {
      const pa = state.pendingAction;
      if (!pa || pa.queuePlayerIds[pa.queueIndex] !== player.id) return moves;
      moves.canPass = true;
      moves.canBalidhaanEscape = player.coins >= BALIDHAAN_ESCAPE_COST;
      return moves;
    }

    case "CHOOSING_INFLUENCE_LOSS": {
      moves.canChooseInfluenceLoss = state.pendingLoss?.playerId === player.id;
      return moves;
    }

    case "CHOOSING_EXCHANGE": {
      moves.canChooseExchange = state.pendingExchange?.playerId === player.id;
      return moves;
    }

    case "LOBBY":
    case "GAME_OVER":
      return moves;
  }
}

export function sanitizeGameState(
  state: GameState,
  viewerPlayerId: string | null,
  revealAll = false,
): PublicGameState {
  const players: PublicPlayerState[] = state.players.map((player) => ({
    id: player.id,
    seatIndex: player.seatIndex,
    name: player.name,
    kind: player.kind,
    botDifficulty: player.botDifficulty,
    avatarId: player.avatarId,
    accountId: player.accountId ?? null,
    accountUsername: player.accountUsername ?? null,
    coins: player.coins,
    cards: player.cards.map((card) => {
      const visible =
        revealAll ||
        card.revealed ||
        (viewerPlayerId !== null && player.id === viewerPlayerId);
      return {
        id: card.id,
        role: visible ? card.role : null,
        revealed: card.revealed,
      };
    }),
    liveCardCount: getLiveCards(player).length,
    eliminated: player.eliminated,
    connected: player.connected,
    stats: {
      ...player.stats,
      rolesClaimed: { ...player.stats.rolesClaimed },
    },
  }));

  const pendingAction: PendingAction | null = state.pendingAction
    ? {
        ...state.pendingAction,
        passedPlayerIds: [...state.pendingAction.passedPlayerIds],
        blockPassedPlayerIds: [...state.pendingAction.blockPassedPlayerIds],
        queuePlayerIds: [...state.pendingAction.queuePlayerIds],
        escapedPlayerIds: [...state.pendingAction.escapedPlayerIds],
      }
    : null;

  const pendingLoss = state.pendingLoss
    ? {
        playerId: state.pendingLoss.playerId,
        reason: state.pendingLoss.reason,
        causedByPlayerId: state.pendingLoss.causedByPlayerId,
        requiredRole: state.pendingLoss.requiredRole,
      }
    : null;

  let pendingExchange: PublicGameState["pendingExchange"] = null;
  if (state.pendingExchange) {
    const canSeeOptions =
      revealAll ||
      (viewerPlayerId !== null && viewerPlayerId === state.pendingExchange.playerId);
    const exchangePlayer = getPlayer(state, state.pendingExchange.playerId);
    const options =
      canSeeOptions && exchangePlayer
        ? [
            ...getLiveCards(exchangePlayer).map((c) => ({ ...c })),
            ...state.pendingExchange.drawnCards.map((c) => ({ ...c })),
          ]
        : null;
    pendingExchange = {
      playerId: state.pendingExchange.playerId,
      keepCount: state.pendingExchange.keepCount,
      options,
    };
  }

  return {
    matchId: state.matchId,
    config: cloneConfig(state.config),
    phase: state.phase,
    turnNumber: state.turnNumber,
    currentTurnPlayerId: state.currentTurnPlayerId,
    viewerPlayerId,
    revealAll: Boolean(revealAll),
    players,
    courtDeckCount: state.courtDeck.length,
    treasury: state.treasury,
    hasVetal: state.hasVetal,
    pendingAction,
    pendingLoss,
    pendingExchange,
    winnerId: state.winnerId,
    winReason: state.winReason,
    events: state.events.map((e) => ({ ...e })),
    phaseDeadlineMs: state.phaseDeadlineMs,
    legalMoves: getLegalMoves(state, viewerPlayerId),
    revealedRoleCounts: getRevealedRoleCounts(state),
    roleDeckCounts: getRoleDeckCounts(state.players.length),
  };
}
