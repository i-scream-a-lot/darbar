import type { ActionType, BotDifficulty, Role, SeatConfig } from "./types.ts";

export const CORE_ROLES: readonly Role[] = [
  "Yuvaraj",
  "Senapati",
  "Jasoos",
  "Mantri",
  "Tahsildar",
] as const;

export const ALL_ROLES: readonly Role[] = [
  "Yuvaraj",
  "Senapati",
  "Jasoos",
  "Mantri",
  "Tahsildar",
  "Vetal",
] as const;

export const CORE_COPIES_PER_ROLE = 4;
export const VETAL_COPIES = 1;
export const VETAL_MIN_PLAYERS = 4;
export const DECK_SIZE_NO_VETAL = CORE_ROLES.length * CORE_COPIES_PER_ROLE; // 20
export const DECK_SIZE_WITH_VETAL = DECK_SIZE_NO_VETAL + VETAL_COPIES; // 21

export const STARTING_CARDS = 2;
export const STARTING_COINS = 2;
export const STARTING_TREASURY = 60;

export const KAMAAI_AMOUNT = 1;
export const QARZ_AMOUNT = 2;
export const TAX_AMOUNT = 3;
export const VADH_COST = 3;
export const CHORI_AMOUNT = 2;
export const LOOT_SINGLE_AMOUNT = 3;
export const LOOT_TABLE_AMOUNT = 1;
export const MAARKAAT_COST = 5;
export const HATHYA_COST = 8;
export const BALIDHAAN_COST = 10;
export const BALIDHAAN_ESCAPE_COST = 5;
export const MANDATORY_ACTION_COINS = 10;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

export function getRoleDeckCounts(playerCount: number): Record<Role, number> {
  return {
    Yuvaraj: CORE_COPIES_PER_ROLE,
    Senapati: CORE_COPIES_PER_ROLE,
    Jasoos: CORE_COPIES_PER_ROLE,
    Mantri: CORE_COPIES_PER_ROLE,
    Tahsildar: CORE_COPIES_PER_ROLE,
    Vetal: playerCount >= VETAL_MIN_PLAYERS ? VETAL_COPIES : 0,
  };
}

export function getActiveRoles(playerCount: number): readonly Role[] {
  return playerCount >= VETAL_MIN_PLAYERS ? ALL_ROLES : CORE_ROLES;
}

export interface ActionDefinition {
  type: ActionType;
  label: string;
  shortLabel: string;
  cost: number;
  requiresTarget: boolean;
  claimedRole: Role | null;
  claimedRoleCount: 1 | 2;
  requiresTwoInfluence: boolean;
  requiresVetal: boolean;
  requiresPurgedRole: boolean;
  challengeable: boolean;
  blockableBy: "none" | "anyone" | "target" | "table_clockwise";
  blockingRoles: Role[];
  blockRequiresPair: boolean;
  description: string;
}

