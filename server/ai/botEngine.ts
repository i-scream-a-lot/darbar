import {
  ACTION_DEFS,
  BALIDHAAN_ESCAPE_COST,
  HATHYA_COST,
  VADH_COST,
  getActiveRoles,
} from "../constants.ts";
import type {
  ActionType,
  BotDifficulty,
  BotThoughtTelemetry,
  GameCommand,
  GameEvent,
  PublicGameState,
  PublicPlayerState,
  Role,
} from "../types.ts";
import { BeliefTracker } from "./beliefTracker.ts";

export interface BotDecision {
  command: GameCommand;
  telemetry: BotThoughtTelemetry;
}

const ROLE_VALUE: Record<Role, number> = {
  Tahsildar: 5.2,
  Yuvaraj: 5.0,
  Mantri: 4.8,
  Senapati: 4.5,
  Vetal: 4.9,
  Jasoos: 4.0,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pickRandom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
}

function countRole(roles: Role[], target: Role): number {
  let n = 0;
  for (const r of roles) if (r === target) n += 1;
  return n;
}

export class BotBrainManager {
  private matchId: string;
  private tracker: BeliefTracker;
  private lastBeliefs: Map<string, Record<string, Record<Role, number>>> = new Map();

  constructor(matchId: string) {
    this.matchId = matchId;
    this.tracker = new BeliefTracker(matchId);
  }

  reset(matchId: string): void {
    this.matchId = matchId;
    this.tracker.reset(matchId);
    this.lastBeliefs.clear();
  }

  observeEvents(state: PublicGameState, newEvents: GameEvent[]): void {
    if (state.matchId !== this.matchId) this.reset(state.matchId);
    this.tracker.observeEvents(state, newEvents);
  }

  getBeliefs(botId: string): Record<string, Record<Role, number>> | undefined {
    return this.lastBeliefs.get(botId);
  }

  decide(
    state: PublicGameState,
    botId: string,
    difficulty: BotDifficulty,
    rng: () => number = Math.random,
  ): BotDecision | null {
    if (state.matchId !== this.matchId) this.reset(state.matchId);
    this.tracker.syncFromPublicState(state);

    const bot = state.players.find((p) => p.id === botId);
    if (!bot || bot.eliminated || state.phase === "LOBBY" || state.phase === "GAME_OVER") {
      return null;
    }

    const beliefs = this.tracker.getBeliefMatrix(state, botId);
    this.lastBeliefs.set(botId, beliefs);
    const roleBeliefs = difficulty === "easy" ? undefined : beliefs;
    const liveRoles = bot.cards
      .filter((c) => !c.revealed && c.role !== null)
      .map((c) => c.role as Role);

    switch (state.phase) {
      case "AWAITING_ACTION":
        return this.decideAction(state, bot, liveRoles, difficulty, roleBeliefs, rng);
      case "AWAITING_ACTION_RESPONSE":
      case "AWAITING_BLOCK":
        return this.decideActionResponse(state, bot, liveRoles, difficulty, roleBeliefs, rng);
      case "LOOT_TABLE_RESPONSE":
        return this.decideLootTableResponse(state, bot, liveRoles, difficulty, roleBeliefs, rng);
      case "AWAITING_BLOCK_CHALLENGE":
        return this.decideBlockChallenge(state, bot, difficulty, roleBeliefs, rng);
      case "MAARKAAT_RESPONSE":
        return this.decideMaarKaatResponse(state, bot, liveRoles, difficulty, roleBeliefs, rng);
      case "MAARKAAT_CHALLENGE_DECISION":
        return this.decideMaarKaatChallenge(state, bot, difficulty, roleBeliefs, rng);
      case "BALIDHAAN_ESCAPE":
        return this.decideBalidhaanEscape(state, bot, difficulty, roleBeliefs, rng);
      case "CHOOSING_INFLUENCE_LOSS":
        return this.decideInfluenceLoss(state, bot, difficulty, roleBeliefs, rng);
      case "CHOOSING_EXCHANGE":
        return this.decideExchange(state, bot, difficulty, roleBeliefs, rng);
      default:
        return null;
    }
  }

