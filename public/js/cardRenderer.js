/**
 * DARBAR (दरबार) — Role/Action Catalog, Player House Colors, Jharokha Card Renderer & Mohur SVG
 */

export const CARD_BACK_URL = "/assets/cards/card-back.jpg";

export const CORE_ROLES = Object.freeze([
  "Yuvaraj",
  "Senapati",
  "Jasoos",
  "Mantri",
  "Tahsildar",
]);

export const ALL_ROLES = Object.freeze([
  "Yuvaraj",
  "Senapati",
  "Jasoos",
  "Mantri",
  "Tahsildar",
  "Vetal",
]);

/** 6 Distinct Jewel-Tone Royal House Colors for instant player identification */
export const PLAYER_COLORS = Object.freeze([
  { name: "Ruby", hex: "#f43f5e", soft: "rgba(244, 63, 94, 0.22)", crest: "❖" },
  { name: "Peacock", hex: "#22d3ee", soft: "rgba(34, 211, 238, 0.22)", crest: "✦" },
  { name: "Saffron", hex: "#fbbf24", soft: "rgba(251, 191, 36, 0.22)", crest: "❂" },
  { name: "Amethyst", hex: "#c084fc", soft: "rgba(192, 132, 252, 0.22)", crest: "◈" },
  { name: "Jade", hex: "#34d399", soft: "rgba(52, 211, 153, 0.22)", crest: "⚜" },
  { name: "Coral", hex: "#fb923c", soft: "rgba(251, 146, 60, 0.22)", crest: "❋" },
]);

export function getPlayerColor(seatIndexOrAvatar = 0) {
  const idx = ((Math.floor(Number(seatIndexOrAvatar) || 0) % PLAYER_COLORS.length) + PLAYER_COLORS.length) % PLAYER_COLORS.length;
  return PLAYER_COLORS[idx];
}

export const HOUSE_CRESTS = PLAYER_COLORS.map((c) => c.crest);

const ROLE_EMBLEM_SVG = {
  Yuvaraj: `<path d="M12 3L16 9L21 7.5L18.5 16H5.5L3 7.5L8 9L12 3Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 19H19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12.5" r="1.4" fill="currentColor"/>`,
  Senapati: `<path d="M5 19C9 15 14 9 19 4C18 10 14 15 8 19H5Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M5 19L3.5 20.5M9.5 14.5L13.5 18.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  Jasoos: `<path d="M12 4.5C7 4.5 3.3 9.4 2.5 12C3.3 14.6 7 19.5 12 19.5C17 19.5 20.7 14.6 21.5 12C20.7 9.4 17 4.5 12 4.5Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="3.1" fill="currentColor"/>`,
  Mantri: `<circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7"/><path d="M12 7L15.8 12L12 17L8.2 12L12 7Z" fill="currentColor"/>`,
  Tahsildar: `<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7"/><path d="M9 9.5H15M9 12.5H14.5M12 7.5V16.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`,
  Vetal: `<path d="M12 3.5C7.5 3.5 5 7 5 11.5C5 15.5 7 19 12 20.5C17 19 19 15.5 19 11.5C19 7 16.5 3.5 12 3.5Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7"/><circle cx="9.2" cy="11.2" r="1.2" fill="currentColor"/><circle cx="14.8" cy="11.2" r="1.2" fill="currentColor"/><path d="M9.5 15.5Q12 13.5 14.5 15.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`,
  Unknown: `<path d="M12 3L14.8 9.2L21 12L14.8 14.8L12 21L9.2 14.8L3 12L9.2 9.2L12 3Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/>`,
};

