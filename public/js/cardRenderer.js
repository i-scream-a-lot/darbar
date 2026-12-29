/**
 * COUP: SOVEREIGN COURT — Visual Card Renderer, Role/Action Catalog & House Crests
 * Pure ES Module (zero external dependencies)
 */

export const CARD_BACK_URL = "/assets/cards/card-back.jpg";

export const ALL_ROLES = Object.freeze([
  "Duke",
  "Assassin",
  "Captain",
  "Ambassador",
  "Contessa",
]);

/* ==========================================================================
   Bespoke Inline SVG Role Emblem Paths (viewBox 0 0 24 24)
   ========================================================================== */

const ROLE_SVG_INNER = {
  // Duke: Imperial Sovereign Crown with central diamond & finials
  Duke: `
    <path d="M3 17.5L4.8 8.5L9.2 12.2L12 6L14.8 12.2L19.2 8.5L21 17.5H3Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>
    <path d="M4.2 20H19.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="12" cy="4.2" r="1.2" fill="currentColor"/>
    <circle cx="4.5" cy="7" r="1" fill="currentColor"/>
    <circle cx="19.5" cy="7" r="1" fill="currentColor"/>
    <path d="M12 12.6L13.4 14.3L12 16L10.6 14.3L12 12.6Z" fill="currentColor"/>
  `,

  // Assassin: Crossed Venetian Stiletto Daggers
  Assassin: `
    <path d="M4.5 4.5L14.2 14.2M19.5 4.5L9.8 14.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>
    <path d="M4.5 4.5L7.6 5.1L14.8 12.3L12.3 14.8L5.1 7.6L4.5 4.5Z" fill="currentColor" fill-opacity="0.25"/>
    <path d="M19.5 4.5L16.4 5.1L9.2 12.3L11.7 14.8L18.9 7.6L19.5 4.5Z" fill="currentColor" fill-opacity="0.25"/>
    <path d="M12.5 16L16 12.5M8 12.5L11.5 16" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>
    <path d="M15.2 15.2L19 19M8.8 15.2L5 19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <circle cx="19.3" cy="19.3" r="1.1" fill="currentColor"/>
    <circle cx="4.7" cy="19.3" r="1.1" fill="currentColor"/>
  `,

  // Captain: Naval Harbor Anchor & Command Chevron
  Captain: `
    <circle cx="12" cy="5.5" r="2.1" fill="none" stroke="currentColor" stroke-width="1.65"/>
    <path d="M12 7.6V19.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M8.2 10.6H15.8" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/>
    <path d="M5.2 14.6C5.6 18.2 8.4 20.2 12 20.2C15.6 20.2 18.4 18.2 18.8 14.6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>
    <path d="M4 15.8L5.2 13.8L7 15.1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M20 15.8L18.8 13.8L17 15.1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  `,

  // Ambassador: Diplomatic Scales of Balance & Decree Seal
  Ambassador: `
    <path d="M12 4V19.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
    <path d="M7.5 20H16.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M4.8 7.6H19.2" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/>
    <circle cx="12" cy="4.2" r="1.25" fill="currentColor"/>
    <path d="M6.2 7.6L3.8 13.4H8.6L6.2 7.6Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>
    <path d="M3.6 13.4C3.6 15.1 4.8 16.1 6.2 16.1C7.6 16.1 8.8 15.1 8.8 13.4" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.35"/>
    <path d="M17.8 7.6L15.4 13.4H20.2L17.8 7.6Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>
    <path d="M15.2 13.4C15.2 15.1 16.4 16.1 17.8 16.1C19.2 16.1 20.4 15.1 20.4 13.4" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.35"/>
  `,

  // Contessa: Sovereign Rose-Shield Diadem
  Contessa: `
    <path d="M12 3.2L19 6.2V11.8C19 16.4 16 19.6 12 21.2C8 19.6 5 16.4 5 11.8V6.2L12 3.2Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M8.2 10.6L10.3 8.4L12 10.4L13.7 8.4L15.8 10.6L12 15.6L8.2 10.6Z" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>
    <circle cx="12" cy="11.2" r="1.2" fill="currentColor"/>
  `,

  // Fallback Sovereign Star-Crest (hidden / unknown card)
  Unknown: `
    <path d="M12 3.5L14.5 9.2L20.5 12L14.5 14.8L12 20.5L9.5 14.8L3.5 12L9.5 9.2L12 3.5Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="12" cy="12" r="2" fill="currentColor"/>
  `,
};