  private wrap(
    bot: PublicPlayerState,
    difficulty: BotDifficulty,
    command: GameCommand,
    decision: string,
    reasoning: string,
    confidence: number,
    roleBeliefs?: Record<string, Record<Role, number>>,
  ): BotDecision {
    return {
      command,
      telemetry: {
        botId: bot.id,
        botName: bot.name,
        difficulty,
        decision,
        reasoning,
        confidence: Math.round(clamp(confidence, 0.05, 1) * 100) / 100,
        ...(roleBeliefs ? { roleBeliefs } : {}),
        timestamp: Date.now(),
      },
    };
  }

  private pickThreatTarget(opponents: PublicPlayerState[], easy: boolean, rng: () => number): PublicPlayerState {
    if (easy) return pickRandom(opponents, rng);
    return [...opponents].sort((a, b) => {
      const scoreA = a.liveCardCount * 10 + a.coins * 1.4;
      const scoreB = b.liveCardCount * 10 + b.coins * 1.4;
      return scoreB - scoreA;
    })[0];
  }

  private decideAction(
    state: PublicGameState,
    bot: PublicPlayerState,
    liveRoles: Role[],
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    rng: () => number,
  ): BotDecision | null {
    const legal = state.legalMoves;
    if (!legal.canDeclareAction || legal.allowedActions.length === 0) return null;

    const allowed = new Set<ActionType>(legal.allowedActions);
    const opponents = this.tracker.getAliveOpponents(state, bot.id);
    const unseen = this.tracker.getUnseenCounts(state, bot.id);
    const target = this.pickThreatTarget(opponents, difficulty === "easy", rng);
    const richTargets = opponents.filter((o) => o.coins > 0);
    const richest = richTargets.length > 0
      ? [...richTargets].sort((a, b) => b.coins - a.coins)[0]
      : null;

    // Mandatory 10+ coins rule: Hathya or Balidhaan
    if (legal.mustHathyaOrBalidhaan) {
      if (allowed.has("balidhaan") && state.hasVetal) {
        const ownsVetal = liveRoles.includes("Vetal");
        const aliveAllOne = state.players.filter((p) => !p.eliminated).every((p) => p.liveCardCount === 1);
        const poorOthers = opponents.every((o) => o.coins < BALIDHAAN_ESCAPE_COST);
        if (ownsVetal && (aliveAllOne && poorOthers)) {
          return this.wrap(
            bot,
            difficulty,
            { type: "declare_action", playerId: bot.id, action: "balidhaan" },
            "Balidhaan (Anti-Draw)",
            "Forced 10+ action: anti-draw win conditions met with Vetal!",
            0.96,
            roleBeliefs,
          );
        }
        if (ownsVetal && difficulty !== "easy" && rng() < 0.25) {
          return this.wrap(
            bot,
            difficulty,
            { type: "declare_action", playerId: bot.id, action: "balidhaan" },
            "Balidhaan",
            "Mandatory 10+ action: unleashing Vetal's Balidhaan.",
            0.78,
            roleBeliefs,
          );
        }
      }
      return this.wrap(
        bot,
        difficulty,
        { type: "declare_action", playerId: bot.id, action: "hathya", targetId: target.id },
        `Hathya ${target.name}`,
        `Mandatory 10+ action: launching Hathya (8c) on ${target.name}.`,
        0.95,
        roleBeliefs,
      );
    }

    // Voluntary Hathya at 8-9 coins (always for Interm/Expert, often for Easy)
    if (allowed.has("hathya") && bot.coins >= HATHYA_COST) {
      const chance = difficulty === "easy" ? 0.65 : 1.0;
      if (rng() < chance) {
        return this.wrap(
          bot,
          difficulty,
          { type: "declare_action", playerId: bot.id, action: "hathya", targetId: target.id },
          `Hathya ${target.name}`,
          `Spending 8 coins to eliminate an Influence from ${target.name}.`,
          0.9,
          roleBeliefs,
        );
      }
    }

    const owns = (r: Role) => countRole(liveRoles, r);
    const activeRoles = getActiveRoles(state.players.length);

    // Truthful strong options first
    const candidates: Array<{ cmd: GameCommand; label: string; reason: string; score: number }> = [];

    if (allowed.has("kamaai")) {
      candidates.push({
        cmd: { type: "declare_action", playerId: bot.id, action: "kamaai" },
        label: "Kamaai",
        reason: "Safe +1 coin from the Rajkosh.",
        score: 2.0,
      });
    }
    if (allowed.has("qarz")) {
      const maxTahsildar = Math.max(
        0,
        ...opponents.map((o) => this.tracker.estimateHoldsRole(state, bot.id, o.id, "Tahsildar")),
      );
      candidates.push({
        cmd: { type: "declare_action", playerId: bot.id, action: "qarz" },
        label: "Qarz",
        reason: `Requesting +2 coins (max Tahsildar risk ${Math.round(maxTahsildar * 100)}%).`,
        score: difficulty === "easy" ? 3.5 : 4.2 - maxTahsildar * 3.1,
      });
    }
    if (allowed.has("tax")) {
      if (owns("Tahsildar") >= 1) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "tax" },
          label: "Tax (Tahsildar)",
          reason: "Truthful Tahsildar Tax (+3 coins).",
          score: 6.0,
        });
      } else if (unseen.Tahsildar >= 1 && (difficulty === "easy" ? rng() < 0.1 : rng() < (difficulty === "expert" ? 0.34 : 0.25))) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "tax" },
          label: "Tax (Bluff)",
          reason: `Bluffing Tahsildar (${unseen.Tahsildar} unseen copies).`,
          score: 5.5,
        });
      }
    }
    if (allowed.has("chori") && richest) {
      const amt = Math.min(2, richest.coins);
      if (owns("Mantri") >= 1 && amt >= 1) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "chori", targetId: richest.id },
          label: `Chori ${richest.name}`,
          reason: `Truthful Mantri steal (${amt}c) from ${richest.name}.`,
          score: amt >= 2 ? 5.6 : 3.2,
        });
      } else if (
        difficulty !== "easy" &&
        owns("Mantri") === 0 &&
        unseen.Mantri >= 1 &&
        amt >= 2 &&
        rng() < 0.18
      ) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "chori", targetId: richest.id },
          label: `Chori ${richest.name} (Bluff)`,
          reason: `Bluffing Mantri to steal ${amt}c from ${richest.name}.`,
          score: 4.8,
        });
      }
    }
    if (allowed.has("loot_single") && richest && richest.coins >= 3) {
      if (owns("Mantri") >= 2) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "loot_single", targetId: richest.id },
          label: `Loot Single ${richest.name}`,
          reason: `Holding 2 Mantris! Stealing 3c from ${richest.name}.`,
          score: 6.8,
        });
      } else if (difficulty === "expert" && unseen.Mantri >= 2 && rng() < 0.06) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "loot_single", targetId: richest.id },
          label: `Loot Single ${richest.name} (Bluff)`,
          reason: "High-risk double-Mantri bluff against rich leader.",
          score: 4.6,
        });
      }
    }
    if (allowed.has("loot_table") && richTargets.length >= 2) {
      const potential = richTargets.length;
      if (owns("Mantri") >= 2) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "loot_table" },
          label: "Loot (Table)",
          reason: `Holding 2 Mantris! Raiding 1c from ${potential} players.`,
          score: 4.0 + potential * 1.15,
        });
      } else if (difficulty === "expert" && unseen.Mantri >= 2 && potential >= 3 && rng() < 0.08) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "loot_table" },
          label: "Loot (Table Bluff)",
          reason: `Aggressive 2-Mantri Table Loot bluff for up to ${potential}c.`,
          score: 4.7,
        });
      }
    }
    if (allowed.has("vadh") && bot.coins >= VADH_COST) {
      const pYuvaraj = this.tracker.estimateHoldsRole(state, bot.id, target.id, "Yuvaraj");
      if (owns("Senapati") >= 1) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "vadh", targetId: target.id },
          label: `Vadh ${target.name}`,
          reason: `Truthful Senapati Vadh on ${target.name} (Yuvaraj risk ${Math.round(pYuvaraj * 100)}%).`,
          score: 6.4 - pYuvaraj * 2.2,
        });
      } else if (difficulty !== "easy" && unseen.Senapati >= 1 && target.liveCardCount === 1 && rng() < 0.16) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "vadh", targetId: target.id },
          label: `Vadh ${target.name} (Bluff)`,
          reason: `Opportunistic Vadh bluff to finish ${target.name}.`,
          score: 4.9,
        });
      }
    }
    if (allowed.has("adal_badal") && owns("Jasoos") >= 1) {
      const weakHand = liveRoles.every((r) => r === "Jasoos" || r === "Yuvaraj");
      candidates.push({
        cmd: { type: "declare_action", playerId: bot.id, action: "adal_badal" },
        label: "Adal-Badal",
        reason: "Refreshing hand with Jasoos.",
        score: weakHand ? 5.1 : 3.4,
      });
    }
    if (allowed.has("maarkaat") && state.hasVetal) {
      // Pick the role most likely held by opponents (and not held twice by bot)
      const purgeCandidates = activeRoles.filter((r) => r !== "Vetal");
      const bestRole = [...purgeCandidates].sort((a, b) => {
        const expA = opponents.reduce((s, o) => s + this.tracker.estimateHoldsRole(state, bot.id, o.id, a), 0);
        const expB = opponents.reduce((s, o) => s + this.tracker.estimateHoldsRole(state, bot.id, o.id, b), 0);
        return expB - expA;
      })[0];
      if (owns("Vetal") >= 1) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "maarkaat", purgedRole: bestRole },
          label: `MaarKaat (${bestRole})`,
          reason: `Unleashing Vetal's purge targeting ${bestRole}.`,
          score: difficulty === "easy" ? 5.2 : 6.7,
        });
      } else if (difficulty === "easy" && rng() < 0.06) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "maarkaat", purgedRole: pickRandom(purgeCandidates, rng) },
          label: "MaarKaat (Bluff)",
          reason: "Reckless Vetal bluff!",
          score: 5.0,
        });
      }
    }

    if (candidates.length === 0) {
      return this.wrap(
        bot,
        difficulty,
        { type: "declare_action", playerId: bot.id, action: legal.allowedActions[0] },
        ACTION_DEFS[legal.allowedActions[0]].label,
        "Fallback legal action.",
        0.5,
        roleBeliefs,
      );
    }

    // Small noise so bots don't play identically
    const scored = candidates.map((c) => ({
      ...c,
      score: c.score + (difficulty === "easy" ? rng() * 3.0 : rng() * 0.7),
    }));
    scored.sort((a, b) => b.score - a.score);
    const chosen = scored[0];

    return this.wrap(bot, difficulty, chosen.cmd, chosen.label, chosen.reason, 0.76, roleBeliefs);
  }

  private decideActionResponse(
    state: PublicGameState,
    bot: PublicPlayerState,
    liveRoles: Role[],
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    rng: () => number,
  ): BotDecision | null {
    const legal = state.legalMoves;
    const pa = state.pendingAction;
    if (!pa) return null;

    // 1. Challenge impossible claims (0 unseen copies, or 2-card claim with <2 unseen!)
    if (legal.canChallenge && pa.claimedRole) {
      const copies = this.tracker.getRemainingCopies(state, bot.id, pa.claimedRole);
      const impossible = copies < pa.claimedRoleCount;
      if (impossible && difficulty !== "easy") {
        return this.wrap(
          bot,
          difficulty,
          { type: "challenge", playerId: bot.id },
          `Challenge ${pa.claimedRole}`,
          `Mathematically impossible: only ${copies} unseen ${pa.claimedRole}(s), need ${pa.claimedRoleCount}!`,
          0.99,
          roleBeliefs,
        );
      }

      // Pair claim (Loot 2 Mantris) is almost always a bluff in a 20/21-card deck!
      if (pa.claimedRoleCount === 2 && difficulty !== "easy") {
        const pPair = this.tracker.estimateHoldsPair(state, bot.id, pa.actorId, pa.claimedRole);
        const challengeChance = difficulty === "expert" ? (1 - pPair) * 0.78 : (1 - pPair) * 0.55;
        if (rng() < challengeChance) {
          return this.wrap(
            bot,
            difficulty,
            { type: "challenge", playerId: bot.id },
            `Challenge 2 ${pa.claimedRole}s`,
            `Pair odds only ${Math.round(pPair * 100)}% — calling the bluff!`,
            0.85,
            roleBeliefs,
          );
        }
      }

      // Singular Vetal claim (1 copy only) is high-reward to challenge when unseen
      if (pa.claimedRole === "Vetal" && difficulty !== "easy") {
        const pVetal = this.tracker.estimateHoldsRole(state, bot.id, pa.actorId, "Vetal");
        const thresh = difficulty === "expert" ? 0.58 : 0.35;
        if (rng() < clamp((1 - pVetal) * thresh, 0.05, 0.65)) {
          return this.wrap(
            bot,
            difficulty,
            { type: "challenge", playerId: bot.id },
            "Challenge Vetal",
            `Only 1 Vetal in the deck (est. ${Math.round(pVetal * 100)}%) — challenging.`,
            0.78,
            roleBeliefs,
          );
        }
      }
    }

    // 2. Truthful blocks
    if (legal.canBlockWithRoles.length > 0) {
      if (legal.blockRequiresPair) {
        const pairRole = legal.canBlockWithRoles.find((r) => countRole(liveRoles, r) >= 2);
        if (pairRole) {
          return this.wrap(
            bot,
            difficulty,
            { type: "block", playerId: bot.id, role: pairRole },
            `Block (2 ${pairRole}s)`,
            `Blocking Loot truthfully with my pair of ${pairRole}s!`,
            0.94,
            roleBeliefs,
          );
        }
      } else {
        const ownedBlock = legal.canBlockWithRoles.find((r) => liveRoles.includes(r));
        if (ownedBlock) {
          return this.wrap(
            bot,
            difficulty,
            { type: "block", playerId: bot.id, role: ownedBlock },
            `Block (${ownedBlock})`,
            `Blocking ${ACTION_DEFS[pa.type].label} truthfully with ${ownedBlock}.`,
            0.92,
            roleBeliefs,
          );
        }
        // Last-life desperate Yuvaraj bluff against Vadh
        if (
          pa.type === "vadh" &&
          pa.targetId === bot.id &&
          bot.liveCardCount === 1 &&
          legal.canBlockWithRoles.includes("Yuvaraj") &&
          difficulty !== "easy"
        ) {
          return this.wrap(
            bot,
            difficulty,
            { type: "block", playerId: bot.id, role: "Yuvaraj" },
            "Bluff Yuvaraj",
            "Facing lethal Vadh on last life — bluffing Yuvaraj to survive.",
            0.6,
            roleBeliefs,
          );
        }
      }
    }

    // 3. Occasional speculative challenge
    if (legal.canChallenge && pa.claimedRole) {
      const pHolds = pa.claimedRoleCount === 2
        ? this.tracker.estimateHoldsPair(state, bot.id, pa.actorId, pa.claimedRole)
        : this.tracker.estimateHoldsRole(state, bot.id, pa.actorId, pa.claimedRole);
      const baseRate = difficulty === "easy" ? 0.08 : difficulty === "intermediate" ? 0.14 : 0.2;
      if (pHolds < 0.28 && rng() < baseRate) {
        return this.wrap(
          bot,
          difficulty,
          { type: "challenge", playerId: bot.id },
          `Challenge ${pa.claimedRole}`,
          `Low posterior (${Math.round(pHolds * 100)}%) — challenging claim.`,
          0.62,
          roleBeliefs,
        );
      }
    }

    return this.wrap(bot, difficulty, { type: "pass", playerId: bot.id }, "Allow", "Passing on this window.", 0.65, roleBeliefs);
  }

  private decideLootTableResponse(
    state: PublicGameState,
    bot: PublicPlayerState,
    liveRoles: Role[],
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    rng: () => number,
  ): BotDecision | null {
    const legal = state.legalMoves;
    if (legal.blockRequiresPair && legal.canBlockWithRoles.length > 0) {
      const pairRole = legal.canBlockWithRoles.find((r) => countRole(liveRoles, r) >= 2);
      if (pairRole) {
        return this.wrap(
          bot,
          difficulty,
          { type: "block", playerId: bot.id, role: pairRole },
          `Escape (2 ${pairRole}s)`,
          `Escaping Table Loot truthfully with pair of ${pairRole}s.`,
          0.95,
          roleBeliefs,
        );
      }
      // Rare pair-bluff only for 1 coin if Expert
      if (difficulty === "expert" && rng() < 0.05) {
        const bluffRole = legal.canBlockWithRoles.find(
          (r) => this.tracker.getRemainingCopies(state, bot.id, r) >= 2,
        );
        if (bluffRole) {
          return this.wrap(
            bot,
            difficulty,
            { type: "block", playerId: bot.id, role: bluffRole },
            `Escape (Bluff 2 ${bluffRole}s)`,
            `Bluffing pair of ${bluffRole}s to escape Table Loot.`,
            0.38,
            roleBeliefs,
          );
        }
      }
    }
    return this.wrap(bot, difficulty, { type: "pass", playerId: bot.id }, "Pay 1", "Yielding 1 coin to Table Loot.", 0.72, roleBeliefs);
  }

  private decideBlockChallenge(
    state: PublicGameState,
    bot: PublicPlayerState,
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    rng: () => number,
  ): BotDecision | null {
    const pa = state.pendingAction;
    if (!pa || !pa.blockerId || !pa.blockRole || !state.legalMoves.canChallenge) {
      return this.wrap(bot, difficulty, { type: "pass", playerId: bot.id }, "Accept Block", "Passing on block challenge.", 0.65, roleBeliefs);
    }

    const copies = this.tracker.getRemainingCopies(state, bot.id, pa.blockRole);
    if (copies < pa.blockRoleCount && difficulty !== "easy") {
      return this.wrap(
        bot,
        difficulty,
        { type: "challenge", playerId: bot.id },
        `Challenge Block (${pa.blockRoleCount === 2 ? `2 ${pa.blockRole}s` : pa.blockRole})`,
        `Impossible block: only ${copies} unseen ${pa.blockRole}(s)!`,
        0.99,
        roleBeliefs,
      );
    }

    const pHolds = pa.blockRoleCount === 2
      ? this.tracker.estimateHoldsPair(state, bot.id, pa.blockerId, pa.blockRole)
      : this.tracker.estimateHoldsRole(state, bot.id, pa.blockerId, pa.blockRole);
    const agg = pa.blockRoleCount === 2 ? 0.62 : 0.16;
    if (difficulty !== "easy" && rng() < (1 - pHolds) * agg) {
      return this.wrap(
        bot,
        difficulty,
        { type: "challenge", playerId: bot.id },
        "Challenge Block",
        `Block probability only ${Math.round(pHolds * 100)}% — calling bluff!`,
        0.74,
        roleBeliefs,
      );
    }

    return this.wrap(bot, difficulty, { type: "pass", playerId: bot.id }, "Accept Block", "Allowing the block.", 0.66, roleBeliefs);
  }

  private decideMaarKaatResponse(
    state: PublicGameState,
    bot: PublicPlayerState,
    _liveRoles: Role[],
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    rng: () => number,
  ): BotDecision | null {
    const legal = state.legalMoves;
    const purged = state.pendingAction?.purgedRole;
    if (legal.canMaarKaatDiscard && purged) {
      // Usually discard truthfully because getting caught bluffing costs TWO cards!
      const bluffChance = difficulty === "easy" ? 0.25 : 0.08;
      if (rng() < bluffChance) {
        return this.wrap(
          bot,
          difficulty,
          { type: "maarkaat_claim_absent", playerId: bot.id },
          `Bluff Absent (${purged})`,
          `Gambling that Vetal won't challenge my ${purged} absence claim.`,
          0.35,
          roleBeliefs,
        );
      }
      return this.wrap(
        bot,
        difficulty,
        { type: "maarkaat_discard", playerId: bot.id },
        `Discard ${purged}`,
        `Discarding ${purged} safely to avoid double-loss penalty.`,
        0.88,
        roleBeliefs,
      );
    }
    return this.wrap(
      bot,
      difficulty,
      { type: "maarkaat_claim_absent", playerId: bot.id },
      `Claim No ${purged ?? "Role"}`,
      `Truthfully do not hold ${purged ?? "the purged role"}.`,
      0.95,
      roleBeliefs,
    );
  }

  private decideMaarKaatChallenge(
    state: PublicGameState,
    bot: PublicPlayerState,
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    rng: () => number,
  ): BotDecision | null {
    const pa = state.pendingAction;
    if (!pa?.purgedRole || !pa.maarkaatDefenderId) {
      return this.wrap(bot, difficulty, { type: "pass", playerId: bot.id }, "Accept", "Passing.", 0.7, roleBeliefs);
    }
    // Don't risk instant elimination on 2nd miss unless odds are very high
    const pHolds = this.tracker.estimateHoldsRole(state, bot.id, pa.maarkaatDefenderId, pa.purgedRole);
    const maxRisk = pa.maarkaatMisses >= 1 ? 0.72 : 0.36;
    if (difficulty !== "easy" && pHolds > maxRisk && rng() < 0.65) {
      return this.wrap(
        bot,
        difficulty,
        { type: "challenge", playerId: bot.id },
        `Challenge Absence (${pa.purgedRole})`,
        `Estimating ${Math.round(pHolds * 100)}% chance defender actually holds ${pa.purgedRole}.`,
        0.72,
        roleBeliefs,
      );
    }
    return this.wrap(
      bot,
      difficulty,
      { type: "pass", playerId: bot.id },
      "Accept Absence",
      `Avoiding MaarKaat challenge-ladder penalty (est. ${Math.round(pHolds * 100)}%).`,
      0.7,
      roleBeliefs,
    );
  }

  private decideBalidhaanEscape(
    state: PublicGameState,
    bot: PublicPlayerState,
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    _rng: () => number,
  ): BotDecision | null {
    if (state.legalMoves.canBalidhaanEscape) {
      // Escape when on last life (saves from elimination!) or rich in Intermediate/Expert
      const shouldEscape = bot.liveCardCount === 1 || (difficulty !== "easy" && bot.coins >= 7);
      if (shouldEscape) {
        return this.wrap(
          bot,
          difficulty,
          { type: "balidhaan_escape", playerId: bot.id },
          "Escape Balidhaan (5c)",
          bot.liveCardCount === 1
            ? "Paying 5 coins to survive Balidhaan on my last Influence!"
            : "Paying 5 coins to preserve both Influence cards.",
          0.92,
          roleBeliefs,
        );
      }
    }
    return this.wrap(
      bot,
      difficulty,
      { type: "pass", playerId: bot.id },
      "Take Influence Loss",
      "Keeping coins instead of paying 5 to escape Balidhaan.",
      0.68,
      roleBeliefs,
    );
  }

  private decideInfluenceLoss(
    state: PublicGameState,
    bot: PublicPlayerState,
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    rng: () => number,
  ): BotDecision | null {
    const live = bot.cards.filter((c) => !c.revealed);
    if (live.length === 0) return null;
    const req = state.pendingLoss?.requiredRole;
    if (req) {
      const match = live.find((c) => c.role === req);
      if (match) {
        return this.wrap(
          bot,
          difficulty,
          { type: "choose_influence_loss", playerId: bot.id, cardId: match.id },
          `Exile ${match.role}`,
          `Required to reveal ${req}.`,
          1,
          roleBeliefs,
        );
      }
    }
    const chosen = difficulty === "easy"
      ? pickRandom(live, rng)
      : [...live].sort((a, b) => (ROLE_VALUE[a.role as Role] ?? 0) - (ROLE_VALUE[b.role as Role] ?? 0))[0];
    return this.wrap(
      bot,
      difficulty,
      { type: "choose_influence_loss", playerId: bot.id, cardId: chosen.id },
      `Exile ${chosen.role ?? "Card"}`,
      `Sacrificing lower-value Influence (${chosen.role}).`,
      0.85,
      roleBeliefs,
    );
  }

  private decideExchange(
    state: PublicGameState,
    bot: PublicPlayerState,
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    rng: () => number,
  ): BotDecision | null {
    const ex = state.pendingExchange;
    if (!ex?.options || ex.options.length === 0) return null;
    const options = [...ex.options];
    if (difficulty === "easy") {
      options.sort(() => rng() - 0.5);
    } else {
      // Bonus for keeping a pair of Mantris (enables Loot!)
      options.sort((a, b) => {
        const va = ROLE_VALUE[a.role] + (a.role === "Mantri" ? 0.35 : 0);
        const vb = ROLE_VALUE[b.role] + (b.role === "Mantri" ? 0.35 : 0);
        return vb - va;
      });
    }
    const kept = options.slice(0, ex.keepCount);
    return this.wrap(
      bot,
      difficulty,
      { type: "choose_exchange", playerId: bot.id, keepCardIds: kept.map((c) => c.id) },
      `Keep ${kept.map((c) => c.role).join(", ")}`,
      `Keeping strongest cards from Adal-Badal pool.`,
      0.86,
      roleBeliefs,
    );
  }
}