export function getRoleEmblemSvg(role, size = 16) {
  const inner = ROLE_EMBLEM_SVG[role] || ROLE_EMBLEM_SVG.Unknown;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${inner}</svg>`;
}

/** Crisp inline Mughal gold mohur coin SVG */
export function getCoinSvg(size = 14) {
  return `<svg class="mohur-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="10.2" fill="url(#mohurGrad)" stroke="#fef3c7" stroke-width="1.4"/>
    <circle cx="12" cy="12" r="7.2" fill="none" stroke="#92400e" stroke-width="1" stroke-dasharray="2 1.5"/>
    <path d="M12 7.2L15 12L12 16.8L9 12L12 7.2Z" fill="#fef9c3" fill-opacity="0.92"/>
    <defs>
      <radialGradient id="mohurGrad" cx="35%" cy="30%" r="75%">
        <stop offset="0%" stop-color="#fef08a"/>
        <stop offset="55%" stop-color="#f59e0b"/>
        <stop offset="100%" stop-color="#9a3412"/>
      </radialGradient>
    </defs>
  </svg>`;
}

/** Ornate subtle woven mandala SVG for the heart of the oval carpet */
export function getCarpetMandalaSvg() {
  return `<svg class="carpet-mandala" viewBox="0 0 400 400" fill="none" aria-hidden="true">
    <circle cx="200" cy="200" r="184" stroke="rgba(245,185,66,0.14)" stroke-width="1.2" stroke-dasharray="6 6"/>
    <circle cx="200" cy="200" r="146" stroke="rgba(245,185,66,0.18)" stroke-width="1"/>
    <circle cx="200" cy="200" r="98" stroke="rgba(254,243,199,0.14)" stroke-width="1"/>
    <g stroke="rgba(245,185,66,0.16)" stroke-width="1">
      <polygon points="200,26 245,155 374,200 245,245 200,374 155,245 26,200 155,155"/>
      <polygon points="200,26 245,155 374,200 245,245 200,374 155,245 26,200 155,155" transform="rotate(45 200 200)"/>
      <polygon points="200,66 294,106 334,200 294,294 200,334 106,294 66,200 106,106"/>
    </g>
    <circle cx="200" cy="200" r="24" stroke="rgba(245,185,66,0.22)" stroke-width="1.2"/>
  </svg>`;
}

export const ROLE_CATALOG = Object.freeze({
  Yuvaraj: {
    role: "Yuvaraj",
    title: "Yuvaraj",
    hindi: "युवराज",
    epithet: "Heir of the Darbar",
    copies: "×4",
    imageUrl: "/assets/cards/yuvaraj.jpg",
    cssClass: "d-card--yuvaraj",
    accent: "#a855f7",
    tag: "Blocks Vadh",
    actionSummary: "No turn action.",
    blockSummary: "Sole blocker of Vadh (3c strike).",
    lore: "Behind violet arches of the palace, the Crown Prince stands solely between the throne and the Senapati's curved steel.",
  },
  Senapati: {
    role: "Senapati",
    title: "Senapati",
    hindi: "सेनापति",
    epithet: "Commander of the Blade",
    copies: "×4",
    imageUrl: "/assets/cards/senapati.jpg",
    cssClass: "d-card--senapati",
    accent: "#ef4444",
    tag: "Vadh · 3c",
    actionSummary: "Vadh: Pay 3 coins to remove 1 Influence.",
    blockSummary: "No counter-action.",
    lore: "Three gold coins draw quiet iron in the courtyard. Only the Yuvaraj's guard turns away his decree.",
  },
  Jasoos: {
    role: "Jasoos",
    title: "Jasoos",
    hindi: "जासूस",
    epithet: "Whisperer of the Court",
    copies: "×4",
    imageUrl: "/assets/cards/jasoos.jpg",
    cssClass: "d-card--jasoos",
    accent: "#10b981",
    tag: "Adal-Badal",
    actionSummary: "Adal-Badal: Draw 2 from Darbar Deck, keep your hand count.",
    blockSummary: "Blocks Chori (Steal).",
    lore: "Moves along emerald jali corridors carrying sealed dossiers. Knows every truth the court tries to bury.",
  },
  Mantri: {
    role: "Mantri",
    title: "Mantri",
    hindi: "मंत्री",
    epithet: "Keeper of Seals & Coin",
    copies: "×4",
    imageUrl: "/assets/cards/mantri.jpg",
    cssClass: "d-card--mantri",
    accent: "#3b82f6",
    tag: "Chori · Loot",
    actionSummary: "Chori (1): Steal 2c · Loot (2): 3c from 1 or 1c from all.",
    blockSummary: "Blocks Chori (Loot escaped via any named pair).",
    lore: "One Minister empties a purse; two Ministers plunder the entire hall beneath sapphire lanterns.",
  },
  Tahsildar: {
    role: "Tahsildar",
    title: "Tahsildar",
    hindi: "तहसीलदार",
    epithet: "Collector of the Rajkosh",
    copies: "×4",
    imageUrl: "/assets/cards/tahsildar.jpg",
    cssClass: "d-card--tahsildar",
    accent: "#f59e0b",
    tag: "Tax · +3c",
    actionSummary: "Tax: Take 3 coins from the Rajkosh.",
    blockSummary: "Blocks Qarz (Foreign Aid) from any player.",
    lore: "No caravan passes the gate unweighed. Every brass scale leans toward his saffron seal.",
  },
  Vetal: {
    role: "Vetal",
    title: "Vetal",
    hindi: "वेताल",
    epithet: "Phantom Trickster (4+ only)",
    copies: "×1",
    imageUrl: "/assets/cards/vetal.jpg",
    cssClass: "d-card--vetal",
    accent: "#94a3b8",
    tag: "MaarKaat · Balidhaan",
    actionSummary: "MaarKaat (5c): Purge 1 role clockwise · Balidhaan (10c): Table sacrifice.",
    blockSummary: "No blocks. Singular card in 4–6 player decks.",
    lore: "A lone silver-masked spirit stalking courts of four or more. Turns wealth into ash and turns last breaths into victory.",
  },
});

export const ACTION_CATALOG = Object.freeze({
  kamaai: { label: "Kamaai", sub: "+1 Coin · Safe", accent: "#d99b26", cost: 0, delta: "+1", hint: "Unblockable" },
  qarz: { label: "Qarz", sub: "+2 Coins · Aid", accent: "#f59e0b", cost: 0, delta: "+2", hint: "Block: Tahsildar" },
  tax: { label: "Tax", sub: "+3 Coins · Tahsildar", accent: "#f59e0b", role: "Tahsildar", cost: 0, delta: "+3", hint: "Chunauti only" },
  chori: { label: "Chori", sub: "Steal 2 · 1 Mantri", accent: "#3b82f6", role: "Mantri", cost: 0, delta: "2⇄", hint: "Block: Mantri / Jasoos" },
  loot_single: { label: "Loot (1)", sub: "Steal 3 · 2 Mantris", accent: "#60a5fa", role: "Mantri", count: 2, cost: 0, delta: "3⇄", hint: "Block: Any 2× pair" },
  loot_table: { label: "Loot (All)", sub: "1 Each · 2 Mantris", accent: "#38bdf8", role: "Mantri", count: 2, cost: 0, delta: "1×All", hint: "Escape: Any 2× pair" },
  adal_badal: { label: "Adal-Badal", sub: "Swap 2 · Jasoos", accent: "#10b981", role: "Jasoos", cost: 0, delta: "Swap 2", hint: "Chunauti only" },
  vadh: { label: "Vadh", sub: "Pay 3 · Senapati", accent: "#ef4444", role: "Senapati", cost: 3, delta: "−3c · Kill", hint: "Block: Yuvaraj" },
  maarkaat: { label: "MaarKaat", sub: "Pay 5 · Purge · Vetal", accent: "#94a3b8", role: "Vetal", cost: 5, delta: "−5c · Purge", hint: "No refund on bluff" },
  hathya: { label: "Hathya", sub: "Pay 8 · Eliminate", accent: "#f43f5e", cost: 8, delta: "−8c · Kill", hint: "Unblockable" },
  balidhaan: { label: "Balidhaan", sub: "Pay 10 · Sacrifice", accent: "#cbd5e1", role: "Vetal", cost: 10, delta: "−10c · All−1", hint: "Escape: 5c" },
});

export function createCardElement({
  role = null,
  revealed = false,
  size = "md",
  interactive = false,
  selected = false,
  faceDown = false,
  onClick = null,
} = {}) {
  const el = document.createElement("div");
  const isUnknown = !role || faceDown;
  const meta = role ? ROLE_CATALOG[role] : null;
  const classes = ["d-card"];
  if (size !== "md") classes.push(`d-card--${size}`);
  if (meta) classes.push(meta.cssClass);
  if (interactive) classes.push("d-card--interactive");
  if (selected) classes.push("d-card--selected");
  if (isUnknown) classes.push("is-facedown");
  if (revealed) classes.push("is-exiled");
  el.className = classes.join(" ");

  const frontHtml = meta
    ? `
      <img class="d-card__art" src="${meta.imageUrl}" alt="${meta.title}" loading="lazy" />
      <div class="d-card__scrim"></div>
      <div class="d-card__crest">${getRoleEmblemSvg(role, size === "sm" || size === "xs" ? 11 : 15)}</div>
      <div class="d-card__copies">${meta.copies}</div>
      <div class="d-card__meta">
        <div class="d-card__title">${meta.title}</div>
        <div class="d-card__tag">${meta.tag}</div>
      </div>
      <div class="d-card__foil"></div>
      ${revealed ? `<div class="d-card__seal"><span class="d-card__seal-stamp">EXILED</span></div>` : ""}
    `
    : `<div class="d-card__foil"></div>`;

  el.innerHTML = `
    <div class="d-card__inner">
      <div class="d-card__face d-card__face--front">${frontHtml}</div>
      <div class="d-card__face d-card__face--back">
        <img src="${CARD_BACK_URL}" alt="Darbar Card Back" loading="lazy" />
      </div>
    </div>
  `;

  el.addEventListener("pointermove", (ev) => {
    const r = el.getBoundingClientRect();
    const px = (ev.clientX - r.left) / Math.max(1, r.width);
    const py = (ev.clientY - r.top) / Math.max(1, r.height);
    const tx = (0.5 - py) * 16;
    const ty = (px - 0.5) * 18;
    el.style.setProperty("--tilt-x", `${tx.toFixed(1)}deg`);
    el.style.setProperty("--tilt-y", `${ty.toFixed(1)}deg`);
    el.style.setProperty("--sheen-x", `${(px * 100).toFixed(0)}%`);
    el.style.setProperty("--sheen-y", `${(py * 100).toFixed(0)}%`);
  });

  el.addEventListener("pointerleave", () => {
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
  });

  if (typeof onClick === "function") {
    el.addEventListener("click", onClick);
  }
  return el;
}