/**
 * Returns a crisp inline SVG emblem string for any Coup role.
 * @param {string | null | undefined} role
 * @param {number} [size=24]
 * @returns {string}
 */
export function getRoleEmblemSvg(role, size = 24) {
  const inner = ROLE_SVG_INNER[role] || ROLE_SVG_INNER.Unknown;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner}</svg>`;
}

/* ==========================================================================
   Role Catalog (Visual + Gameplay Metadata for all 5 Roles)
   ========================================================================== */

export const ROLE_CATALOG = Object.freeze({
  Duke: Object.freeze({
    role: "Duke",
    title: "The Duke",
    epithet: "Master of the Treasury",
    imageUrl: "/assets/cards/duke.jpg",
    cssClass: "coup-card--duke",
    accent: "#9333ea",
    bright: "#c084fc",
    deep: "#3b0764",
    glow: "rgba(168, 85, 247, 0.45)",
    tagLabel: "+3 TAX",
    hasAction: true,
    hasBlock: true,
    shortAction: "TAX · +3 COINS",
    shortBlock: "BLOCKS FOREIGN AID",
    fullAction: "Tax: Take 3 coins from the Treasury.",
    fullBlock: "Blocks Foreign Aid from any player.",
    lore: "Commands the sovereign coffers with ruthless austerity. No foreign coin enters the city without his decree.",
    bluffTip: "The most frequently bluffed card on Turn 1. Claim Duke early to race toward a 7-coin Coup — but beware skeptics when multiple Dukes appear.",
    emblemSvg: getRoleEmblemSvg("Duke", 24),
  }),

  Assassin: Object.freeze({
    role: "Assassin",
    title: "The Assassin",
    epithet: "Blade in the Velvet Dark",
    imageUrl: "/assets/cards/assassin.jpg",
    cssClass: "coup-card--assassin",
    accent: "#dc2626",
    bright: "#f87171",
    deep: "#1e293b",
    glow: "rgba(220, 38, 38, 0.45)",
    tagLabel: "-3 KILL",
    hasAction: true,
    hasBlock: false,
    shortAction: "ASSASSINATE · PAY 3",
    shortBlock: "NO COUNTER-ACTION",
    fullAction: "Assassinate: Pay 3 coins to remove 1 influence from a target.",
    fullBlock: "No counter-action.",
    lore: "Three sovereigns buy silence. Only the Contessa's guard stands between his blade and an empty seat.",
    bluffTip: "Forces opponents into a brutal double-jeopardy: challenging and losing costs them both cards if they fail to block. Strike players who already spent or swapped away defense.",
    emblemSvg: getRoleEmblemSvg("Assassin", 24),
  }),

  Captain: Object.freeze({
    role: "Captain",
    title: "The Captain",
    epithet: "Commander of the Port",
    imageUrl: "/assets/cards/captain.jpg",
    cssClass: "coup-card--captain",
    accent: "#2563eb",
    bright: "#60a5fa",
    deep: "#172554",
    glow: "rgba(56, 189, 248, 0.45)",
    tagLabel: "STEAL 2",
    hasAction: true,
    hasBlock: true,
    shortAction: "STEAL · TAKE 2",
    shortBlock: "BLOCKS STEALING",
    fullAction: "Steal: Take up to 2 coins from another player.",
    fullBlock: "Blocks Stealing directed against you.",
    lore: "Controls the harbor guard and every tollgate. What sits in your rival's purse belongs to whoever holds steel.",
    bluffTip: "A 4-coin swing every turn (+2 for you, -2 for a rival). Ideal for starving a wealthy Duke just before they reach 7 coins.",
    emblemSvg: getRoleEmblemSvg("Captain", 24),
  }),

  Ambassador: Object.freeze({
    role: "Ambassador",
    title: "The Ambassador",
    epithet: "Architect of Secrets",
    imageUrl: "/assets/cards/ambassador.jpg",
    cssClass: "coup-card--ambassador",
    accent: "#059669",
    bright: "#34d399",
    deep: "#064e3b",
    glow: "rgba(52, 211, 153, 0.45)",
    tagLabel: "SWAP 2",
    hasAction: true,
    hasBlock: true,
    shortAction: "EXCHANGE · SWAP 2",
    shortBlock: "BLOCKS STEALING",
    fullAction: "Exchange: Draw 2 cards from the Court Deck, then return 2 and shuffle.",
    fullBlock: "Blocks Stealing directed against you.",
    lore: "Trades in dossiers, forged seals, and shifting loyalties. Always one court reshuffle ahead of the table.",
    bluffTip: "Rarely challenged early, giving you hidden deck intelligence and a fresh hand tailored to counter whoever leads the table.",
    emblemSvg: getRoleEmblemSvg("Ambassador", 24),
  }),

  Contessa: Object.freeze({
    role: "Contessa",
    title: "The Contessa",
    epithet: "Matriarch of the High Court",
    imageUrl: "/assets/cards/contessa.jpg",
    cssClass: "coup-card--contessa",
    accent: "#e11d48",
    bright: "#fb7185",
    deep: "#4c0519",
    glow: "rgba(251, 113, 133, 0.45)",
    tagLabel: "GUARD",
    hasAction: false,
    hasBlock: true,
    shortAction: "NO TURN ACTION",
    shortBlock: "BLOCKS ASSASSINATE",
    fullAction: "No turn action.",
    fullBlock: "Blocks Assassination directed against you.",
    lore: "Untouchable behind gilded walls. Her mere whisper turns an assassin's silver into ash.",
    bluffTip: "If you are down to 1 influence and targeted by an Assassination, bluffing Contessa is often a free lifeline — losing the challenge leaves you no worse off than letting it land.",
    emblemSvg: getRoleEmblemSvg("Contessa", 24),
  }),
});

/* ==========================================================================
   Action Catalog (Matching server/constants.ts ACTION_DEFS)
   ========================================================================== */

const ACTION_ICONS = {
  income: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10.5L12 8l2.5 2.5"/></svg>`,
  foreign_aid: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9.5" cy="13" r="5.5"/><circle cx="15" cy="10.5" r="5.5" fill="rgba(8,11,16,0.85)"/><path d="M15 8v5M12.5 10.5h5"/></svg>`,
  coup: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2L14.8 8.2L21.5 9.2L16.5 13.8L17.8 20.5L12 17.2L6.2 20.5L7.5 13.8L2.5 9.2L9.2 8.2L12 2Z" fill="currentColor" fill-opacity="0.18"/><path d="M12 8v5M12 15.8h.01"/></svg>`,
  tax: getRoleEmblemSvg("Duke", 20),
  assassinate: getRoleEmblemSvg("Assassin", 20),
  steal: getRoleEmblemSvg("Captain", 20),
  exchange: getRoleEmblemSvg("Ambassador", 20),
};