export const ACTION_DEFS: Record<ActionType, ActionDefinition> = {
  kamaai: {
    type: "kamaai",
    label: "Kamaai",
    shortLabel: "+1 Coin (Income)",
    cost: 0,
    requiresTarget: false,
    claimedRole: null,
    claimedRoleCount: 1,
    requiresTwoInfluence: false,
    requiresVetal: false,
    requiresPurgedRole: false,
    challengeable: false,
    blockableBy: "none",
    blockingRoles: [],
    blockRequiresPair: false,
    description: "Take 1 coin from the Rajkosh (Treasury). Cannot be blocked or challenged.",
  },
  qarz: {
    type: "qarz",
    label: "Qarz",
    shortLabel: "+2 Coins (Foreign Aid)",
    cost: 0,
    requiresTarget: false,
    claimedRole: null,
    claimedRoleCount: 1,
    requiresTwoInfluence: false,
    requiresVetal: false,
    requiresPurgedRole: false,
    challengeable: false,
    blockableBy: "anyone",
    blockingRoles: ["Tahsildar"],
    blockRequiresPair: false,
    description: "Take 2 coins from the Rajkosh. Any player claiming Tahsildar can block.",
  },
  hathya: {
    type: "hathya",
    label: "Hathya",
    shortLabel: "Pay 8 · Eliminate (Coup)",
    cost: HATHYA_COST,
    requiresTarget: true,
    claimedRole: null,
    claimedRoleCount: 1,
    requiresTwoInfluence: false,
    requiresVetal: false,
    requiresPurgedRole: false,
    challengeable: false,
    blockableBy: "none",
    blockingRoles: [],
    blockRequiresPair: false,
    description: "Pay 8 coins to force a player to lose 1 Influence. Mandatory at 10+ coins (unless Balidhaan).",
  },
  tax: {
    type: "tax",
    label: "Tax",
    shortLabel: "+3 Coins (Tahsildar)",
    cost: 0,
    requiresTarget: false,
    claimedRole: "Tahsildar",
    claimedRoleCount: 1,
    requiresTwoInfluence: false,
    requiresVetal: false,
    requiresPurgedRole: false,
    challengeable: true,
    blockableBy: "none",
    blockingRoles: [],
    blockRequiresPair: false,
    description: "Claim Tahsildar to take 3 coins from the Rajkosh. Can be challenged by anyone.",
  },
  vadh: {
    type: "vadh",
    label: "Vadh",
    shortLabel: "Pay 3 · Strike (Senapati)",
    cost: VADH_COST,
    requiresTarget: true,
    claimedRole: "Senapati",
    claimedRoleCount: 1,
    requiresTwoInfluence: false,
    requiresVetal: false,
    requiresPurgedRole: false,
    challengeable: true,
    blockableBy: "target",
    blockingRoles: ["Yuvaraj"],
    blockRequiresPair: false,
    description: "Claim Senapati and pay 3 coins to remove 1 Influence. Blocked by Yuvaraj only (coins refunded if bluff caught; spent if blocked).",
  },
  chori: {
    type: "chori",
    label: "Chori",
    shortLabel: "Take 2 (1 Mantri)",
    cost: 0,
    requiresTarget: true,
    claimedRole: "Mantri",
    claimedRoleCount: 1,
    requiresTwoInfluence: false,
    requiresVetal: false,
    requiresPurgedRole: false,
    challengeable: true,
    blockableBy: "target",
    blockingRoles: ["Mantri", "Jasoos"],
    blockRequiresPair: false,
    description: "Claim 1 Mantri to steal up to 2 coins from a target. Blocked by Mantri or Jasoos.",
  },
  loot_single: {
    type: "loot_single",
    label: "Loot (Single)",
    shortLabel: "Take 3 (2 Mantris)",
    cost: 0,
    requiresTarget: true,
    claimedRole: "Mantri",
    claimedRoleCount: 2,
    requiresTwoInfluence: true,
    requiresVetal: false,
    requiresPurgedRole: false,
    challengeable: true,
    blockableBy: "target",
    blockingRoles: [...ALL_ROLES],
    blockRequiresPair: true,
    description: "Requires 2+ Influence. Claim 2 Mantris to steal up to 3 coins from 1 target. Target with 2+ Influence may block by claiming any named pair.",
  },
  loot_table: {
    type: "loot_table",
    label: "Loot (Table)",
    shortLabel: "1 Each (2 Mantris)",
    cost: 0,
    requiresTarget: false,
    claimedRole: "Mantri",
    claimedRoleCount: 2,
    requiresTwoInfluence: true,
    requiresVetal: false,
    requiresPurgedRole: false,
    challengeable: true,
    blockableBy: "table_clockwise",
    blockingRoles: [...ALL_ROLES],
    blockRequiresPair: true,
    description: "Requires 2+ Influence. Claim 2 Mantris to steal 1 coin from every other player. Proceeding clockwise, players with 2+ Influence may escape by claiming any named pair.",
  },
  adal_badal: {
    type: "adal_badal",
    label: "Adal-Badal",
    shortLabel: "Swap 2 (Jasoos)",
    cost: 0,
    requiresTarget: false,
    claimedRole: "Jasoos",
    claimedRoleCount: 1,
    requiresTwoInfluence: false,
    requiresVetal: false,
    requiresPurgedRole: false,
    challengeable: true,
    blockableBy: "none",
    blockingRoles: [],
    blockRequiresPair: false,
    description: "Claim Jasoos to draw 2 cards from the Darbar Deck, keep your live hand count, and return the rest.",
  },
  maarkaat: {
    type: "maarkaat",
    label: "MaarKaat",
    shortLabel: "Pay 5 · Purge (Vetal)",
    cost: MAARKAAT_COST,
    requiresTarget: false,
    claimedRole: "Vetal",
    claimedRoleCount: 1,
    requiresTwoInfluence: false,
    requiresVetal: true,
    requiresPurgedRole: true,
    challengeable: true,
    blockableBy: "none",
    blockingRoles: [],
    blockRequiresPair: false,
    description: "4+ players only. Pay 5 coins (non-refundable), claim Vetal, and name 1 role to purge clockwise. Absent claims can be challenged by Vetal (ladder penalty on wrong calls).",
  },
  balidhaan: {
    type: "balidhaan",
    label: "Balidhaan",
    shortLabel: "Pay 10 · Sacrifice (Vetal)",
    cost: BALIDHAAN_COST,
    requiresTarget: false,
    claimedRole: "Vetal",
    claimedRoleCount: 1,
    requiresTwoInfluence: false,
    requiresVetal: true,
    requiresPurgedRole: false,
    challengeable: true,
    blockableBy: "none",
    blockingRoles: [],
    blockRequiresPair: false,
    description: "4+ players only. Pay 10 coins. Non-initiators may pay 5 coins to escape; everyone else (including initiator) loses 1 Influence. Anti-draw: initiator wins if 0 players would survive.",
  },
};

