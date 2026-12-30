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
  Tahsildar: 5.5,
  Mantri: 5.3,
  Vetal: 5.4,
  Yuvaraj: 4.5,
  Senapati: 4.6,
  Jasoos: 3.9,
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

function isStrong(diff: BotDifficulty): boolean {
  return diff === "expert" || diff === "grandmaster";
}

function isGM(diff: BotDifficulty): boolean {
  return diff === "grandmaster";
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

  private pickThreatTarget(
    opponents: PublicPlayerState[],
    difficulty: BotDifficulty,
    rng: () => number,
  ): PublicPlayerState {
    if (difficulty === "easy") return pickRandom(opponents, rng);
    return [...opponents].sort((a, b) => {
      // GM prioritizes players 1 turn from Hathya (6-9c) or with 2 lives + wealth
      const dangerA = isGM(difficulty)
        ? a.liveCardCount * 11 + a.coins * 1.9 + (a.coins >= 8 ? 14 : a.coins >= 5 ? 6 : 0)
        : a.liveCardCount * 10 + a.coins * 1.4;
      const dangerB = isGM(difficulty)
        ? b.liveCardCount * 11 + b.coins * 1.9 + (b.coins >= 8 ? 14 : b.coins >= 5 ? 6 : 0)
        : b.liveCardCount * 10 + b.coins * 1.4;
      return dangerB - dangerA;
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
    const target = this.pickThreatTarget(opponents, difficulty, rng);
    const richTargets = opponents.filter((o) => o.coins > 0);
    const richest = richTargets.length > 0
      ? [...richTargets].sort((a, b) => {
        if (isGM(difficulty)) {
          // Prefer stealing from someone at 7-9c to deny Hathya threshold!
          const bonusA = a.coins >= 7 && a.coins <= 9 ? 5 : 0;
          const bonusB = b.coins >= 7 && b.coins <= 9 ? 5 : 0;
          return (b.coins + bonusB) - (a.coins + bonusA);
        }
        return b.coins - a.coins;
      })[0]
      : null;
    const owns = (r: Role) => countRole(liveRoles, r);

    // 1. Mandatory 10+ coins rule
    if (legal.mustHathyaOrBalidhaan) {
      if (allowed.has("balidhaan") && state.hasVetal) {
        const ownsVetal = owns("Vetal") >= 1;
        const aliveAllOne = state.players.filter((p) => !p.eliminated).every((p) => p.liveCardCount === 1);
        const poorOthers = opponents.every((o) => o.coins < BALIDHAAN_ESCAPE_COST);
        if (ownsVetal && aliveAllOne && poorOthers) {
          return this.wrap(
            bot,
            difficulty,
            { type: "declare_action", playerId: bot.id, action: "balidhaan" },
            "Balidhaan (Anti-Draw)",
            "Anti-draw win locked: no opponent can survive or afford 5c escape!",
            0.99,
            roleBeliefs,
          );
        }
        if (ownsVetal && difficulty !== "easy" && !isGM(difficulty) && rng() < 0.22) {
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
        `Mandatory 10+ action: Hathya (8c) on ${target.name}.`,
        0.96,
        roleBeliefs,
      );
    }

    // 2. Easy plays passively / randomly delays Hathya
    if (allowed.has("hathya") && bot.coins >= HATHYA_COST) {
      const chance = difficulty === "easy" ? 0.42 : 1.0;
      if (rng() < chance) {
        // GM prefers lethal finish in 1v1 or biggest threat
        const lethal = opponents.find((o) => o.liveCardCount === 1);
        const finalTarget = isGM(difficulty) && opponents.length === 1 && lethal ? lethal : target;
        return this.wrap(
          bot,
          difficulty,
          { type: "declare_action", playerId: bot.id, action: "hathya", targetId: finalTarget.id },
          `Hathya ${finalTarget.name}`,
          `Spending 8 coins to strike ${finalTarget.name}.`,
          0.92,
          roleBeliefs,
        );
      }
    }

    // 3. Grandmaster 1v1 Hathya-race solver
    if (isGM(difficulty) && opponents.length === 1) {
      const opp = opponents[0];
      // Guaranteed closeout: safe Kamaai reaches 8c while opp is far behind
      if (bot.coins === 7 && opp.coins < 6 && allowed.has("kamaai")) {
        return this.wrap(
          bot,
          difficulty,
          { type: "declare_action", playerId: bot.id, action: "kamaai" },
          "Kamaai (Lock)",
          "1v1 solver: safe +1 locks 8-coin Hathya next turn with zero bluff risk.",
          0.94,
          roleBeliefs,
        );
      }
      // Emergency denial: opp is at 8+ coins and bot has Mantri (or can bluff Mantri)
      if (opp.coins >= 8 && opp.coins <= 9 && allowed.has("chori") && (owns("Mantri") >= 1 || (unseen.Mantri >= 1 && bot.liveCardCount >= 2))) {
        return this.wrap(
          bot,
          difficulty,
          { type: "declare_action", playerId: bot.id, action: "chori", targetId: opp.id },
          `Chori ${opp.name} (Deny)`,
          `1v1 solver: denying ${opp.name}'s 8-coin Hathya threshold!`,
          owns("Mantri") >= 1 ? 0.9 : 0.64,
          roleBeliefs,
        );
      }
    }

    // 4. Easy naive playstyle: frequently takes Kamaai/Qarz even with strong roles
    if (difficulty === "easy") {
      if (rng() < 0.42 && allowed.has("kamaai")) {
        return this.wrap(bot, difficulty, { type: "declare_action", playerId: bot.id, action: "kamaai" }, "Kamaai", "Taking 1 safe coin.", 0.5);
      }
      if (rng() < 0.35 && allowed.has("qarz")) {
        return this.wrap(bot, difficulty, { type: "declare_action", playerId: bot.id, action: "qarz" }, "Qarz", "Trying Foreign Aid.", 0.45);
      }
    }

    const activeRoles = getActiveRoles(state.players.length);
    const candidates: Array<{ cmd: GameCommand; label: string; reason: string; score: number }> = [];

    if (allowed.has("kamaai")) {
      candidates.push({
        cmd: { type: "declare_action", playerId: bot.id, action: "kamaai" },
        label: "Kamaai",
        reason: "Safe +1 coin from the Khazana.",
        score: isGM(difficulty) && bot.coins === 7 ? 5.6 : 2.1,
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
        reason: `Requesting +2 (Tahsildar block risk ${Math.round(maxTahsildar * 100)}%).`,
        score: difficulty === "easy" ? 3.8 : 4.5 - maxTahsildar * (isGM(difficulty) ? 3.9 : 3.0),
      });
    }

    if (allowed.has("tax")) {
      if (owns("Tahsildar") >= 1) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "tax" },
          label: "Tax",
          reason: "Truthful Tahsildar Tax (+3c).",
          score: isGM(difficulty) ? 6.5 : 6.0,
        });
      } else if (
        unseen.Tahsildar >= 1 &&
        rng() < (isGM(difficulty) ? 0.36 : difficulty === "expert" ? 0.28 : difficulty === "intermediate" ? 0.2 : 0.08)
      ) {
        // GM avoids risky bluffs on last life when behind on coin-count
        if (!isGM(difficulty) || bot.liveCardCount >= 2 || bot.coins < 4) {
          candidates.push({
            cmd: { type: "declare_action", playerId: bot.id, action: "tax" },
            label: "Tax (Bluff)",
            reason: `Calculated Tahsildar bluff (${unseen.Tahsildar} unseen).`,
            score: isGM(difficulty) ? 6.1 : 5.4,
          });
        }
      }
    }

    if (allowed.has("chori") && richest) {
      const amt = Math.min(2, richest.coins);
      const pBlock = Math.max(
        this.tracker.estimateHoldsRole(state, bot.id, richest.id, "Mantri"),
        this.tracker.estimateHoldsRole(state, bot.id, richest.id, "Jasoos"),
      );
      if (owns("Mantri") >= 1 && amt >= 1) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "chori", targetId: richest.id },
          label: `Chori ${richest.name}`,
          reason: `Truthful Mantri Chori (${amt}c from ${richest.name}).`,
          score: amt >= 2 ? (isGM(difficulty) ? 6.8 - pBlock * 1.4 : 5.8) : 3.4,
        });
      } else if (
        difficulty !== "easy" &&
        owns("Mantri") === 0 &&
        unseen.Mantri >= 1 &&
        amt >= 2 &&
        bot.liveCardCount >= 2 &&
        rng() < (isGM(difficulty) ? 0.22 : 0.14)
      ) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "chori", targetId: richest.id },
          label: `Chori ${richest.name} (Bluff)`,
          reason: `Bluffing Mantri against ${richest.name} (${Math.round(pBlock * 100)}% block risk).`,
          score: 5.0 - pBlock * 1.2,
        });
      }
    }

    if (allowed.has("loot_single") && richest && richest.coins >= 3) {
      if (owns("Mantri") >= 2) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "loot_single", targetId: richest.id },
          label: `Loot ${richest.name}`,
          reason: `Double Mantri Loot (3c from ${richest.name})!`,
          score: 7.4,
        });
      } else if (isGM(difficulty) && unseen.Mantri >= 2 && bot.liveCardCount === 2 && rng() < 0.05) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "loot_single", targetId: richest.id },
          label: `Loot ${richest.name} (Bluff)`,
          reason: "High-ceiling Grandmaster double-Mantri bluff.",
          score: 5.2,
        });
      }
    }

    if (allowed.has("loot_table") && richTargets.length >= 2) {
      if (owns("Mantri") >= 2) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "loot_table" },
          label: "Table Loot",
          reason: `Double Mantri Table Loot (${richTargets.length} targets)!`,
          score: 4.5 + richTargets.length * 1.25,
        });
      }
    }

    if (allowed.has("vadh") && bot.coins >= VADH_COST) {
      const pYuvaraj = this.tracker.estimateHoldsRole(state, bot.id, target.id, "Yuvaraj");
      if (owns("Senapati") >= 1) {
        const lethalBonus = isGM(difficulty) && target.liveCardCount === 1 ? 1.6 : 0;
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "vadh", targetId: target.id },
          label: `Vadh ${target.name}`,
          reason: `Truthful Senapati Vadh on ${target.name} (Yuvaraj risk ${Math.round(pYuvaraj * 100)}%).`,
          score: 6.5 + lethalBonus - pYuvaraj * 2.5,
        });
      } else if (isStrong(difficulty) && unseen.Senapati >= 1 && target.liveCardCount === 1 && bot.liveCardCount >= 2 && rng() < 0.14) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "vadh", targetId: target.id },
          label: `Vadh ${target.name} (Bluff)`,
          reason: "Finishing pressure with calculated Senapati bluff.",
          score: 5.1 - pYuvaraj * 1.8,
        });
      }
    }

    if (allowed.has("adal_badal") && owns("Jasoos") >= 1) {
      const weakHand = liveRoles.every((r) => r === "Jasoos" || r === "Yuvaraj");
      candidates.push({
        cmd: { type: "declare_action", playerId: bot.id, action: "adal_badal" },
        label: "Adal-Badal",
        reason: "Cycling weak hand with Jasoos.",
        score: weakHand ? (isGM(difficulty) ? 5.9 : 5.2) : 3.1,
      });
    }

    if (allowed.has("maarkaat") && state.hasVetal) {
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
          reason: `Unleashing Vetal's purge targeting highest-probability role (${bestRole}).`,
          score: difficulty === "easy" ? 5.0 : isGM(difficulty) ? 7.8 : 7.0,
        });
      } else if (difficulty === "easy" && rng() < 0.08) {
        candidates.push({
          cmd: { type: "declare_action", playerId: bot.id, action: "maarkaat", purgedRole: pickRandom(purgeCandidates, rng) },
          label: "MaarKaat (Bluff)",
          reason: "Reckless Vetal bluff!",
          score: 5.5,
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

    const noise = difficulty === "easy" ? 3.8 : difficulty === "intermediate" ? 1.1 : difficulty === "expert" ? 0.55 : 0.22;
    const scored = candidates.map((c) => ({ ...c, score: c.score + rng() * noise }));
    scored.sort((a, b) => b.score - a.score);
    const chosen = scored[0];
    return this.wrap(bot, difficulty, chosen.cmd, chosen.label, chosen.reason, isGM(difficulty) ? 0.88 : 0.76, roleBeliefs);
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

    if (legal.canChallenge && pa.claimedRole) {
      const copies = this.tracker.getRemainingCopies(state, bot.id, pa.claimedRole);
      // 1. Strict mathematical impossibility (0 copies, or <2 for Loot)
      if (copies < pa.claimedRoleCount && difficulty !== "easy") {
        return this.wrap(
          bot,
          difficulty,
          { type: "challenge", playerId: bot.id },
          `Chunauti ${pa.claimedRole}`,
          `Impossible claim: only ${copies} unseen ${pa.claimedRole}(s), need ${pa.claimedRoleCount}!`,
          0.99,
          roleBeliefs,
        );
      }

      // 2. Pair claim (Loot 2 Mantris)
      if (pa.claimedRoleCount === 2 && difficulty !== "easy") {
        const pPair = this.tracker.estimateHoldsPair(state, bot.id, pa.actorId, pa.claimedRole);
        const mult = isGM(difficulty) ? 0.92 : difficulty === "expert" ? 0.78 : 0.5;
        if (rng() < (1 - pPair) * mult) {
          return this.wrap(
            bot,
            difficulty,
            { type: "challenge", playerId: bot.id },
            `Chunauti 2× ${pa.claimedRole}`,
            `Only ${Math.round(pPair * 100)}% chance actor holds a pair!`,
            0.88,
            roleBeliefs,
          );
        }
      }

      // 3. Singular Vetal (high EV challenge when unseen)
      if (pa.claimedRole === "Vetal" && difficulty !== "easy") {
        const pVetal = this.tracker.estimateHoldsRole(state, bot.id, pa.actorId, "Vetal");
        const thresh = isGM(difficulty) ? 0.72 : difficulty === "expert" ? 0.56 : 0.34;
        if (rng() < clamp((1 - pVetal) * thresh, 0.05, 0.78)) {
          return this.wrap(
            bot,
            difficulty,
            { type: "challenge", playerId: bot.id },
            "Chunauti Vetal",
            `Only 1 Vetal in deck (est. ${Math.round(pVetal * 100)}%) — challenging!`,
            0.82,
            roleBeliefs,
          );
        }
      }
    }

    // 4. Truthful blocks (or last-life Yuvaraj bluff)
    if (legal.canBlockWithRoles.length > 0) {
      if (legal.blockRequiresPair) {
        const pairRole = legal.canBlockWithRoles.find((r) => countRole(liveRoles, r) >= 2);
        if (pairRole) {
          return this.wrap(
            bot,
            difficulty,
            { type: "block", playerId: bot.id, role: pairRole },
            `Block 2× ${pairRole}`,
            `Truthfully blocking Loot with my pair of ${pairRole}s.`,
            0.95,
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
            `Block ${ownedBlock}`,
            `Truthfully blocking ${ACTION_DEFS[pa.type].label} with ${ownedBlock}.`,
            0.93,
            roleBeliefs,
          );
        }
        // Last-life survival bluff vs Vadh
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
            "Facing lethal Vadh on last life — bluffing Yuvaraj is free EV!",
            0.65,
            roleBeliefs,
          );
        }
      }
    }

    // 5. Adaptive challenge vs observed bluffers (GM & Expert)
    if (legal.canChallenge && pa.claimedRole && difficulty !== "easy") {
      const pHolds = pa.claimedRoleCount === 2
        ? this.tracker.estimateHoldsPair(state, bot.id, pa.actorId, pa.claimedRole)
        : this.tracker.estimateHoldsRole(state, bot.id, pa.actorId, pa.claimedRole);
      const bluffRate = this.tracker.getOpponentBluffRate(pa.actorId);
      const trigger = isGM(difficulty)
        ? clamp((bluffRate - pHolds * 0.6) * 0.9, 0.08, 0.42)
        : difficulty === "expert"
        ? (pHolds < 0.25 ? 0.2 : 0.08)
        : (pHolds < 0.2 ? 0.12 : 0.04);
      // Avoid throwing away last life on speculative Tax challenges
      const lifeGuard = bot.liveCardCount === 1 && pa.type === "tax" && pHolds > 0.15;
      if (!lifeGuard && rng() < trigger) {
        return this.wrap(
          bot,
          difficulty,
          { type: "challenge", playerId: bot.id },
          `Chunauti ${pa.claimedRole}`,
          `Opponent bluff rate ${Math.round(bluffRate * 100)}% vs ${Math.round(pHolds * 100)}% hold odds.`,
          0.7,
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
          `Escape 2× ${pairRole}`,
          `Escaping Table Loot truthfully with pair of ${pairRole}s.`,
          0.95,
          roleBeliefs,
        );
      }
      if (isGM(difficulty) && rng() < 0.04) {
        const r = legal.canBlockWithRoles.find((x) => this.tracker.getRemainingCopies(state, bot.id, x) >= 2);
        if (r) {
          return this.wrap(bot, difficulty, { type: "block", playerId: bot.id, role: r }, `Escape Bluff 2× ${r}`, "Calculated pair bluff.", 0.4, roleBeliefs);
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
      return this.wrap(bot, difficulty, { type: "pass", playerId: bot.id }, "Accept", "Allowing block.", 0.65, roleBeliefs);
    }

    const copies = this.tracker.getRemainingCopies(state, bot.id, pa.blockRole);
    if (copies < pa.blockRoleCount && difficulty !== "easy") {
      return this.wrap(
        bot,
        difficulty,
        { type: "challenge", playerId: bot.id },
        "Chunauti Block",
        `Mathematically impossible block: only ${copies} unseen ${pa.blockRole}(s)!`,
        0.99,
        roleBeliefs,
      );
    }

    const pHolds = pa.blockRoleCount === 2
      ? this.tracker.estimateHoldsPair(state, bot.id, pa.blockerId, pa.blockRole)
      : this.tracker.estimateHoldsRole(state, bot.id, pa.blockerId, pa.blockRole);
    const agg = pa.blockRoleCount === 2
      ? (isGM(difficulty) ? 0.8 : 0.6)
      : (isGM(difficulty) ? 0.24 : difficulty === "expert" ? 0.16 : 0.08);
    if (difficulty !== "easy" && rng() < (1 - pHolds) * agg) {
      return this.wrap(
        bot,
        difficulty,
        { type: "challenge", playerId: bot.id },
        "Chunauti Block",
        `Block hold probability only ${Math.round(pHolds * 100)}%!`,
        0.78,
        roleBeliefs,
      );
    }

    return this.wrap(bot, difficulty, { type: "pass", playerId: bot.id }, "Accept", "Accepting block.", 0.66, roleBeliefs);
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
      const bluffChance = difficulty === "easy" ? 0.3 : isGM(difficulty) ? 0.04 : 0.08;
      if (rng() < bluffChance) {
        return this.wrap(bot, difficulty, { type: "maarkaat_claim_absent", playerId: bot.id }, `Bluff Absent`, `Gambling on absence claim.`, 0.35, roleBeliefs);
      }
      return this.wrap(bot, difficulty, { type: "maarkaat_discard", playerId: bot.id }, `Discard ${purged}`, `Safe discard avoids double loss.`, 0.9, roleBeliefs);
    }
    return this.wrap(bot, difficulty, { type: "maarkaat_claim_absent", playerId: bot.id }, `No ${purged ?? "Role"}`, `Truthfully absent.`, 0.96, roleBeliefs);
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
    const pHolds = this.tracker.estimateHoldsRole(state, bot.id, pa.maarkaatDefenderId, pa.purgedRole);
    const minProb = pa.maarkaatMisses >= 1 ? 0.78 : (isGM(difficulty) ? 0.42 : 0.36);
    if (difficulty !== "easy" && pHolds > minProb && rng() < 0.7) {
      return this.wrap(bot, difficulty, { type: "challenge", playerId: bot.id }, `Chunauti Absence`, `Est. ${Math.round(pHolds * 100)}% defender holds ${pa.purgedRole}!`, 0.75, roleBeliefs);
    }
    return this.wrap(bot, difficulty, { type: "pass", playerId: bot.id }, "Accept", "Respecting challenge ladder risk.", 0.72, roleBeliefs);
  }

  private decideBalidhaanEscape(
    state: PublicGameState,
    bot: PublicPlayerState,
    difficulty: BotDifficulty,
    roleBeliefs: Record<string, Record<Role, number>> | undefined,
    _rng: () => number,
  ): BotDecision | null {
    if (state.legalMoves.canBalidhaanEscape) {
      const escape = bot.liveCardCount === 1 || (isStrong(difficulty) && bot.coins >= 6);
      if (escape) {
        return this.wrap(bot, difficulty, { type: "balidhaan_escape", playerId: bot.id }, "Escape (5c)", "Paying 5 coins to preserve Influence.", 0.94, roleBeliefs);
      }
    }
    return this.wrap(bot, difficulty, { type: "pass", playerId: bot.id }, "Take Loss", "Saving coins.", 0.7, roleBeliefs);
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
      const m = live.find((c) => c.role === req);
      if (m) return this.wrap(bot, difficulty, { type: "choose_influence_loss", playerId: bot.id, cardId: m.id }, `Exile ${m.role}`, `Required purge.`, 1, roleBeliefs);
    }
    const chosen = difficulty === "easy"
      ? pickRandom(live, rng)
      : [...live].sort((a, b) => (ROLE_VALUE[a.role as Role] ?? 0) - (ROLE_VALUE[b.role as Role] ?? 0))[0];
    return this.wrap(bot, difficulty, { type: "choose_influence_loss", playerId: bot.id, cardId: chosen.id }, `Exile ${chosen.role ?? "Card"}`, `Keeping higher-value role.`, 0.88, roleBeliefs);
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
      // GM values Mantri pairs (Loot!) and Tahsildar+Yuvaraj synergy
      const mantriCount = options.filter((o) => o.role === "Mantri").length;
      options.sort((a, b) => {
        const va = ROLE_VALUE[a.role] + (isGM(difficulty) && a.role === "Mantri" && mantriCount >= 2 ? 0.9 : 0);
        const vb = ROLE_VALUE[b.role] + (isGM(difficulty) && b.role === "Mantri" && mantriCount >= 2 ? 0.9 : 0);
        return vb - va;
      });
    }
    const kept = options.slice(0, ex.keepCount);
    return this.wrap(bot, difficulty, { type: "choose_exchange", playerId: bot.id, keepCardIds: kept.map((c) => c.id) }, `Keep ${kept.map((c) => c.role).join("+")}`, "Keeping strongest court synergy.", 0.89, roleBeliefs);
  }
}
