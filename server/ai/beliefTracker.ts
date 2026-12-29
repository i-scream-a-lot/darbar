import {
  ALL_ROLES,
  getActiveRoles,
  getRoleDeckCounts,
} from "../constants.ts";
import type {
  GameEvent,
  PublicGameState,
  PublicPlayerState,
  Role,
} from "../types.ts";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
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

/** Exact hypergeometric P(X >= 1) for drawing `drawK` cards from `totalN` with `copiesR` copies. */
export function hypergeometricAtLeastOne(
  totalN: number,
  copiesR: number,
  drawK: number,
): number {
  if (drawK <= 0 || copiesR <= 0 || totalN <= 0) return 0;
  if (totalN - copiesR < drawK) return 1;
  let probZero = 1;
  for (let i = 0; i < drawK; i++) {
    probZero *= (totalN - copiesR - i) / (totalN - i);
  }
  return clamp(1 - probZero, 0, 1);
}

/** Exact hypergeometric P(X >= 2) for a 2-card hand containing BOTH copies of `role`. */
export function hypergeometricPair(
  totalN: number,
  copiesR: number,
  drawK: number,
): number {
  if (drawK < 2 || copiesR < 2 || totalN < 2) return 0;
  return clamp((copiesR / totalN) * ((copiesR - 1) / (totalN - 1)), 0, 1);
}

interface OpponentProfile {
  claimedRoles: Set<Role>;
  provenAbsentRoles: Set<Role>;
  bluffsCaught: number;
  proofsShown: number;
  claimsMade: number;
  absenceMult: Map<Role, number>;
}

/**
 * Strict anti-cheat belief tracker for Darbar (20-card / 21-card deck).
 * Tracks only public events and the bot's own live cards.
 */
export class BeliefTracker {
  private matchId: string;
  private lastSeq = -1;
  private profiles: Map<string, OpponentProfile> = new Map();

  constructor(matchId: string) {
    this.matchId = matchId;
  }

  reset(matchId: string): void {
    this.matchId = matchId;
    this.lastSeq = -1;
    this.profiles.clear();
  }

  private getProfile(playerId: string): OpponentProfile {
    let p = this.profiles.get(playerId);
    if (!p) {
      p = {
        claimedRoles: new Set(),
        provenAbsentRoles: new Set(),
        bluffsCaught: 0,
        proofsShown: 0,
        claimsMade: 0,
        absenceMult: new Map(),
      };
      this.profiles.set(playerId, p);
    }
    return p;
  }

  syncFromPublicState(state: PublicGameState): void {
    if (state.matchId !== this.matchId) this.reset(state.matchId);
    this.observeEvents(state, state.events);
  }

  observeEvents(state: PublicGameState, events: GameEvent[]): void {
    if (state.matchId !== this.matchId) this.reset(state.matchId);
    const pending = events
      .filter((e) => e.seq > this.lastSeq)
      .sort((a, b) => a.seq - b.seq);

    for (const ev of pending) {
      this.processEvent(ev);
      this.lastSeq = ev.seq;
    }
  }

  private processEvent(ev: GameEvent): void {
    switch (ev.type) {
      case "action_declared":
      case "block_declared": {
        if (ev.actorId && ev.role) {
          const p = this.getProfile(ev.actorId);
          p.claimedRoles.add(ev.role);
          p.claimsMade += 1;
        }
        break;
      }
      case "challenge_succeeded_bluff_caught": {
        if (ev.targetId) {
          const p = this.getProfile(ev.targetId);
          p.bluffsCaught += 1;
          if (ev.role) {
            p.claimedRoles.delete(ev.role);
            p.provenAbsentRoles.add(ev.role);
          }
        }
        break;
      }
      case "challenge_failed_proof_revealed": {
        if (ev.actorId) {
          this.getProfile(ev.actorId).proofsShown += 1;
        }
        break;
      }
      case "card_swapped":
      case "exchange_completed": {
        if (ev.actorId) {
          const p = this.getProfile(ev.actorId);
          p.claimedRoles.clear();
          p.provenAbsentRoles.clear();
          p.absenceMult.clear();
        }
        break;
      }
      case "influence_lost": {
        if (ev.actorId && ev.role) {
          const p = this.getProfile(ev.actorId);
          p.claimedRoles.delete(ev.role);
          p.provenAbsentRoles.delete(ev.role);
        }
        break;
      }
      case "maarkaat_claim_absent": {
        if (ev.actorId && ev.role) {
          const p = this.getProfile(ev.actorId);
          const prev = p.absenceMult.get(ev.role) ?? 1;
          p.absenceMult.set(ev.role, clamp(prev * 0.25, 0.05, 1));
        }
        break;
      }
      default:
        break;
    }
  }