export interface RoleDefinition {
  role: Role;
  title: string;
  epithet: string;
  accentColor: string;
  actionSummary: string;
  blockSummary: string;
  lore: string;
}

export const ROLE_DEFS: Record<Role, RoleDefinition> = {
  Yuvaraj: {
    role: "Yuvaraj",
    title: "The Yuvaraj",
    epithet: "Heir of the Darbar",
    accentColor: "#9333EA",
    actionSummary: "No turn action",
    blockSummary: "Sole blocker of Vadh (Assassination)",
    lore: "Guarded behind palace ramparts, the Crown Prince stands solely between the royal bloodline and the Senapati's blade.",
  },
  Senapati: {
    role: "Senapati",
    title: "The Senapati",
    epithet: "Commander of the Blade",
    accentColor: "#DC2626",
    actionSummary: "Vadh: Pay 3 coins to remove 1 Influence",
    blockSummary: "No counter-action",
    lore: "Three coins summon silent steel in the courtyard. Only the Yuvaraj's guard turns away his decree.",
  },
  Jasoos: {
    role: "Jasoos",
    title: "The Jasoos",
    epithet: "Whisperer of the Court",
    accentColor: "#059669",
    actionSummary: "Adal-Badal: Draw 2 from Darbar Deck, return 2",
    blockSummary: "Blocks Chori (Steal) against you",
    lore: "Deals in coded ledgers, shuffled secrets, and silent alleys. Always knows who holds what before the knives appear.",
  },
  Mantri: {
    role: "Mantri",
    title: "The Mantri",
    epithet: "Keeper of Seals & Coin",
    accentColor: "#2563EB",
    actionSummary: "Chori (1): Steal 2 · Loot (2): 3 from 1 or 1 from all",
    blockSummary: "Blocks Chori (Loot escaped via any named pair)",
    lore: "One Minister raids a purse; two Ministers plunder the entire court in broad daylight.",
  },
  Tahsildar: {
    role: "Tahsildar",
    title: "The Tahsildar",
    epithet: "Collector of the Rajkosh",
    accentColor: "#D97706",
    actionSummary: "Tax: Take 3 coins from the Rajkosh",
    blockSummary: "Blocks Qarz (Foreign Aid) from any player",
    lore: "Every caravan crossing the gates pays tribute to his saffron ledger. Foreign credit enters only with his seal.",
  },
  Vetal: {
    role: "Vetal",
    title: "The Vetal",
    epithet: "Phantom Trickster (4+ only)",
    accentColor: "#64748B",
    actionSummary: "MaarKaat (5): Purge role · Balidhaan (10): Table sacrifice",
    blockSummary: "No blocks",
    lore: "A singular specter stalking courts of four or more. Turns wealth into ruin and turns survival itself into a deadly wager.",
  },
};

export const BOT_NAMES: readonly string[] = [
  "Raja Vikram",
  "Rani Meera",
  "Diwan Kabir",
  "Begum Ananya",
  "Nawab Siddharth",
  "Rajkumari Tara",
];

export const DEFAULT_HUMAN_NAMES: readonly string[] = [
  "Player 1",
  "Player 2",
  "Player 3",
  "Player 4",
  "Player 5",
  "Player 6",
];

export function buildDefaultSeats(
  humanCount: number,
  botCount: number,
  defaultBotDifficulty: BotDifficulty = "intermediate",
  hostName = "Samrat",
): SeatConfig[] {
  const clampedHumans = Math.max(0, Math.min(MAX_PLAYERS, humanCount));
  const maxBots = MAX_PLAYERS - clampedHumans;
  const clampedBots = Math.max(
    Math.max(0, MIN_PLAYERS - clampedHumans),
    Math.min(maxBots, botCount),
  );

  const seats: SeatConfig[] = [];
  let botIdx = 0;
  for (let i = 0; i < clampedHumans; i++) {
    seats.push({
      seatIndex: i,
      kind: "human",
      name: i === 0 ? hostName : DEFAULT_HUMAN_NAMES[i] ?? `Player ${i + 1}`,
      botDifficulty: defaultBotDifficulty,
      avatarId: i % 6,
      occupiedByClientId: null,
      connected: false,
      isHost: i === 0,
    });
  }
  for (let b = 0; b < clampedBots; b++) {
    const seatIndex = clampedHumans + b;
    seats.push({
      seatIndex,
      kind: "bot",
      name: BOT_NAMES[botIdx % BOT_NAMES.length],
      botDifficulty: defaultBotDifficulty,
      avatarId: seatIndex % 6,
      occupiedByClientId: null,
      connected: true,
    });
    botIdx++;
  }
  return seats;
}