export const ACTION_CATALOG = Object.freeze({
  income: Object.freeze({
    type: "income",
    category: "general",
    label: "Income",
    shortLabel: "+1 Coin",
    cost: 0,
    requiresTarget: false,
    claimedRole: null,
    challengeable: false,
    blockableBy: "none",
    blockingRoles: [],
    accent: "#d4af37",
    description: "Take 1 coin from the Treasury. Cannot be blocked or challenged.",
    iconSvg: ACTION_ICONS.income,
  }),

  foreign_aid: Object.freeze({
    type: "foreign_aid",
    category: "general",
    label: "Foreign Aid",
    shortLabel: "+2 Coins",
    cost: 0,
    requiresTarget: false,
    claimedRole: null,
    challengeable: false,
    blockableBy: "anyone",
    blockingRoles: ["Duke"],
    accent: "#e6c360",
    description: "Take 2 coins from the Treasury. Any player claiming Duke can block.",
    iconSvg: ACTION_ICONS.foreign_aid,
  }),

  coup: Object.freeze({
    type: "coup",
    category: "general",
    label: "Coup",
    shortLabel: "Pay 7 · Eliminate",
    cost: 7,
    requiresTarget: true,
    claimedRole: null,
    challengeable: false,
    blockableBy: "none",
    blockingRoles: [],
    accent: "#dc2626",
    description: "Pay 7 coins to force any player to lose 1 influence. Unblockable & unchallengeable. Mandatory at 10+ coins.",
    iconSvg: ACTION_ICONS.coup,
  }),

  tax: Object.freeze({
    type: "tax",
    category: "character",
    label: "Tax",
    shortLabel: "+3 Coins (Duke)",
    cost: 0,
    requiresTarget: false,
    claimedRole: "Duke",
    challengeable: true,
    blockableBy: "none",
    blockingRoles: [],
    accent: ROLE_CATALOG.Duke.accent,
    description: "Claim Duke to take 3 coins from the Treasury. Cannot be blocked; can be challenged by anyone.",
    iconSvg: ACTION_ICONS.tax,
  }),

  assassinate: Object.freeze({
    type: "assassinate",
    category: "character",
    label: "Assassinate",
    shortLabel: "Pay 3 · Strike (Assassin)",
    cost: 3,
    requiresTarget: true,
    claimedRole: "Assassin",
    challengeable: true,
    blockableBy: "target",
    blockingRoles: ["Contessa"],
    accent: ROLE_CATALOG.Assassin.accent,
    description: "Claim Assassin and pay 3 coins to eliminate 1 influence. Target may block with Contessa (coins are still lost if blocked; refunded if bluff is caught).",
    iconSvg: ACTION_ICONS.assassinate,
  }),

  steal: Object.freeze({
    type: "steal",
    category: "character",
    label: "Steal",
    shortLabel: "Take 2 (Captain)",
    cost: 0,
    requiresTarget: true,
    claimedRole: "Captain",
    challengeable: true,
    blockableBy: "target",
    blockingRoles: ["Captain", "Ambassador"],
    accent: ROLE_CATALOG.Captain.accent,
    description: "Claim Captain to take up to 2 coins from another player. Target may block with Captain or Ambassador.",
    iconSvg: ACTION_ICONS.steal,
  }),

  exchange: Object.freeze({
    type: "exchange",
    category: "character",
    label: "Exchange",
    shortLabel: "Swap 2 (Ambassador)",
    cost: 0,
    requiresTarget: false,
    claimedRole: "Ambassador",
    challengeable: true,
    blockableBy: "none",
    blockingRoles: [],
    accent: ROLE_CATALOG.Ambassador.accent,
    description: "Claim Ambassador to draw 2 cards from the Court Deck, then return 2 cards and shuffle.",
    iconSvg: ACTION_ICONS.exchange,
  }),
});