  getUnseenCounts(state: PublicGameState, botId: string): Record<Role, number> {
    const deckCounts = state.roleDeckCounts ?? getRoleDeckCounts(state.players.length);
    const revealed = emptyRoleCounts();
    for (const p of state.players) {
      for (const c of p.cards) {
        if (c.revealed && c.role) revealed[c.role] += 1;
      }
    }
    const own = emptyRoleCounts();
    const bot = state.players.find((p) => p.id === botId);
    if (bot) {
      for (const c of bot.cards) {
        if (!c.revealed && c.role) own[c.role] += 1;
      }
    }
    const unseen = emptyRoleCounts();
    for (const role of ALL_ROLES) {
      unseen[role] = Math.max(0, deckCounts[role] - revealed[role] - own[role]);
    }
    return unseen;
  }

  getRemainingCopies(state: PublicGameState, botId: string, role: Role): number {
    return this.getUnseenCounts(state, botId)[role];
  }

  getOpponentBluffRate(opponentId: string): number {
    const p = this.profiles.get(opponentId);
    if (!p) return 0.25;
    const effBluffs = 1.2 + p.bluffsCaught * 1.9;
    const effHonest = 3.6 + p.proofsShown * 1.4 + Math.min(p.claimsMade, 10) * 0.1;
    return clamp(effBluffs / (effBluffs + effHonest), 0.1, 0.8);
  }

  estimateHoldsRole(
    state: PublicGameState,
    botId: string,
    opponentId: string,
    role: Role,
  ): number {
    const opp = state.players.find((p) => p.id === opponentId);
    if (!opp || opp.eliminated || opp.liveCardCount <= 0) return 0;

    const unseen = this.getUnseenCounts(state, botId);
    const copiesR = unseen[role];
    if (copiesR <= 0) return 0;

    const profile = this.profiles.get(opponentId);
    if (profile?.provenAbsentRoles.has(role)) return 0;

    const activeRoles = getActiveRoles(state.players.length);
    const totalUnseen = activeRoles.reduce((sum, r) => sum + unseen[r], 0);
    const prior = hypergeometricAtLeastOne(totalUnseen, copiesR, opp.liveCardCount);
    if (prior <= 0 || prior >= 1) return prior;

    let odds = prior / (1 - prior);
    if (profile?.claimedRoles.has(role)) {
      const bluffRate = this.getOpponentBluffRate(opponentId);
      odds *= 0.84 / clamp(bluffRate, 0.12, 0.78);
    }
    const mult = profile?.absenceMult.get(role) ?? 1;
    odds *= mult;

    return clamp(odds / (1 + odds), 0.005, 0.985);
  }

  estimateHoldsPair(
    state: PublicGameState,
    botId: string,
    opponentId: string,
    role: Role,
  ): number {
    const opp = state.players.find((p) => p.id === opponentId);
    if (!opp || opp.eliminated || opp.liveCardCount < 2) return 0;
    const unseen = this.getUnseenCounts(state, botId);
    const copiesR = unseen[role];
    if (copiesR < 2) return 0;
    const activeRoles = getActiveRoles(state.players.length);
    const totalUnseen = activeRoles.reduce((sum, r) => sum + unseen[r], 0);
    return hypergeometricPair(totalUnseen, copiesR, opp.liveCardCount);
  }

  getBeliefMatrix(
    state: PublicGameState,
    botId: string,
  ): Record<string, Record<Role, number>> {
    const matrix: Record<string, Record<Role, number>> = {};
    for (const p of state.players) {
      if (p.id === botId || p.eliminated) continue;
      const row = emptyRoleCounts();
      for (const role of getActiveRoles(state.players.length)) {
        row[role] = Math.round(this.estimateHoldsRole(state, botId, p.id, role) * 1000) / 1000;
      }
      matrix[p.id] = row;
    }
    return matrix;
  }

  getAliveOpponents(state: PublicGameState, botId: string): PublicPlayerState[] {
    return state.players.filter((p) => !p.eliminated && p.id !== botId);
  }
}