/* ==========================================================================
   Six Noble Italian City-State House Crests (Avatar Sigils)
   ========================================================================== */

export const AVATAR_CRESTS = Object.freeze([
  Object.freeze({
    id: 0,
    name: "House Aurelia",
    shortName: "Aurelia",
    color: "#d4af37",
    bright: "#f3d98b",
    deep: "#3b2c0a",
    motto: "Gold Endures All",
    sigilSvg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6"/><path d="M12 2.5V5.5M12 18.5V21.5M2.5 12H5.5M18.5 12H21.5M5.3 5.3L7.4 7.4M16.6 16.6L18.7 18.7M18.7 5.3L16.6 7.4M7.4 16.6L5.3 18.7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  }),
  Object.freeze({
    id: 1,
    name: "House Corvo",
    shortName: "Corvo",
    color: "#dc2626",
    bright: "#f87171",
    deep: "#3d0b11",
    motto: "Silence Strikes First",
    sigilSvg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M3.5 9.5C7 6.5 10 8.5 12 12C14 8.5 17 6.5 20.5 9.5C18.5 13 15.8 14.8 12 18.5C8.2 14.8 5.5 13 3.5 9.5Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/><path d="M12 5.2L13.5 8.8H10.5L12 5.2Z" fill="currentColor"/></svg>`,
  }),
  Object.freeze({
    id: 2,
    name: "House Visconti",
    shortName: "Visconti",
    color: "#2563eb",
    bright: "#60a5fa",
    deep: "#0f224f",
    motto: "Dominion of the Sea",
    sigilSvg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 3.5V20.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="M6.5 6.5V10.5C6.5 13 9 14.2 12 14.2C15 14.2 17.5 13 17.5 10.5V6.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M10 5.5L12 3.2L14 5.5M5 8L6.5 5.8L8 8M16 8L17.5 5.8L19 8" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  }),
  Object.freeze({
    id: 3,
    name: "House Medici",
    shortName: "Medici",
    color: "#059669",
    bright: "#34d399",
    deep: "#063b2c",
    motto: "Coin Moves Crowns",
    sigilSvg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 3L19 6.2V12.2C19 16.5 15.8 19.6 12 21C8.2 19.6 5 16.5 5 12.2V6.2L12 3Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><circle cx="12" cy="8.2" r="1.45" fill="currentColor"/><circle cx="9.2" cy="11.5" r="1.35" fill="currentColor"/><circle cx="14.8" cy="11.5" r="1.35" fill="currentColor"/><circle cx="10.4" cy="15.2" r="1.25" fill="currentColor"/><circle cx="13.6" cy="15.2" r="1.25" fill="currentColor"/></svg>`,
  }),
  Object.freeze({
    id: 4,
    name: "House Borgia",
    shortName: "Borgia",
    color: "#9333ea",
    bright: "#c084fc",
    deep: "#2e0c52",
    motto: "Either Caesar or Nothing",
    sigilSvg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M7 5H17L15.6 11.5C15.1 13.7 13.7 15 12 15C10.3 15 8.9 13.7 8.4 11.5L7 5Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/><path d="M12 15V19.5M8.5 20H15.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="M12 8.2L13.2 10L12 11.8L10.8 10L12 8.2Z" fill="currentColor"/></svg>`,
  }),
  Object.freeze({
    id: 5,
    name: "House Sforza",
    shortName: "Sforza",
    color: "#e11d48",
    bright: "#fb7185",
    deep: "#450a1d",
    motto: "Iron Beneath Velvet",
    sigilSvg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M6.5 20V8.5H8.8V6H10.8V8.5H13.2V6H15.2V8.5H17.5V20H6.5Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10.5 20V14.5C10.5 13.7 11.2 13 12 13C12.8 13 13.5 13.7 13.5 14.5V20" stroke="currentColor" stroke-width="1.5"/><path d="M4.5 20H19.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg>`,
  }),
]);

/**
 * Safely resolves an avatar crest by numeric index (wraps modulo 6).
 * @param {number} avatarId
 */
export function getAvatarCrest(avatarId = 0) {
  const n = Number.isFinite(avatarId) ? Math.abs(Math.floor(avatarId)) : 0;
  return AVATAR_CRESTS[n % AVATAR_CRESTS.length];
}

/* ==========================================================================
   3D Pointer Tilt & Specular Foil Glare Controller
   ========================================================================== */

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Attaches buttery 60fps 3D perspective tilt & specular foil glare tracking
 * to a `.coup-card` DOM node. Respects `prefers-reduced-motion`.
 * @param {HTMLElement} cardEl
 * @returns {() => void} Cleanup/detach function
 */
export function attach3DTilt(cardEl) {
  if (!cardEl || prefersReducedMotion()) {
    return () => {};
  }
  if (cardEl.dataset.tiltAttached === "1") {
    return () => {};
  }
  cardEl.dataset.tiltAttached = "1";

  const isCompact =
    cardEl.classList.contains("coup-card--xs") ||
    cardEl.classList.contains("coup-card--sm");
  const maxTilt = isCompact ? 8 : 13;

  let rafId = 0;
  let lastEvent = null;

  const updateFrame = () => {
    rafId = 0;
    if (!lastEvent) return;
    const rect = cardEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const px = Math.max(0, Math.min(1, (lastEvent.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (lastEvent.clientY - rect.top) / rect.height));

    // Tilt toward pointer naturally
    const tiltY = (px - 0.5) * 2 * maxTilt;
    const tiltX = (0.5 - py) * 2 * maxTilt;

    cardEl.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
    cardEl.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
    cardEl.style.setProperty("--glare-x", `${(px * 100).toFixed(1)}%`);
    cardEl.style.setProperty("--glare-y", `${(py * 100).toFixed(1)}%`);
    cardEl.style.setProperty("--glare-opacity", "1");
  };

  const onPointerEnter = (e) => {
    if (e.pointerType === "touch") return;
    cardEl.classList.add("is-tilting");
    lastEvent = e;
    if (!rafId) rafId = window.requestAnimationFrame(updateFrame);
  };

  const onPointerMove = (e) => {
    if (e.pointerType === "touch") return;
    lastEvent = e;
    if (!cardEl.classList.contains("is-tilting")) {
      cardEl.classList.add("is-tilting");
    }
    if (!rafId) rafId = window.requestAnimationFrame(updateFrame);
  };

  const resetTilt = () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastEvent = null;
    cardEl.classList.remove("is-tilting");
    cardEl.style.setProperty("--tilt-x", "0deg");
    cardEl.style.setProperty("--tilt-y", "0deg");
    cardEl.style.setProperty("--glare-opacity", "0");
  };

  cardEl.addEventListener("pointerenter", onPointerEnter, { passive: true });
  cardEl.addEventListener("pointermove", onPointerMove, { passive: true });
  cardEl.addEventListener("pointerleave", resetTilt, { passive: true });
  cardEl.addEventListener("pointercancel", resetTilt, { passive: true });

  return () => {
    resetTilt();
    cardEl.removeEventListener("pointerenter", onPointerEnter);
    cardEl.removeEventListener("pointermove", onPointerMove);
    cardEl.removeEventListener("pointerleave", resetTilt);
    cardEl.removeEventListener("pointercancel", resetTilt);
    delete cardEl.dataset.tiltAttached;
  };
}

/* ==========================================================================
   Tactile Coup Card DOM Builder
   ========================================================================== */

const CHECKMARK_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>`;

const VALID_SIZES = new Set(["xs", "sm", "md", "lg", "xl"]);

/**
 * Creates and returns a complete tactile `.coup-card` DOM node with true 3D flip
 * faces, painted Neo-Renaissance artwork, gilded filigree border, ability plate,
 * holographic glare, and optional 3D pointer tilt.
 *
 * @param {object} options
 * @param {string | null} [options.role=null] - "Duke"|"Assassin"|"Captain"|"Ambassador"|"Contessa"|null
 * @param {boolean} [options.faceDown=false] - Renders back face via `.is-facedown`
 * @param {boolean} [options.revealed=false] - Marks public revealed card state
 * @param {boolean} [options.eliminated=false] - Adds sepia-crimson exiled styling & ribbon
 * @param {boolean} [options.claiming=false] - Adds pulsing proof/claim halo
 * @param {"xs"|"sm"|"md"|"lg"|"xl"} [options.size="md"] - Responsive size variant
 * @param {boolean} [options.selectable=false] - Interactive hover/selection affordance
 * @param {boolean} [options.selected=false] - Burnished gold selection halo & checkmark
 * @param {boolean} [options.interactiveTilt] - Bind 3D pointer tilt (default: true for md/lg/xl)
 * @param {string | null} [options.badgeText=null] - Optional custom top-right corner tag text
 * @param {string | null} [options.cardId=null] - Optional data-card-id attribute
 * @param {string} [options.exiledLabel="EXILED"] - Diagonal stamp label when eliminated
 * @param {(event: Event, cardEl: HTMLElement) => void | null} [options.onClick=null]
 * @returns {HTMLElement}
 */
export function createCoupCardElement({
  role = null,
  faceDown = false,
  revealed = false,
  eliminated = false,
  claiming = false,
  size = "md",
  selectable = false,
  selected = false,
  interactiveTilt = undefined,
  badgeText = null,
  cardId = null,
  exiledLabel = "EXILED",
  onClick = null,
} = {}) {
  const safeSize = VALID_SIZES.has(size) ? size : "md";
  const meta = role && ROLE_CATALOG[role] ? ROLE_CATALOG[role] : null;
  const effectiveFaceDown = !meta ? true : Boolean(faceDown);

  // Root `.coup-card`
  const cardEl = document.createElement("div");
  cardEl.className = `coup-card coup-card--${safeSize}`;

  if (meta) {
    cardEl.dataset.role = meta.role;
    cardEl.classList.add(meta.cssClass);
  } else {
    cardEl.classList.add("coup-card--unknown");
  }

  if (cardId != null) {
    cardEl.dataset.cardId = String(cardId);
  }

  if (effectiveFaceDown) cardEl.classList.add("is-facedown");
  if (revealed) cardEl.classList.add("is-revealed");
  if (eliminated) cardEl.classList.add("is-eliminated");
  if (claiming) cardEl.classList.add("is-claiming");
  if (selectable) cardEl.classList.add("is-selectable");
  if (selected) cardEl.classList.add("is-selected");

  // Accessibility semantics
  if (meta && !effectiveFaceDown) {
    const statusText = eliminated ? " (Exiled)" : "";
    cardEl.setAttribute(
      "aria-label",
      `${meta.title}${statusText} — ${meta.fullAction} ${meta.fullBlock}`,
    );
  } else {
    cardEl.setAttribute("aria-label", "Hidden Court Influence Card");
  }

  // 3D Flip Inner Wrapper
  const innerEl = document.createElement("div");
  innerEl.className = "coup-card__inner";

  /* --- Front Face --- */
  const frontEl = document.createElement("div");
  frontEl.className = "coup-card__face coup-card__face--front";

  if (meta) {
    // Full-bleed portrait artwork
    const imgEl = document.createElement("img");
    imgEl.className = "coup-card__art";
    imgEl.src = meta.imageUrl;
    imgEl.alt = meta.title;
    imgEl.draggable = false;
    imgEl.decoding = "async";
    frontEl.appendChild(imgEl);

    // Rich bottom vignette
    const vignetteEl = document.createElement("div");
    vignetteEl.className = "coup-card__vignette";
    frontEl.appendChild(vignetteEl);

    // Double inner gold filigree hairline frame
    const frameEl = document.createElement("div");
    frameEl.className = "coup-card__frame";
    frontEl.appendChild(frameEl);

    // Top Header Band (circular role emblem + subtle corner badge)
    const headerEl = document.createElement("div");
    headerEl.className = "coup-card__header";

    const emblemEl = document.createElement("div");
    emblemEl.className = "coup-card__emblem";
    emblemEl.innerHTML = meta.emblemSvg;
    headerEl.appendChild(emblemEl);

    const resolvedTag = badgeText !== null && badgeText !== undefined ? String(badgeText) : meta.tagLabel;
    if (resolvedTag) {
      const tagEl = document.createElement("span");
      tagEl.className = "coup-card__tag";
      tagEl.textContent = resolvedTag;
      headerEl.appendChild(tagEl);
    }
    frontEl.appendChild(headerEl);

    // Lower Glassmorphic Graphic Plate
    const plateEl = document.createElement("div");
    plateEl.className = "coup-card__plate";

    const titleEl = document.createElement("div");
    titleEl.className = "coup-card__title";
    titleEl.textContent = meta.role.toUpperCase();
    plateEl.appendChild(titleEl);

    const epithetEl = document.createElement("div");
    epithetEl.className = "coup-card__epithet";
    epithetEl.textContent = meta.epithet;
    plateEl.appendChild(epithetEl);

    // Compact Crisp Action & Block Ability Lines
    const abilitiesEl = document.createElement("div");
    abilitiesEl.className = "coup-card__abilities";

    const actionLineEl = document.createElement("div");
    actionLineEl.className = `coup-card__ability coup-card__ability--action${meta.hasAction ? "" : " is-none"}`;
    const actionGlyph = document.createElement("span");
    actionGlyph.className = "coup-card__ability-glyph";
    actionGlyph.textContent = meta.hasAction ? "★" : "—";
    const actionText = document.createElement("span");
    actionText.textContent = meta.shortAction;
    actionLineEl.append(actionGlyph, actionText);

    const blockLineEl = document.createElement("div");
    blockLineEl.className = `coup-card__ability coup-card__ability--block${meta.hasBlock ? "" : " is-none"}`;
    const blockGlyph = document.createElement("span");
    blockGlyph.className = "coup-card__ability-glyph";
    blockGlyph.textContent = meta.hasBlock ? "🛡" : "—";
    const blockText = document.createElement("span");
    blockText.textContent = meta.shortBlock;
    blockLineEl.append(blockGlyph, blockText);

    abilitiesEl.append(actionLineEl, blockLineEl);
    plateEl.appendChild(abilitiesEl);
    frontEl.appendChild(plateEl);

    // Diagonal Exiled / Eliminated Wax Ribbon
    const ribbonEl = document.createElement("div");
    ribbonEl.className = "coup-card__exiled-ribbon";
    ribbonEl.textContent = exiledLabel || "EXILED";
    frontEl.appendChild(ribbonEl);
  }

  // Front Specular Foil Glare
  const frontGlareEl = document.createElement("div");
  frontGlareEl.className = "coup-card__glare";
  frontEl.appendChild(frontGlareEl);

  /* --- Back Face (Bespoke Filigree Crown Card Back) --- */
  const backEl = document.createElement("div");
  backEl.className = "coup-card__face coup-card__face--back";

  const backImgEl = document.createElement("img");
  backImgEl.className = "coup-card__back-art";
  backImgEl.src = CARD_BACK_URL;
  backImgEl.alt = "Coup Sovereign Court Card Back";
  backImgEl.draggable = false;
  backImgEl.decoding = "async";
  backEl.appendChild(backImgEl);

  const backGlareEl = document.createElement("div");
  backGlareEl.className = "coup-card__glare";
  backEl.appendChild(backGlareEl);

  innerEl.append(frontEl, backEl);
  cardEl.appendChild(innerEl);

  // Selected Checkmark Medallion (sits cleanly outside overflow-hidden faces)
  const checkEl = document.createElement("div");
  checkEl.className = "coup-card__check";
  checkEl.setAttribute("aria-hidden", "true");
  checkEl.innerHTML = CHECKMARK_SVG;
  cardEl.appendChild(checkEl);

  // Interactive Click & Keyboard Binding
  if (typeof onClick === "function" || selectable) {
    cardEl.setAttribute("role", "button");
    cardEl.tabIndex = 0;
    if (selectable) {
      cardEl.setAttribute("aria-pressed", String(Boolean(selected)));
    }
    if (typeof onClick === "function") {
      cardEl.addEventListener("click", (e) => onClick(e, cardEl));
      cardEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick(e, cardEl);
        }
      });
    }
  }

  // 3D Pointer Tilt Binding (enabled by default for md/lg/xl)
  const shouldTilt =
    interactiveTilt !== undefined
      ? Boolean(interactiveTilt)
      : safeSize === "md" || safeSize === "lg" || safeSize === "xl";

  if (shouldTilt) {
    attach3DTilt(cardEl);
  }

  return cardEl;
}

/**
 * Smoothly mutates visual state flags on an existing `.coup-card` DOM node
 * without tearing down its DOM (preserving CSS 3D flip transitions).
 *
 * @param {HTMLElement} cardEl
 * @param {object} patch
 */
export function updateCoupCardState(cardEl, patch = {}) {
  if (!cardEl) return;
  if ("faceDown" in patch) {
    // Ensure tilt class doesn't shorten flip duration during an animated flip
    cardEl.classList.remove("is-tilting");
    cardEl.classList.toggle("is-facedown", Boolean(patch.faceDown));
  }
  if ("revealed" in patch) {
    cardEl.classList.toggle("is-revealed", Boolean(patch.revealed));
  }
  if ("eliminated" in patch) {
    cardEl.classList.toggle("is-eliminated", Boolean(patch.eliminated));
  }
  if ("claiming" in patch) {
    cardEl.classList.toggle("is-claiming", Boolean(patch.claiming));
  }
  if ("selectable" in patch) {
    cardEl.classList.toggle("is-selectable", Boolean(patch.selectable));
  }
  if ("selected" in patch) {
    cardEl.classList.toggle("is-selected", Boolean(patch.selected));
    if (cardEl.hasAttribute("aria-pressed")) {
      cardEl.setAttribute("aria-pressed", String(Boolean(patch.selected)));
    }
  }
}
