/**
 * COUP: SOVEREIGN COURT — Player Accounts, Career Dossier & Court Leaderboard
 * Pure ES Module (zero external dependencies; XSS-safe DOM construction)
 */

import {
  ALL_ROLES,
  AVATAR_CRESTS,
  ROLE_CATALOG,
  getAvatarCrest,
  getRoleEmblemSvg,
} from "./cardRenderer.js";
import { soundFX } from "./sound.js";

const TOKEN_STORAGE_KEY = "coup_auth_token";
const ACCOUNT_MODAL_ROOT_ID = "account-modal-root";

/* ==========================================================================
   Crisp Inline SVG Icon Library (viewBox 0 0 24 24 — Static Constants Only)
   ========================================================================== */

const ICONS = Object.freeze({
  crown: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17.5L4.8 8.5L9.2 12.2L12 6L14.8 12.2L19.2 8.5L21 17.5H3Z" fill="currentColor" fill-opacity="0.2"/><path d="M4.5 20H19.5"/><circle cx="12" cy="4.2" r="1.1" fill="currentColor"/></svg>`,
  mask: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.2C5.2 7.5 8.8 7 12 8.8C15.2 7 18.8 7.5 21 10.2C20.5 14.8 17.4 17.5 14.2 16.6C13.2 16.3 12.5 15.6 12 14.7C11.5 15.6 10.8 16.3 9.8 16.6C6.6 17.5 3.5 14.8 3 10.2Z" fill="currentColor" fill-opacity="0.2"/><path d="M6.8 11.8C7.6 11.1 8.8 11.1 9.6 11.8"/><path d="M14.4 11.8C15.2 11.1 16.4 11.1 17.2 11.8"/></svg>`,
  sparkles: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3L13.9 8.6L19.5 10.5L13.9 12.4L12 18L10.1 12.4L4.5 10.5L10.1 8.6L12 3Z" fill="currentColor" fill-opacity="0.22"/><path d="M18.5 15.5L19.3 17.7L21.5 18.5L19.3 19.3L18.5 21.5L17.7 19.3L15.5 18.5L17.7 17.7L18.5 15.5Z" fill="currentColor"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12C4.8 7.6 8.2 5.5 12 5.5C15.8 5.5 19.2 7.6 21.5 12C19.2 16.4 15.8 18.5 12 18.5C8.2 18.5 4.8 16.4 2.5 12Z" fill="currentColor" fill-opacity="0.16"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.32"/></svg>`,
  daggers: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 4.5L14.2 14.2M19.5 4.5L9.8 14.2"/><path d="M12.5 16L16 12.5M8 12.5L11.5 16"/><path d="M15.2 15.2L19 19M8.8 15.2L5 19"/></svg>`,
  coins: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="10" cy="8.5" rx="5.5" ry="2.6" fill="currentColor" fill-opacity="0.22"/><path d="M4.5 8.5V15.5C4.5 16.9 7 18.1 10 18.1C13 18.1 15.5 16.9 15.5 15.5V8.5"/><path d="M4.5 12C4.5 13.4 7 14.6 10 14.6C13 14.6 15.5 13.4 15.5 12"/><path d="M15.5 11.4C17.8 11.8 19.5 12.7 19.5 13.8V17.4C19.5 18.6 17.2 19.6 14.2 19.6"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2L19 6.2V11.8C19 16.4 16 19.6 12 21.2C8 19.6 5 16.4 5 11.8V6.2L12 3.2Z" fill="currentColor" fill-opacity="0.2"/></svg>`,
  trophy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4.5H16.5V9.5C16.5 12.3 14.5 14.5 12 14.5C9.5 14.5 7.5 12.3 7.5 9.5V4.5Z" fill="currentColor" fill-opacity="0.2"/><path d="M7.5 6.5H4.5V8.8C4.5 10.6 5.8 11.8 7.5 12"/><path d="M16.5 6.5H19.5V8.8C19.5 10.6 18.2 11.8 16.5 12"/><path d="M12 14.5V18.5M8.5 19.5H15.5"/></svg>`,
  star: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2L14.7 8.8L20.8 9.6L16.3 13.9L17.4 20L12 17.1L6.6 20L7.7 13.9L3.2 9.6L9.3 8.8L12 3.2Z" fill="currentColor" fill-opacity="0.26"/></svg>`,
  laurel: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="10.5" r="4.5" fill="currentColor" fill-opacity="0.2"/><path d="M8.5 14.5L6.5 21L12 18.4L17.5 21L15.5 14.5"/></svg>`,
  flame: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 3C13 6.5 17 8.4 17 13.2C17 16.8 14.6 19.8 11.8 19.8C8.9 19.8 6.8 17.3 6.8 14.2C6.8 11.4 8.5 9.6 9.6 8.3C9.7 10.1 10.8 10.9 11.5 10.9C11.1 8.5 11.5 5.4 12.5 3Z" fill="currentColor" fill-opacity="0.22"/></svg>`,
  scroll: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4.5H17.5C18.6 4.5 19.5 5.4 19.5 6.5V16.5C19.5 18.2 18.1 19.5 16.5 19.5H6.5C5.4 19.5 4.5 18.6 4.5 17.5V7C4.5 5.6 5.6 4.5 7 4.5Z" fill="currentColor" fill-opacity="0.16"/><path d="M8.5 9H15.5M8.5 12.5H15.5M8.5 16H12.5"/></svg>`,
  user: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.2" r="3.6" fill="currentColor" fill-opacity="0.2"/><path d="M5.2 19.2C6.4 15.8 8.9 14.2 12 14.2C15.1 14.2 17.6 15.8 18.8 19.2"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20H20"/><path d="M16.5 3.5A2.12 2.12 0 0 1 19.5 6.5L7.5 18.5L3.5 19.5L4.5 15.5L16.5 3.5Z"/></svg>`,
  signOut: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5C3.9 21 3 20.1 3 19V5C3 3.9 3.9 3 5 3H9"/><path d="M16 17L21 12L16 7"/><path d="M21 12H9"/></svg>`,
  alert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8V12.5M12 16H12.01"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13L9 17L19 7"/></svg>`,
  arrowLeft: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6L5 12L11 18"/></svg>`,
  arrowRight: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12H19M13 6L19 12L13 18"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12A9 9 0 1 1 18.36 5.64L21 8"/><path d="M21 3V8H16"/></svg>`,
  skull: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5C7.6 3.5 4.5 6.6 4.5 10.6C4.5 13.1 5.8 15.1 7.6 16.2V19.2H16.4V16.2C18.2 15.1 19.5 13.1 19.5 10.6C19.5 6.6 16.4 3.5 12 3.5Z" fill="currentColor" fill-opacity="0.18"/><circle cx="9.2" cy="11" r="1.4" fill="currentColor"/><circle cx="14.8" cy="11" r="1.4" fill="currentColor"/><path d="M10 19.2V17M14 19.2V17"/></svg>`,
  scales: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4V19.5M7.5 20H16.5M4.8 7.6H19.2"/><path d="M6.2 7.6L3.8 13.4H8.6L6.2 7.6Z" fill="currentColor" fill-opacity="0.2"/><path d="M17.8 7.6L15.4 13.4H20.2L17.8 7.6Z" fill="currentColor" fill-opacity="0.2"/></svg>`,
  gem: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 4.5H17.5L21 9.5L12 20L3 9.5L6.5 4.5Z" fill="currentColor" fill-opacity="0.22"/><path d="M3 9.5H21M9 4.5L7.5 9.5L12 20L16.5 9.5L15 4.5"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2.5L4.5 13.5H11.5L10.5 21.5L19.5 10.5H12.5L13 2.5Z" fill="currentColor" fill-opacity="0.22"/></svg>`,
  anchor: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5.5" r="2"/><path d="M12 7.5V19.5M8.2 10.6H15.8"/><path d="M5.2 14.6C5.6 18.2 8.4 20.2 12 20.2C15.6 20.2 18.4 18.2 18.8 14.6"/></svg>`,
});

/**
 * Safely maps any achievement icon key or achievement id to a crisp static SVG.
 * Never injects dynamic strings into HTML.
 * @param {string | null | undefined} iconKey
 * @param {string | null | undefined} [achId]
 * @returns {string}
 */
function getAchievementIconSvg(iconKey, achId = "") {
  const token = `${String(iconKey || "")} ${String(achId || "")}`.toLowerCase();
  if (token.includes("crown") || token.includes("sovereign") || token.includes("duke") || token.includes("win")) {
    return ICONS.crown;
  }
  if (token.includes("mask") || token.includes("bluff") || token.includes("deceit") || token.includes("phantom")) {
    return ICONS.mask;
  }
  if (token.includes("dagger") || token.includes("blade") || token.includes("assassin") || token.includes("sword")) {
    return ICONS.daggers;
  }
  if (token.includes("eye") || token.includes("challenge") || token.includes("truth") || token.includes("inquisitor")) {
    return ICONS.eye;
  }
  if (token.includes("shield") || token.includes("block") || token.includes("contessa") || token.includes("guard")) {
    return ICONS.shield;
  }
  if (token.includes("coin") || token.includes("gold") || token.includes("treasury") || token.includes("wealth")) {
    return ICONS.coins;
  }
  if (token.includes("flame") || token.includes("streak") || token.includes("fire") || token.includes("hot")) {
    return ICONS.flame;
  }
  if (token.includes("skull") || token.includes("coup") || token.includes("elim") || token.includes("exile")) {
    return ICONS.skull;
  }
  if (token.includes("gem") || token.includes("perfect") || token.includes("flawless") || token.includes("untouchable")) {
    return ICONS.gem;
  }
  if (token.includes("scale") || token.includes("ambassador") || token.includes("diplo")) {
    return ICONS.scales;
  }
  if (token.includes("anchor") || token.includes("captain") || token.includes("steal")) {
    return ICONS.anchor;
  }
  if (token.includes("bolt") || token.includes("expert") || token.includes("master")) {
    return ICONS.bolt;
  }
  if (token.includes("trophy") || token.includes("champ")) {
    return ICONS.trophy;
  }
  if (token.includes("star") || token.includes("spark")) {
    return ICONS.sparkles;
  }
  return ICONS.laurel;
}

/* ==========================================================================
   Formatting & Defensive Normalization Helpers
   ========================================================================== */

function formatPct(value, fallback = "0%") {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(0, Math.min(100, num));
  const rounded = Math.round(clamped * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}%`;
}

function formatNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return Math.round(num).toLocaleString();
}

function formatDecimal(value, digits = 1) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  const rounded = Number(num.toFixed(digits));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(digits);
}

function formatShortDate(timestamp) {
  if (!timestamp || !Number.isFinite(Number(timestamp))) return "";
  try {
    const d = new Date(Number(timestamp));
    const now = new Date();
    const opts = { month: "short", day: "numeric" };
    if (d.getFullYear() !== now.getFullYear()) {
      opts.year = "numeric";
    }
    return d.toLocaleDateString(undefined, opts);
  } catch {
    return "";
  }
}

function formatRelativeTime(timestamp) {
  if (!timestamp || !Number.isFinite(Number(timestamp))) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - Number(timestamp)) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`;
  return formatShortDate(timestamp);
}

function formatPlayModeLabel(playMode) {
  switch (playMode) {
    case "solo":
      return "Solo vs AI";
    case "online":
      return "Online";
    case "pass_and_play":
      return "Pass & Play";
    case "spectator":
      return "Spectator";
    default:
      return String(playMode || "Match");
  }
}

function safeStats(profile) {
  const s = (profile && profile.stats) || {};
  const zeroMode = { played: 0, won: 0 };
  return {
    gamesPlayed: Number(s.gamesPlayed) || 0,
    gamesWon: Number(s.gamesWon) || 0,
    gamesLost: Number(s.gamesLost) || 0,
    winRatePct: Number(s.winRatePct) || 0,
    currentWinStreak: Number(s.currentWinStreak) || 0,
    bestWinStreak: Number(s.bestWinStreak) || 0,
    perfectWins: Number(s.perfectWins) || 0,
    totalTurnsPlayed: Number(s.totalTurnsPlayed) || 0,
    roleClaimsMade: Number(s.roleClaimsMade) || 0,
    bluffsAttempted: Number(s.bluffsAttempted) || 0,
    bluffsSucceeded: Number(s.bluffsSucceeded) || 0,
    bluffsCaught: Number(s.bluffsCaught) || 0,
    bluffRatePct: Number(s.bluffRatePct) || 0,
    bluffSuccessRatePct: Number(s.bluffSuccessRatePct) || 0,
    challengesMade: Number(s.challengesMade) || 0,
    challengesWon: Number(s.challengesWon) || 0,
    challengesLost: Number(s.challengesLost) || 0,
    challengeAccuracyPct: Number(s.challengeAccuracyPct) || 0,
    blocksMade: Number(s.blocksMade) || 0,
    blocksSucceeded: Number(s.blocksSucceeded) || 0,
    coupsLaunched: Number(s.coupsLaunched) || 0,
    assassinationsLanded: Number(s.assassinationsLanded) || 0,
    stealsSucceeded: Number(s.stealsSucceeded) || 0,
    eliminationsScored: Number(s.eliminationsScored) || 0,
    coinsEarned: Number(s.coinsEarned) || 0,
    avgCoinsPerGame: Number(s.avgCoinsPerGame) || 0,
    favoriteRole: s.favoriteRole || null,
    rolesClaimed: {
      Duke: Number(s.rolesClaimed?.Duke) || 0,
      Assassin: Number(s.rolesClaimed?.Assassin) || 0,
      Captain: Number(s.rolesClaimed?.Captain) || 0,
      Ambassador: Number(s.rolesClaimed?.Ambassador) || 0,
      Contessa: Number(s.rolesClaimed?.Contessa) || 0,
    },
    byMode: {
      solo: s.byMode?.solo || zeroMode,
      online: s.byMode?.online || zeroMode,
      pass_and_play: s.byMode?.pass_and_play || zeroMode,
    },
    vsDifficulty: {
      easy: s.vsDifficulty?.easy || zeroMode,
      intermediate: s.vsDifficulty?.intermediate || zeroMode,
      expert: s.vsDifficulty?.expert || zeroMode,
    },
  };
}

/**
 * Applies CSS custom properties for a Noble House Crest onto a DOM node.
 * @param {HTMLElement} el
 * @param {number} avatarId
 */
function applyCrestVars(el, avatarId) {
  const crest = getAvatarCrest(avatarId);
  el.style.setProperty("--crest-color", crest.color);
  el.style.setProperty("--crest-bright", crest.bright);
  el.style.setProperty("--crest-deep", crest.deep);
  return crest;
}

/* ==========================================================================
   1. Auth & Account REST API Client (`authClient`)
   ========================================================================== */

function extractProfile(data) {
  if (!data || typeof data !== "object") return null;
  if (data.profile && typeof data.profile === "object") return data.profile;
  if (data.account && typeof data.account === "object") return data.account;
  if (data.player && typeof data.player === "object") return data.player;
  if (typeof data.id === "string" && typeof data.username === "string") return data;
  return null;
}

function extractToken(data) {
  if (!data || typeof data !== "object") return null;
  if (typeof data.token === "string" && data.token) return data.token;
  if (typeof data.sessionToken === "string" && data.sessionToken) return data.sessionToken;
  return null;
}

async function apiRequest(path, { method = "GET", body = undefined, auth = true } = {}) {
  const headers = {
    Accept: "application/json",
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (auth) {
    const token = authClient.getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
    });
  } catch {
    const err = new Error("Unable to reach the Sovereign Court server. Check your connection.");
    err.status = 0;
    throw err;
  }

  let payload = null;
  try {
    const text = await response.text();
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      (payload && (payload.error || payload.message)) ||
      `Request failed with status ${response.status}.`;
    const err = new Error(String(message));
    err.status = response.status;
    err.payload = payload;
    throw err;
  }

  return payload;
}

export const authClient = {
  /** @returns {string | null} */
  getToken() {
    try {
      if (typeof localStorage === "undefined") return null;
      const val = localStorage.getItem(TOKEN_STORAGE_KEY);
      return val && val.trim() ? val : null;
    } catch {
      return null;
    }
  },

  /** @param {string | null | undefined} token */
  setToken(token) {
    try {
      if (typeof localStorage === "undefined") return;
      if (token && String(token).trim()) {
        localStorage.setItem(TOKEN_STORAGE_KEY, String(token).trim());
      } else {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // Ignore private browsing / storage quota errors
    }
  },

  /**
   * Registers a new player account and stores its session token.
   * @param {{ username: string, password: string, displayName?: string, avatarId?: number }} params
   * @returns {Promise<{ token: string | null, profile: object | null }>}
   */
  async register({ username, password, displayName, avatarId = 0 }) {
    const data = await apiRequest("/api/auth/register", {
      method: "POST",
      auth: false,
      body: {
        username: String(username || "").trim(),
        password: String(password || ""),
        displayName: String(displayName || username || "").trim(),
        avatarId: Number.isFinite(Number(avatarId)) ? Number(avatarId) : 0,
      },
    });
    const token = extractToken(data);
    const profile = extractProfile(data);
    if (token) {
      this.setToken(token);
    }
    return { token, profile };
  },

  /**
   * Signs into an existing player account and stores its session token.
   * @param {{ username: string, password: string }} params
   * @returns {Promise<{ token: string | null, profile: object | null }>}
   */
  async login({ username, password }) {
    const data = await apiRequest("/api/auth/login", {
      method: "POST",
      auth: false,
      body: {
        username: String(username || "").trim(),
        password: String(password || ""),
      },
    });
    const token = extractToken(data);
    const profile = extractProfile(data);
    if (token) {
      this.setToken(token);
    }
    return { token, profile };
  },

  /**
   * Invalidates the active session token on the server and clears local storage.
   */
  async logout() {
    const token = this.getToken();
    try {
      if (token) {
        await apiRequest("/api/auth/logout", {
          method: "POST",
          auth: true,
        });
      }
    } catch {
      // Clear local session even if server token already expired
    } finally {
      this.setToken(null);
    }
  },

  /**
   * Fetches the authenticated player's full Career Dossier profile.
   * Returns null if unauthenticated or if the stored session has expired.
   * @returns {Promise<object | null>}
   */
  async fetchMe() {
    const token = this.getToken();
    if (!token) return null;
    try {
      const data = await apiRequest("/api/auth/me", {
        method: "GET",
        auth: true,
      });
      return extractProfile(data);
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) {
        this.setToken(null);
        return null;
      }
      throw err;
    }
  },

  /**
   * Updates the authenticated player's display name and/or Noble House crest.
   * @param {{ displayName?: string, avatarId?: number }} patch
   * @returns {Promise<object | null>}
   */
  async updateProfile({ displayName, avatarId }) {
    const body = {};
    if (displayName !== undefined) {
      body.displayName = String(displayName).trim();
    }
    if (avatarId !== undefined && Number.isFinite(Number(avatarId))) {
      body.avatarId = Number(avatarId);
    }
    const data = await apiRequest("/api/auth/me", {
      method: "PATCH",
      auth: true,
      body,
    });
    return extractProfile(data);
  },

  /**
   * Fetches global Court Leaderboard standings.
   * @returns {Promise<Array<object>>}
   */
  async fetchLeaderboard() {
    const data = await apiRequest("/api/leaderboard", {
      method: "GET",
      auth: false,
    });
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.entries)) return data.entries;
    if (Array.isArray(data?.leaderboard)) return data.leaderboard;
    if (Array.isArray(data?.players)) return data.players;
    return [];
  },

  /**
   * Fetches any player's public Career Dossier profile by id or username.
   * @param {string} idOrUsername
   * @returns {Promise<object>}
   */
  async fetchPlayerProfile(idOrUsername) {
    const data = await apiRequest(
      `/api/players/${encodeURIComponent(String(idOrUsername || ""))}`,
      {
        method: "GET",
        auth: false,
      },
    );
    const profile = extractProfile(data);
    if (!profile) {
      throw new Error("Player dossier not found.");
    }
    return profile;
  },

  /**
   * Fetches compact summaries of registered accounts (for Pass & Play seat linking).
   * @returns {Promise<Array<object>>}
   */
  async fetchAccountsSummary() {
    const data = await apiRequest("/api/accounts", {
      method: "GET",
      auth: false,
    });
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.accounts)) return data.accounts;
    if (Array.isArray(data?.players)) return data.players;
    return [];
  },
};

/* ==========================================================================
   2. Dedicated Account Modal Lifecycle (#account-modal-root)
   ========================================================================== */

let activeEscListener = null;
let lastFocusedEl = null;

function ensureModalRoot() {
  let root = document.getElementById(ACCOUNT_MODAL_ROOT_ID);
  if (!root) {
    root = document.createElement("div");
    root.id = ACCOUNT_MODAL_ROOT_ID;
    document.body.appendChild(root);
  }
  return root;
}

/**
 * Dismisses any open Auth, Career Dossier, or Leaderboard modal cleanly.
 */
export function closeAccountModal() {
  if (activeEscListener) {
    document.removeEventListener("keydown", activeEscListener);
    activeEscListener = null;
  }
  const root = document.getElementById(ACCOUNT_MODAL_ROOT_ID);
  if (root) {
    root.innerHTML = "";
  }
  if (lastFocusedEl && typeof lastFocusedEl.focus === "function" && lastFocusedEl.isConnected) {
    const toFocus = lastFocusedEl;
    lastFocusedEl = null;
    try {
      toFocus.focus();
    } catch {
      // Ignore focus errors on detached elements
    }
  } else {
    lastFocusedEl = null;
  }
}

function mountAccountModal(dialogEl, labelledById) {
  if (!lastFocusedEl && document.activeElement instanceof HTMLElement) {
    lastFocusedEl = document.activeElement;
  }
  if (activeEscListener) {
    document.removeEventListener("keydown", activeEscListener);
    activeEscListener = null;
  }

  const root = ensureModalRoot();
  const backdrop = document.createElement("div");
  backdrop.className = "account-modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  if (labelledById) {
    backdrop.setAttribute("aria-labelledby", labelledById);
  }

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) {
      soundFX.playClick();
      closeAccountModal();
    }
  });

  activeEscListener = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      soundFX.playClick();
      closeAccountModal();
    }
  };
  document.addEventListener("keydown", activeEscListener);

  backdrop.appendChild(dialogEl);
  root.innerHTML = "";
  root.appendChild(backdrop);
  return backdrop;
}

/* ==========================================================================
   3. Shared Crest Picker Grid Builder
   ========================================================================== */

/**
 * Builds the 6 Noble House Crest medallion picker.
 * @param {number} initialAvatarId
 * @param {(avatarId: number) => void} onChange
 * @param {string} [gridClass="auth-crest-grid"]
 */
function buildCrestPicker(initialAvatarId, onChange, gridClass = "auth-crest-grid") {
  let selectedId = Number.isFinite(Number(initialAvatarId))
    ? Math.abs(Math.floor(Number(initialAvatarId))) % AVATAR_CRESTS.length
    : 0;

  const grid = document.createElement("div");
  grid.className = gridClass;
  grid.setAttribute("role", "radiogroup");
  grid.setAttribute("aria-label", "Choose Noble House Crest");

  /** @type {HTMLButtonElement[]} */
  const buttons = [];

  const select = (id, silent = false) => {
    selectedId = id;
    if (!silent) soundFX.playClick();
    buttons.forEach((btn, idx) => {
      const isSelected = idx === selectedId;
      btn.classList.toggle("is-selected", isSelected);
      btn.setAttribute("aria-checked", String(isSelected));
    });
    onChange(selectedId);
  };

  for (const crest of AVATAR_CRESTS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "auth-crest-option";
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(crest.id === selectedId));
    btn.title = `${crest.name} — "${crest.motto}"`;
    applyCrestVars(btn, crest.id);

    const medallion = document.createElement("span");
    medallion.className = "auth-crest-option__medallion";
    medallion.innerHTML = crest.sigilSvg;

    const label = document.createElement("span");
    label.className = "auth-crest-option__name";
    label.textContent = crest.shortName;

    const check = document.createElement("span");
    check.className = "auth-crest-option__check";
    check.setAttribute("aria-hidden", "true");
    check.innerHTML = ICONS.check;

    btn.append(medallion, label, check);
    if (crest.id === selectedId) {
      btn.classList.add("is-selected");
    }

    btn.addEventListener("click", () => select(crest.id));
    buttons.push(btn);
    grid.appendChild(btn);
  }

  return grid;
}

/* ==========================================================================
   4. Account Header Pill Component (`createAccountPillElement`)
   ========================================================================== */

/**
 * Returns a sleek, ready-to-mount `.account-pill` element for both the Lobby
 * hero topbar and the fixed 52px Table topbar.
 *
 * @param {object} [options]
 * @param {object | null} [options.profile=null]
 * @param {() => void} [options.onOpenAuth]
 * @param {(profile: object) => void} [options.onOpenProfile]
 * @returns {HTMLButtonElement}
 */
export function createAccountPillElement({
  profile = null,
  onOpenAuth = null,
  onOpenProfile = null,
} = {}) {
  const pill = document.createElement("button");
  pill.type = "button";
  pill.className = profile ? "account-pill" : "account-pill account-pill--guest";

  const crestEl = document.createElement("span");
  crestEl.className = "account-pill__crest";

  const metaEl = document.createElement("span");
  metaEl.className = "account-pill__meta";

  const nameEl = document.createElement("span");
  nameEl.className = "account-pill__name";

  const subEl = document.createElement("span");
  subEl.className = "account-pill__sub";

  if (profile) {
    const crest = applyCrestVars(pill, profile.avatarId);
    crestEl.innerHTML = crest.sigilSvg;

    const displayName = profile.displayName || profile.username || "Noble";
    const rankTitle = profile.rankTitle || "Court Initiate";
    const level = Number(profile.level) || 1;

    nameEl.textContent = displayName;
    subEl.textContent = rankTitle;
    metaEl.append(nameEl, subEl);

    const lvlEl = document.createElement("span");
    lvlEl.className = "account-pill__lvl";
    lvlEl.textContent = `LV ${level}`;

    pill.append(crestEl, metaEl, lvlEl);
    pill.setAttribute(
      "aria-label",
      `Open Career Dossier for ${displayName}, Level ${level} ${rankTitle}`,
    );
    pill.title = `${displayName} (@${profile.username || ""}) · Level ${level} ${rankTitle}`;

    pill.addEventListener("click", () => {
      soundFX.playClick();
      if (typeof onOpenProfile === "function") {
        onOpenProfile(profile);
      } else {
        openProfileModal({ profile, isOwnProfile: true });
      }
    });
  } else {
    crestEl.innerHTML = ICONS.user;
    nameEl.textContent = "Sign In";
    subEl.textContent = "Save Stats & Rank";
    metaEl.append(nameEl, subEl);

    pill.append(crestEl, metaEl);
    pill.setAttribute("aria-label", "Sign in or create a Sovereign Court account");
    pill.title = "Sign In or Create Account to track lifetime stats, bluffs & rank";

    pill.addEventListener("click", () => {
      soundFX.playClick();
      if (typeof onOpenAuth === "function") {
        onOpenAuth();
      } else {
        openAuthModal();
      }
    });
  }

  return pill;
}

/* ==========================================================================
   5. Auth Modal (`openAuthModal`)
   ========================================================================== */

/**
 * Opens the luxury Sign In / Create Account modal dialog.
 *
 * @param {object} [options]
 * @param {"login" | "register"} [options.initialTab="login"]
 * @param {(profile: object, token: string | null) => void} [options.onAuthSuccess]
 */
export function openAuthModal({
  initialTab = "login",
  onAuthSuccess = null,
} = {}) {
  let activeTab = initialTab === "register" ? "register" : "login";
  let selectedAvatarId = 0;
  let submitting = false;

  const dialog = document.createElement("div");
  dialog.className = "account-dialog auth-modal";

  // Header
  const header = document.createElement("div");
  header.className = "account-dialog__header";

  const titleWrap = document.createElement("div");
  titleWrap.className = "modal-title-wrap";
  const eyebrow = document.createElement("div");
  eyebrow.className = "modal-eyebrow";
  eyebrow.textContent = "Sovereign Registry";

  const title = document.createElement("h2");
  title.id = "account-auth-title";
  title.className = "modal-title";

  const subtitle = document.createElement("p");
  subtitle.className = "modal-subtitle";

  titleWrap.append(eyebrow, title, subtitle);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "modal-close";
  closeBtn.setAttribute("aria-label", "Close authentication dialog");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => {
    soundFX.playClick();
    closeAccountModal();
  });

  header.append(titleWrap, closeBtn);

  // Body
  const body = document.createElement("div");
  body.className = "account-dialog__body";

  // Tabs
  const tabs = document.createElement("div");
  tabs.className = "auth-tabs";
  tabs.setAttribute("role", "tablist");

  const loginTabBtn = document.createElement("button");
  loginTabBtn.type = "button";
  loginTabBtn.className = "auth-tab";
  loginTabBtn.setAttribute("role", "tab");
  loginTabBtn.textContent = "Sign In";

  const registerTabBtn = document.createElement("button");
  registerTabBtn.type = "button";
  registerTabBtn.className = "auth-tab";
  registerTabBtn.setAttribute("role", "tab");
  registerTabBtn.textContent = "Create Account";

  tabs.append(loginTabBtn, registerTabBtn);

  // Form
  const form = document.createElement("form");
  form.className = "auth-form";
  form.noValidate = true;

  // Error banner
  const errorBox = document.createElement("div");
  errorBox.className = "auth-error is-hidden";
  errorBox.setAttribute("role", "alert");
  const errorIcon = document.createElement("span");
  errorIcon.className = "auth-error__icon";
  errorIcon.innerHTML = ICONS.alert;
  errorIcon.firstElementChild?.setAttribute("width", "16");
  errorIcon.firstElementChild?.setAttribute("height", "16");
  const errorText = document.createElement("span");
  errorBox.append(errorIcon, errorText);

  const showError = (msg) => {
    if (!msg) {
      errorBox.classList.add("is-hidden");
      errorText.textContent = "";
      return;
    }
    errorText.textContent = String(msg);
    errorBox.classList.remove("is-hidden");
    // Re-trigger subtle shake animation
    errorBox.style.animation = "none";
    void errorBox.offsetWidth;
    errorBox.style.animation = "";
  };

  // Username field
  const userField = document.createElement("div");
  userField.className = "auth-field";
  const userLabelRow = document.createElement("div");
  userLabelRow.className = "auth-field__label-row";
  const userLabel = document.createElement("label");
  userLabel.className = "auth-field__label";
  userLabel.htmlFor = "auth-username-input";
  userLabel.textContent = "Username";
  const userHint = document.createElement("span");
  userHint.className = "auth-field__hint";
  userHint.textContent = "3–20 letters, numbers, or _";
  userLabelRow.append(userLabel, userHint);

  const usernameInput = document.createElement("input");
  usernameInput.id = "auth-username-input";
  usernameInput.type = "text";
  usernameInput.className = "auth-field__input";
  usernameInput.placeholder = "e.g. machiavelli";
  usernameInput.maxLength = 20;
  usernameInput.autocomplete = "username";
  usernameInput.required = true;
  userField.append(userLabelRow, usernameInput);

  // Display Name field (Register only)
  const displayField = document.createElement("div");
  displayField.className = "auth-field";
  const displayLabelRow = document.createElement("div");
  displayLabelRow.className = "auth-field__label-row";
  const displayLabel = document.createElement("label");
  displayLabel.className = "auth-field__label";
  displayLabel.htmlFor = "auth-displayname-input";
  displayLabel.textContent = "Court Display Name";
  const displayHint = document.createElement("span");
  displayHint.className = "auth-field__hint";
  displayHint.textContent = "Shown at the table";
  displayLabelRow.append(displayLabel, displayHint);

  const displayInput = document.createElement("input");
  displayInput.id = "auth-displayname-input";
  displayInput.type = "text";
  displayInput.className = "auth-field__input";
  displayInput.placeholder = "e.g. Lord Lorenzo";
  displayInput.maxLength = 24;
  displayInput.autocomplete = "nickname";
  displayField.append(displayLabelRow, displayInput);

  // Password field
  const passField = document.createElement("div");
  passField.className = "auth-field";
  const passLabelRow = document.createElement("div");
  passLabelRow.className = "auth-field__label-row";
  const passLabel = document.createElement("label");
  passLabel.className = "auth-field__label";
  passLabel.htmlFor = "auth-password-input";
  passLabel.textContent = "Passphrase";
  const passHint = document.createElement("span");
  passHint.className = "auth-field__hint";
  passHint.textContent = "At least 4 characters";
  passLabelRow.append(passLabel, passHint);

  const passwordInput = document.createElement("input");
  passwordInput.id = "auth-password-input";
  passwordInput.type = "password";
  passwordInput.className = "auth-field__input";
  passwordInput.placeholder = "••••••••";
  passwordInput.maxLength = 72;
  passwordInput.required = true;
  passField.append(passLabelRow, passwordInput);

  // House Crest picker (Register only)
  const crestField = document.createElement("div");
  crestField.className = "auth-field";
  const crestLabelRow = document.createElement("div");
  crestLabelRow.className = "auth-field__label-row";
  const crestLabel = document.createElement("span");
  crestLabel.className = "auth-field__label";
  crestLabel.textContent = "Noble House Crest";
  const crestHint = document.createElement("span");
  crestHint.className = "auth-field__hint";
  crestHint.textContent = AVATAR_CRESTS[selectedAvatarId].name;
  crestLabelRow.append(crestLabel, crestHint);

  const crestGrid = buildCrestPicker(selectedAvatarId, (id) => {
    selectedAvatarId = id;
    crestHint.textContent = `${getAvatarCrest(id).name} · "${getAvatarCrest(id).motto}"`;
  });
  crestField.append(crestLabelRow, crestGrid);

  // Submit button
  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.className = "btn btn-gold btn-lg btn-block";

  const footerNote = document.createElement("p");
  footerNote.className = "auth-footer-note";
  footerNote.textContent =
    "Your career stats, bluff percentage, achievements, and XP are recorded automatically after every match.";

  form.append(errorBox, userField, displayField, passField, crestField, submitBtn);
  body.append(tabs, form, footerNote);
  dialog.append(header, body);

  const syncTabUI = () => {
    const isRegister = activeTab === "register";
    loginTabBtn.classList.toggle("is-active", !isRegister);
    loginTabBtn.setAttribute("aria-selected", String(!isRegister));
    registerTabBtn.classList.toggle("is-active", isRegister);
    registerTabBtn.setAttribute("aria-selected", String(isRegister));

    title.textContent = isRegister ? "Claim Your House Crest" : "Enter the Sovereign Court";
    subtitle.textContent = isRegister
      ? "Register a persistent noble dossier to climb the standings."
      : "Sign in to load your career statistics, honors, and rank.";

    displayField.style.display = isRegister ? "" : "none";
    crestField.style.display = isRegister ? "" : "none";
    userHint.style.display = isRegister ? "" : "none";
    passHint.style.display = isRegister ? "" : "none";
    passwordInput.autocomplete = isRegister ? "new-password" : "current-password";
    submitBtn.textContent = isRegister ? "Forge Account & Enter Court" : "Sign In to Court";
    showError("");
  };

  loginTabBtn.addEventListener("click", () => {
    if (activeTab === "login" || submitting) return;
    soundFX.playClick();
    activeTab = "login";
    syncTabUI();
    usernameInput.focus();
  });

  registerTabBtn.addEventListener("click", () => {
    if (activeTab === "register" || submitting) return;
    soundFX.playClick();
    activeTab = "register";
    syncTabUI();
    usernameInput.focus();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return;

    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    const displayName = displayInput.value.trim() || username;

    if (!username || username.length < 3) {
      showError("Username must be at least 3 characters long.");
      usernameInput.focus();
      return;
    }
    if (activeTab === "register" && !/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      showError("Username may only contain letters, numbers, and underscores (3–20 chars).");
      usernameInput.focus();
      return;
    }
    if (!password || password.length < 4) {
      showError("Passphrase must be at least 4 characters.");
      passwordInput.focus();
      return;
    }

    submitting = true;
    showError("");
    submitBtn.disabled = true;
    submitBtn.textContent = activeTab === "register" ? "Forging Seal…" : "Authenticating…";

    try {
      const result =
        activeTab === "register"
          ? await authClient.register({
              username,
              password,
              displayName,
              avatarId: selectedAvatarId,
            })
          : await authClient.login({ username, password });

      if (!result.profile) {
        throw new Error("Server returned an unexpected account response.");
      }

      soundFX.playProof();
      closeAccountModal();
      if (typeof onAuthSuccess === "function") {
        onAuthSuccess(result.profile, result.token);
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : "Authentication failed.");
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent =
        activeTab === "register" ? "Forge Account & Enter Court" : "Sign In to Court";
    }
  });

  syncTabUI();
  mountAccountModal(dialog, "account-auth-title");
  usernameInput.focus();
}

/* ==========================================================================
   6. Career Dossier Modal (`openProfileModal`)
   ========================================================================== */

/**
 * Helper to create one KPI stat card for the 3x2 grid.
 */
function buildKpiCard({ variant, label, iconSvg, value, subtext }) {
  const card = document.createElement("div");
  card.className = `kpi-card kpi-card--${variant}`;

  const head = document.createElement("div");
  head.className = "kpi-card__head";

  const labelEl = document.createElement("span");
  labelEl.className = "kpi-card__label";
  labelEl.textContent = label;

  const iconEl = document.createElement("span");
  iconEl.className = "kpi-card__icon";
  iconEl.innerHTML = iconSvg;

  head.append(labelEl, iconEl);

  const valEl = document.createElement("div");
  valEl.className = "kpi-card__value";
  valEl.textContent = value;

  const subEl = document.createElement("div");
  subEl.className = "kpi-card__sub";
  subEl.textContent = subtext;

  card.append(head, valEl, subEl);
  return card;
}

/**
 * Helper to create a horizontal progress bar row inside Breakdown cards.
 */
function buildStatBarRow({
  label,
  subRight,
  pctText,
  fillPct,
  color,
  bright,
  emblemSvg = null,
  isFavorite = false,
}) {
  const row = document.createElement("div");
  row.className = "stat-bar-row";
  row.style.setProperty("--bar-color", color);
  row.style.setProperty("--bar-bright", bright);

  const meta = document.createElement("div");
  meta.className = "stat-bar-row__meta";

  const labelWrap = document.createElement("span");
  labelWrap.className = "stat-bar-row__label";

  if (emblemSvg) {
    const emb = document.createElement("span");
    emb.className = "stat-bar-row__emblem";
    emb.innerHTML = emblemSvg;
    labelWrap.appendChild(emb);
  }

  const labelText = document.createElement("span");
  labelText.textContent = label;
  labelWrap.appendChild(labelText);

  if (isFavorite) {
    const fav = document.createElement("span");
    fav.className = "fav-role-badge";
    const starWrap = document.createElement("span");
    starWrap.innerHTML = ICONS.star;
    const favText = document.createElement("span");
    favText.textContent = "Favorite";
    fav.append(starWrap, favText);
    labelWrap.appendChild(fav);
  }

  const nums = document.createElement("span");
  nums.className = "stat-bar-row__nums";

  const countSpan = document.createElement("span");
  countSpan.textContent = subRight;

  const pctSpan = document.createElement("span");
  pctSpan.className = "stat-bar-row__pct";
  pctSpan.textContent = pctText;

  nums.append(countSpan, pctSpan);
  meta.append(labelWrap, nums);

  const track = document.createElement("div");
  track.className = "stat-bar-track";
  const fill = document.createElement("div");
  fill.className = "stat-bar-fill";
  fill.style.width = `${Math.max(0, Math.min(100, Number(fillPct) || 0))}%`;
  track.appendChild(fill);

  row.append(meta, track);
  return row;
}

/**
 * Builds Tab 1: Overview KPIs & Breakdown Panels.
 */
function buildDossierOverviewPanel(profile) {
  const st = safeStats(profile);
  const panel = document.createElement("div");
  panel.className = "dossier-panel is-active";
  panel.dataset.dossierPanel = "overview";
  panel.setAttribute("role", "tabpanel");

  // 1. 6 Primary KPI Stat Cards Grid
  const kpiGrid = document.createElement("div");
  kpiGrid.className = "kpi-grid";

  const winSubParts = [`${st.gamesWon}W – ${st.gamesLost}L`];
  if (st.bestWinStreak > 0) winSubParts.push(`Best Streak ${st.bestWinStreak}`);
  if (st.perfectWins > 0) winSubParts.push(`${st.perfectWins} Perfect`);

  const bluffSub =
    st.roleClaimsMade > 0
      ? `${st.bluffsAttempted} bluffs of ${st.roleClaimsMade} role claims`
      : "No role claims recorded yet";

  const bluffSuccessVal =
    st.bluffsAttempted > 0 ? formatPct(st.bluffSuccessRatePct) : "—";
  const bluffSuccessSub =
    st.bluffsAttempted > 0
      ? `${st.bluffsSucceeded} succeeded · ${st.bluffsCaught} caught`
      : "Attempt a role bluff in court";

  const challengeVal =
    st.challengesMade > 0 ? formatPct(st.challengeAccuracyPct) : "—";
  const challengeSub =
    st.challengesMade > 0
      ? `${st.challengesWon} won · ${st.challengesLost} lost (${st.challengesMade} calls)`
      : "No challenges declared yet";

  const combatSub = `${st.coupsLaunched} Coups · ${st.assassinationsLanded} Assassinates · ${st.blocksSucceeded}/${st.blocksMade} Blocks`;

  const treasuryVal =
    st.gamesPlayed > 0 ? `${formatDecimal(st.avgCoinsPerGame, 1)} /g` : "0 /g";
  const treasurySub = `${formatNumber(st.coinsEarned)} coins · ${st.stealsSucceeded} Steals · ${formatNumber(st.totalTurnsPlayed)} turns`;

  kpiGrid.append(
    buildKpiCard({
      variant: "gold",
      label: "Win Percentage",
      iconSvg: ICONS.crown,
      value: st.gamesPlayed > 0 ? formatPct(st.winRatePct) : "—",
      subtext: st.gamesPlayed > 0 ? winSubParts.join(" · ") : "Complete a match to rank",
    }),
    buildKpiCard({
      variant: "violet",
      label: "Bluff Percentage",
      iconSvg: ICONS.mask,
      value: st.roleClaimsMade > 0 ? formatPct(st.bluffRatePct) : "—",
      subtext: bluffSub,
    }),
    buildKpiCard({
      variant: "emerald",
      label: "Bluff Success Rate",
      iconSvg: ICONS.sparkles,
      value: bluffSuccessVal,
      subtext: bluffSuccessSub,
    }),
    buildKpiCard({
      variant: "crimson",
      label: "Challenge Accuracy",
      iconSvg: ICONS.eye,
      value: challengeVal,
      subtext: challengeSub,
    }),
    buildKpiCard({
      variant: "amber",
      label: "Eliminations & Combat",
      iconSvg: ICONS.daggers,
      value: formatNumber(st.eliminationsScored),
      subtext: combatSub,
    }),
    buildKpiCard({
      variant: "cobalt",
      label: "Treasury Mastery",
      iconSvg: ICONS.coins,
      value: treasuryVal,
      subtext: treasurySub,
    }),
  );

  // 2. Breakdown Grid
  const breakdownGrid = document.createElement("div");
  breakdownGrid.className = "breakdown-grid";

  // 2A. Performance by Mode
  const modeCard = document.createElement("section");
  modeCard.className = "breakdown-card";
  const modeHead = document.createElement("div");
  modeHead.className = "breakdown-card__head";
  const modeTitle = document.createElement("h3");
  modeTitle.className = "breakdown-card__title";
  modeTitle.textContent = "Performance by Mode";
  const modeSub = document.createElement("span");
  modeSub.className = "breakdown-card__sub";
  modeSub.textContent = "Win Rate";
  modeHead.append(modeTitle, modeSub);

  const modeBars = document.createElement("div");
  modeBars.className = "stat-bars";
  const modeDefs = [
    { key: "solo", label: "Solo vs AI", color: "#d4af37", bright: "#f3d98b" },
    { key: "online", label: "Online Multiplayer", color: "#2563eb", bright: "#60a5fa" },
    { key: "pass_and_play", label: "Pass & Play", color: "#9333ea", bright: "#c084fc" },
  ];
  for (const m of modeDefs) {
    const rec = st.byMode[m.key] || { played: 0, won: 0 };
    const played = Number(rec.played) || 0;
    const won = Number(rec.won) || 0;
    const pct = played > 0 ? (won / played) * 100 : 0;
    modeBars.appendChild(
      buildStatBarRow({
        label: m.label,
        subRight: played > 0 ? `${won}W / ${played}G` : "0 games",
        pctText: played > 0 ? formatPct(pct) : "—",
        fillPct: pct,
        color: m.color,
        bright: m.bright,
      }),
    );
  }
  modeCard.append(modeHead, modeBars);

  // 2B. Performance vs Bot Tiers
  const botCard = document.createElement("section");
  botCard.className = "breakdown-card";
  const botHead = document.createElement("div");
  botHead.className = "breakdown-card__head";
  const botTitle = document.createElement("h3");
  botTitle.className = "breakdown-card__title";
  botTitle.textContent = "Performance vs. Bot Tiers";
  const botSub = document.createElement("span");
  botSub.className = "breakdown-card__sub";
  botSub.textContent = "AI Opposition";
  botHead.append(botTitle, botSub);

  const botBars = document.createElement("div");
  botBars.className = "stat-bars";
  const botDefs = [
    { key: "easy", label: "Easy Courtiers", color: "#059669", bright: "#34d399" },
    { key: "intermediate", label: "Intermediate Strategists", color: "#d97706", bright: "#fbbf24" },
    { key: "expert", label: "Expert Bayesian Masters", color: "#dc2626", bright: "#f87171" },
  ];
  for (const b of botDefs) {
    const rec = st.vsDifficulty[b.key] || { played: 0, won: 0 };
    const played = Number(rec.played) || 0;
    const won = Number(rec.won) || 0;
    const pct = played > 0 ? (won / played) * 100 : 0;
    botBars.appendChild(
      buildStatBarRow({
        label: b.label,
        subRight: played > 0 ? `${won}W / ${played}G` : "0 games",
        pctText: played > 0 ? formatPct(pct) : "—",
        fillPct: pct,
        color: b.color,
        bright: b.bright,
      }),
    );
  }
  botCard.append(botHead, botBars);

  // 2C. Role Claim Profile (Full-Width)
  const roleCard = document.createElement("section");
  roleCard.className = "breakdown-card breakdown-card--full";
  const roleHead = document.createElement("div");
  roleHead.className = "breakdown-card__head";
  const roleTitle = document.createElement("h3");
  roleTitle.className = "breakdown-card__title";
  roleTitle.textContent = "Role Claim Profile";

  const totalClaims = ALL_ROLES.reduce((sum, r) => sum + (st.rolesClaimed[r] || 0), 0);
  const roleSub = document.createElement("span");
  roleSub.className = "breakdown-card__sub";
  roleSub.textContent =
    totalClaims > 0
      ? `${formatNumber(totalClaims)} Total Role Claims & Blocks`
      : "Claim characters in court to build your signature profile";
  roleHead.append(roleTitle, roleSub);

  const roleBars = document.createElement("div");
  roleBars.className = "stat-bars";
  const maxRoleCount = Math.max(
    1,
    ...ALL_ROLES.map((r) => st.rolesClaimed[r] || 0),
  );

  for (const role of ALL_ROLES) {
    const meta = ROLE_CATALOG[role];
    const count = st.rolesClaimed[role] || 0;
    const sharePct = totalClaims > 0 ? (count / totalClaims) * 100 : 0;
    const relativeBarPct = totalClaims > 0 ? (count / maxRoleCount) * 100 : 0;

    roleBars.appendChild(
      buildStatBarRow({
        label: meta.title,
        subRight: `${formatNumber(count)} ${count === 1 ? "claim" : "claims"}`,
        pctText: totalClaims > 0 ? formatPct(sharePct) : "0%",
        fillPct: relativeBarPct,
        color: meta.accent,
        bright: meta.bright,
        emblemSvg: getRoleEmblemSvg(role, 14),
        isFavorite: Boolean(st.favoriteRole && st.favoriteRole === role && count > 0),
      }),
    );
  }

  roleCard.append(roleHead, roleBars);
  breakdownGrid.append(modeCard, botCard, roleCard);
  panel.append(kpiGrid, breakdownGrid);
  return panel;
}

/**
 * Builds Tab 2: Court Honors (Achievements) Grid.
 */
function buildDossierAchievementsPanel(profile) {
  const panel = document.createElement("div");
  panel.className = "dossier-panel";
  panel.dataset.dossierPanel = "achievements";
  panel.setAttribute("role", "tabpanel");

  const list = Array.isArray(profile.achievements) ? [...profile.achievements] : [];
  const unlockedCount = list.filter((a) => a.unlocked).length;
  const totalCount = list.length;

  const summary = document.createElement("div");
  summary.className = "ach-summary-bar";
  const sumLeft = document.createElement("span");
  sumLeft.textContent = `${unlockedCount} of ${totalCount} Court Honors Unlocked`;
  const sumRight = document.createElement("span");
  sumRight.className = "badge badge-gold";
  sumRight.textContent =
    totalCount > 0 ? `${formatPct((unlockedCount / totalCount) * 100)} Complete` : "0% Complete";
  summary.append(sumLeft, sumRight);

  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "dossier-empty";
    const icon = document.createElement("div");
    icon.className = "dossier-empty__icon";
    icon.innerHTML = ICONS.laurel;
    const title = document.createElement("div");
    title.className = "dossier-empty__title";
    title.textContent = "No Court Honors Listed Yet";
    const sub = document.createElement("div");
    sub.className = "dossier-empty__sub";
    sub.textContent = "Play matches to earn distinguished court achievements.";
    empty.append(icon, title, sub);
    panel.append(empty);
    return panel;
  }

  // Sort unlocked honors first, then closest-to-complete locked honors
  list.sort((a, b) => {
    if (Boolean(a.unlocked) !== Boolean(b.unlocked)) {
      return a.unlocked ? -1 : 1;
    }
    if (a.unlocked && b.unlocked) {
      return (Number(b.unlockedAt) || 0) - (Number(a.unlockedAt) || 0);
    }
    const ratioA = a.progressTarget > 0 ? a.progressCurrent / a.progressTarget : 0;
    const ratioB = b.progressTarget > 0 ? b.progressCurrent / b.progressTarget : 0;
    return ratioB - ratioA;
  });

  const grid = document.createElement("div");
  grid.className = "ach-grid";

  for (const ach of list) {
    const card = document.createElement("article");
    card.className = `ach-card ${ach.unlocked ? "is-unlocked" : "is-locked"}`;

    const iconWrap = document.createElement("div");
    iconWrap.className = "ach-card__icon";
    iconWrap.innerHTML = getAchievementIconSvg(ach.icon, ach.id);

    const body = document.createElement("div");
    body.className = "ach-card__body";

    const top = document.createElement("div");
    top.className = "ach-card__top";

    const titleEl = document.createElement("h4");
    titleEl.className = "ach-card__title";
    titleEl.textContent = ach.title || "Court Honor";

    const statusEl = document.createElement("span");
    statusEl.className = "ach-card__status";
    if (ach.unlocked) {
      const dateStr = formatShortDate(ach.unlockedAt);
      statusEl.textContent = dateStr ? `Unlocked · ${dateStr}` : "Unlocked";
    } else {
      statusEl.textContent = "Locked";
    }

    top.append(titleEl, statusEl);

    const descEl = document.createElement("p");
    descEl.className = "ach-card__desc";
    descEl.textContent = ach.description || "";

    body.append(top, descEl);

    if (!ach.unlocked) {
      const target = Math.max(1, Number(ach.progressTarget) || 1);
      const current = Math.max(0, Math.min(target, Number(ach.progressCurrent) || 0));
      const pct = (current / target) * 100;

      const progRow = document.createElement("div");
      progRow.className = "ach-card__progress";

      const bar = document.createElement("div");
      bar.className = "ach-card__bar";
      const fill = document.createElement("div");
      fill.className = "ach-card__bar-fill";
      fill.style.width = `${pct}%`;
      bar.appendChild(fill);

      const ratio = document.createElement("span");
      ratio.className = "ach-card__ratio";
      ratio.textContent = `${current} / ${target}`;

      progRow.append(bar, ratio);
      body.appendChild(progRow);
    }

    card.append(iconWrap, body);
    grid.appendChild(card);
  }

  panel.append(summary, grid);
  return panel;
}

/**
 * Builds Tab 3: Match History Ledger.
 */
function buildDossierHistoryPanel(profile) {
  const panel = document.createElement("div");
  panel.className = "dossier-panel";
  panel.dataset.dossierPanel = "history";
  panel.setAttribute("role", "tabpanel");

  const matches = Array.isArray(profile.recentMatches) ? profile.recentMatches : [];

  if (matches.length === 0) {
    const empty = document.createElement("div");
    empty.className = "dossier-empty";
    const icon = document.createElement("div");
    icon.className = "dossier-empty__icon";
    icon.innerHTML = ICONS.scroll;
    const title = document.createElement("div");
    title.className = "dossier-empty__title";
    title.textContent = "No Recorded Court Matches Yet";
    const sub = document.createElement("div");
    sub.className = "dossier-empty__sub";
    sub.textContent =
      "Complete any Solo, Online, or Pass & Play match while signed in to log your tactical ledger here.";
    empty.append(icon, title, sub);
    panel.appendChild(empty);
    return panel;
  }

  const listEl = document.createElement("div");
  listEl.className = "history-list";

  const makeMetric = (label, value) => {
    const wrap = document.createElement("div");
    wrap.className = "history-metric";
    const lbl = document.createElement("span");
    lbl.className = "history-metric__label";
    lbl.textContent = label;
    const val = document.createElement("span");
    val.className = "history-metric__val";
    val.textContent = value;
    wrap.append(lbl, val);
    return wrap;
  };

  for (const m of matches) {
    const row = document.createElement("article");
    row.className = `history-row ${m.won ? "history-row--win" : "history-row--loss"}`;

    const badge = document.createElement("span");
    badge.className = `history-badge ${m.won ? "history-badge--win" : "history-badge--loss"}`;
    badge.textContent = m.won ? "Victory" : "Exiled";

    const info = document.createElement("div");
    info.className = "history-row__info";

    const meta = document.createElement("div");
    meta.className = "history-row__meta";

    const modeTag = document.createElement("span");
    modeTag.className = "badge badge-muted";
    modeTag.textContent = formatPlayModeLabel(m.playMode);

    const summaryText = document.createElement("span");
    const playersLabel = `${Number(m.playerCount) || 2}P`;
    const turnsLabel = `${Number(m.turns) || 0} Turns`;
    const timeLabel = formatRelativeTime(m.timestamp);
    summaryText.textContent = [playersLabel, turnsLabel, timeLabel].filter(Boolean).join(" · ");

    meta.append(modeTag, summaryText);

    const oppEl = document.createElement("div");
    oppEl.className = "history-row__opponents";
    const opps = Array.isArray(m.opponents) && m.opponents.length > 0
      ? `vs. ${m.opponents.join(", ")}`
      : "Court session";
    oppEl.textContent = opps;
    oppEl.title = opps;

    info.append(meta, oppEl);

    const claims = Number(m.roleClaimsMade) || 0;
    const bluffsAtt = Number(m.bluffsAttempted) || 0;
    const bluffsSuc = Number(m.bluffsSucceeded) || 0;
    const chalMade = Number(m.challengesMade) || 0;
    const chalWon = Number(m.challengesWon) || 0;
    const elims = Number(m.eliminationsScored) || 0;

    const bluffPctMetric = makeMetric(
      "Bluff %",
      claims > 0 ? formatPct((bluffsAtt / claims) * 100) : "—",
    );
    const bluffSuccMetric = makeMetric(
      "Bluff Win",
      bluffsAtt > 0 ? `${bluffsSuc}/${bluffsAtt}` : "—",
    );
    const chalMetric = makeMetric(
      "Challenges",
      chalMade > 0 ? `${chalWon}/${chalMade}` : "—",
    );
    const elimMetric = makeMetric("Elims", String(elims));

    const xpBadge = document.createElement("span");
    xpBadge.className = "history-xp-badge";
    xpBadge.textContent = `+${Number(m.xpEarned) || 0} XP`;

    row.append(
      badge,
      info,
      bluffPctMetric,
      bluffSuccMetric,
      chalMetric,
      elimMetric,
      xpBadge,
    );
    listEl.appendChild(row);
  }

  panel.appendChild(listEl);
  return panel;
}

/**
 * Opens the full Career Dossier Modal for either the signed-in player or any rival.
 *
 * @param {object} options
 * @param {object} options.profile - PlayerProfile
 * @param {boolean} [options.isOwnProfile=false]
 * @param {() => void} [options.onLogout]
 * @param {(updatedProfile: object) => void} [options.onProfileUpdated]
 * @param {() => void} [options.onOpenLeaderboard]
 * @param {() => void} [options.onBack]
 */
export function openProfileModal({
  profile,
  isOwnProfile = false,
  onLogout = null,
  onProfileUpdated = null,
  onOpenLeaderboard = null,
  onBack = null,
} = {}) {
  if (!profile) return;

  let activeProfile = profile;
  let activeTabKey = "overview";

  const dialog = document.createElement("div");
  dialog.className = "account-dialog dossier-modal";

  const renderDossierContents = () => {
    dialog.innerHTML = "";

    const crest = getAvatarCrest(activeProfile.avatarId);
    const displayName = activeProfile.displayName || activeProfile.username || "Noble";
    const level = Number(activeProfile.level) || 1;
    const rankTitle = activeProfile.rankTitle || "Court Initiate";
    const curXp = Number(activeProfile.currentLevelXp) || 0;
    const nextXp = Math.max(1, Number(activeProfile.nextLevelXp) || 100);
    const pctXp = Math.max(
      0,
      Math.min(100, Number(activeProfile.levelProgressPct) || (curXp / nextXp) * 100),
    );
    const totalXp = Number(activeProfile.xp) || 0;

    // 1. Hero Career Banner
    const hero = document.createElement("header");
    hero.className = "dossier-hero";
    applyCrestVars(hero, activeProfile.avatarId);

    const heroTop = document.createElement("div");
    heroTop.className = "dossier-hero__top";

    const identity = document.createElement("div");
    identity.className = "dossier-hero__identity";

    const crestEl = document.createElement("div");
    crestEl.className = "dossier-hero__crest";
    crestEl.innerHTML = crest.sigilSvg;

    const titles = document.createElement("div");
    titles.className = "dossier-hero__titles";

    const nameRow = document.createElement("div");
    nameRow.className = "dossier-hero__name-row";

    const nameEl = document.createElement("h2");
    nameEl.id = "dossier-modal-title";
    nameEl.className = "dossier-hero__name";
    nameEl.textContent = displayName;

    const handleEl = document.createElement("span");
    handleEl.className = "dossier-hero__handle";
    handleEl.textContent = `@${activeProfile.username || "noble"}`;

    nameRow.append(nameEl, handleEl);

    const badgesRow = document.createElement("div");
    badgesRow.className = "dossier-hero__badges";

    const rankBadge = document.createElement("span");
    rankBadge.className = "dossier-rank-badge";
    const crownSpan = document.createElement("span");
    crownSpan.innerHTML = ICONS.crown;
    const rankText = document.createElement("span");
    rankText.textContent = rankTitle;
    rankBadge.append(crownSpan, rankText);

    const houseTag = document.createElement("span");
    houseTag.className = "dossier-house-tag";
    const memberSince = formatShortDate(activeProfile.createdAt);
    houseTag.textContent = memberSince
      ? `${crest.name} · Joined ${memberSince}`
      : crest.name;

    badgesRow.append(rankBadge, houseTag);
    titles.append(nameRow, badgesRow);
    identity.append(crestEl, titles);

    // Top-right action controls
    const actions = document.createElement("div");
    actions.className = "dossier-hero__actions";

    if (typeof onBack === "function") {
      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "btn btn-ghost btn-sm";
      const arrowSpan = document.createElement("span");
      arrowSpan.innerHTML = ICONS.arrowLeft;
      arrowSpan.firstElementChild?.setAttribute("width", "14");
      arrowSpan.firstElementChild?.setAttribute("height", "14");
      const backLbl = document.createElement("span");
      backLbl.textContent = "Standings";
      backBtn.append(arrowSpan, backLbl);
      backBtn.addEventListener("click", () => {
        soundFX.playClick();
        onBack();
      });
      actions.appendChild(backBtn);
    } else if (typeof onOpenLeaderboard === "function") {
      const lbBtn = document.createElement("button");
      lbBtn.type = "button";
      lbBtn.className = "btn btn-ghost btn-sm";
      const trophySpan = document.createElement("span");
      trophySpan.innerHTML = ICONS.trophy;
      trophySpan.firstElementChild?.setAttribute("width", "14");
      trophySpan.firstElementChild?.setAttribute("height", "14");
      const lbLbl = document.createElement("span");
      lbLbl.textContent = "Leaderboard";
      lbBtn.append(trophySpan, lbLbl);
      lbBtn.addEventListener("click", () => {
        soundFX.playClick();
        onOpenLeaderboard();
      });
      actions.appendChild(lbBtn);
    }

    let editPanel = null;
    if (isOwnProfile) {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-ghost btn-sm";
      const editIcon = document.createElement("span");
      editIcon.innerHTML = ICONS.edit;
      editIcon.firstElementChild?.setAttribute("width", "13");
      editIcon.firstElementChild?.setAttribute("height", "13");
      const editLbl = document.createElement("span");
      editLbl.textContent = "Edit";
      editBtn.append(editIcon, editLbl);
      editBtn.addEventListener("click", () => {
        soundFX.playClick();
        if (editPanel) {
          const willShow = editPanel.classList.contains("is-hidden");
          editPanel.classList.toggle("is-hidden", !willShow);
          if (willShow) {
            const inp = editPanel.querySelector("input");
            if (inp) inp.focus();
          }
        }
      });

      const signOutBtn = document.createElement("button");
      signOutBtn.type = "button";
      signOutBtn.className = "btn btn-crimson btn-sm";
      const soIcon = document.createElement("span");
      soIcon.innerHTML = ICONS.signOut;
      soIcon.firstElementChild?.setAttribute("width", "13");
      soIcon.firstElementChild?.setAttribute("height", "13");
      const soLbl = document.createElement("span");
      soLbl.textContent = "Sign Out";
      signOutBtn.append(soIcon, soLbl);
      signOutBtn.addEventListener("click", async () => {
        soundFX.playClick();
        signOutBtn.disabled = true;
        await authClient.logout();
        closeAccountModal();
        if (typeof onLogout === "function") {
          onLogout();
        }
      });

      actions.append(editBtn, signOutBtn);
    }

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "modal-close";
    closeBtn.setAttribute("aria-label", "Close career dossier");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => {
      soundFX.playClick();
      closeAccountModal();
    });
    actions.appendChild(closeBtn);

    heroTop.append(identity, actions);
    hero.appendChild(heroTop);

    // Inline Edit Name & House Crest Drawer (own profile only)
    if (isOwnProfile) {
      let draftAvatarId = Number(activeProfile.avatarId) || 0;
      let savingEdit = false;

      editPanel = document.createElement("form");
      editPanel.className = "dossier-edit-panel is-hidden";

      const editErr = document.createElement("div");
      editErr.className = "auth-error is-hidden";
      const editErrText = document.createElement("span");
      editErr.appendChild(editErrText);

      const editRow = document.createElement("div");
      editRow.className = "dossier-edit-panel__row";

      const nameField = document.createElement("div");
      nameField.className = "auth-field";
      const nameLbl = document.createElement("label");
      nameLbl.className = "auth-field__label";
      nameLbl.htmlFor = "dossier-edit-displayname";
      nameLbl.textContent = "Court Display Name";
      const nameInput = document.createElement("input");
      nameInput.id = "dossier-edit-displayname";
      nameInput.type = "text";
      nameInput.className = "auth-field__input";
      nameInput.maxLength = 24;
      nameInput.value = displayName;
      nameField.append(nameLbl, nameInput);

      const editBtns = document.createElement("div");
      editBtns.className = "dossier-edit-panel__actions";

      const cancelEditBtn = document.createElement("button");
      cancelEditBtn.type = "button";
      cancelEditBtn.className = "btn btn-ghost btn-sm";
      cancelEditBtn.textContent = "Cancel";
      cancelEditBtn.addEventListener("click", () => {
        soundFX.playClick();
        editPanel.classList.add("is-hidden");
      });

      const saveEditBtn = document.createElement("button");
      saveEditBtn.type = "submit";
      saveEditBtn.className = "btn btn-gold btn-sm";
      saveEditBtn.textContent = "Save Changes";

      editBtns.append(cancelEditBtn, saveEditBtn);
      editRow.append(nameField, editBtns);

      const crestPicker = buildCrestPicker(
        draftAvatarId,
        (id) => {
          draftAvatarId = id;
        },
        "dossier-edit-panel__crests",
      );

      editPanel.append(editErr, editRow, crestPicker);

      editPanel.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (savingEdit) return;
        const nextName = nameInput.value.trim();
        if (nextName.length < 2) {
          editErrText.textContent = "Display name must be at least 2 characters.";
          editErr.classList.remove("is-hidden");
          return;
        }
        savingEdit = true;
        saveEditBtn.disabled = true;
        saveEditBtn.textContent = "Saving…";
        editErr.classList.add("is-hidden");

        try {
          const updated = await authClient.updateProfile({
            displayName: nextName,
            avatarId: draftAvatarId,
          });
          if (updated) {
            activeProfile = updated;
          } else {
            activeProfile = {
              ...activeProfile,
              displayName: nextName,
              avatarId: draftAvatarId,
            };
          }
          soundFX.playProof();
          if (typeof onProfileUpdated === "function") {
            onProfileUpdated(activeProfile);
          }
          renderDossierContents();
        } catch (err) {
          editErrText.textContent =
            err instanceof Error ? err.message : "Unable to save profile changes.";
          editErr.classList.remove("is-hidden");
          savingEdit = false;
          saveEditBtn.disabled = false;
          saveEditBtn.textContent = "Save Changes";
        }
      });

      hero.appendChild(editPanel);
    }

    // Level Medallion & Animated XP Progress Bar
    const progressStrip = document.createElement("div");
    progressStrip.className = "dossier-progress-strip";

    const lvlMedallion = document.createElement("div");
    lvlMedallion.className = "dossier-level-medallion";
    const lvlEyebrow = document.createElement("span");
    lvlEyebrow.className = "dossier-level-medallion__eyebrow";
    lvlEyebrow.textContent = "LVL";
    const lvlNum = document.createElement("span");
    lvlNum.className = "dossier-level-medallion__num";
    lvlNum.textContent = String(level);
    lvlMedallion.append(lvlEyebrow, lvlNum);

    const xpWrap = document.createElement("div");
    xpWrap.className = "xp-bar-wrap";

    const xpMeta = document.createElement("div");
    xpMeta.className = "xp-meta";

    const xpPrimary = document.createElement("span");
    xpPrimary.className = "xp-meta__primary";
    xpPrimary.textContent = `${formatNumber(curXp)} / ${formatNumber(nextXp)} XP to Level ${level + 1}`;

    const xpSecondary = document.createElement("span");
    xpSecondary.className = "xp-meta__secondary";
    xpSecondary.textContent = `Total Career XP: ${formatNumber(totalXp)}`;

    xpMeta.append(xpPrimary, xpSecondary);

    const xpBar = document.createElement("div");
    xpBar.className = "xp-bar";
    const xpFill = document.createElement("div");
    xpFill.className = "xp-bar__fill";
    xpFill.style.width = "0%";
    xpBar.appendChild(xpFill);

    xpWrap.append(xpMeta, xpBar);
    progressStrip.append(lvlMedallion, xpWrap);
    hero.appendChild(progressStrip);

    // Animate XP fill cleanly after mount
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        xpFill.style.width = `${pctXp}%`;
      });
    });

    // 2. Sub-tabs Bar
    const tabBar = document.createElement("div");
    tabBar.className = "dossier-tabs";
    tabBar.setAttribute("role", "tablist");

    const achTotal = Array.isArray(activeProfile.achievements)
      ? activeProfile.achievements.length
      : 0;
    const achUnlocked =
      typeof activeProfile.unlockedAchievementCount === "number"
        ? activeProfile.unlockedAchievementCount
        : Array.isArray(activeProfile.achievements)
          ? activeProfile.achievements.filter((a) => a.unlocked).length
          : 0;
    const matchCount = Array.isArray(activeProfile.recentMatches)
      ? activeProfile.recentMatches.length
      : 0;

    const tabDefs = [
      { key: "overview", label: "Overview & Breakdown", count: null },
      { key: "achievements", label: "Court Honors", count: `${achUnlocked}/${achTotal}` },
      { key: "history", label: "Match History", count: String(matchCount) },
    ];

    const body = document.createElement("div");
    body.className = "account-dialog__body";

    const panels = {
      overview: buildDossierOverviewPanel(activeProfile),
      achievements: buildDossierAchievementsPanel(activeProfile),
      history: buildDossierHistoryPanel(activeProfile),
    };
    body.append(panels.overview, panels.achievements, panels.history);

    /** @type {Map<string, HTMLButtonElement>} */
    const tabButtons = new Map();

    const activateTab = (key, withSound = false) => {
      activeTabKey = key;
      if (withSound) soundFX.playClick();
      for (const [k, btn] of tabButtons.entries()) {
        const isOn = k === key;
        btn.classList.toggle("is-active", isOn);
        btn.setAttribute("aria-selected", String(isOn));
      }
      for (const [k, panelEl] of Object.entries(panels)) {
        panelEl.classList.toggle("is-active", k === key);
      }
    };

    for (const def of tabDefs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dossier-tab";
      btn.setAttribute("role", "tab");

      const lbl = document.createElement("span");
      lbl.textContent = def.label;
      btn.appendChild(lbl);

      if (def.count !== null) {
        const badge = document.createElement("span");
        badge.className = "dossier-tab__count";
        badge.textContent = def.count;
        btn.appendChild(badge);
      }

      btn.addEventListener("click", () => activateTab(def.key, true));
      tabButtons.set(def.key, btn);
      tabBar.appendChild(btn);
    }

    activateTab(activeTabKey, false);
    dialog.append(hero, tabBar, body);
  };

  renderDossierContents();
  mountAccountModal(dialog, "dossier-modal-title");
}

/* ==========================================================================
   7. Court Leaderboard Modal (`openLeaderboardModal`)
   ========================================================================== */

const LEADERBOARD_SORTS = Object.freeze([
  { key: "xp", label: "Rank / XP" },
  { key: "winRatePct", label: "Win %" },
  { key: "bluffRatePct", label: "Bluff %" },
  { key: "bluffSuccessRatePct", label: "Bluff Success %" },
  { key: "challengeAccuracyPct", label: "Challenge Acc %" },
  { key: "gamesPlayed", label: "Games" },
  { key: "eliminationsScored", label: "Eliminations" },
]);

function sortLeaderboardEntries(entries, sortKey) {
  const copy = [...entries];
  copy.sort((a, b) => {
    const av = Number(a[sortKey]) || 0;
    const bv = Number(b[sortKey]) || 0;
    if (bv !== av) return bv - av;
    // Sensible secondary tie-breakers
    if (sortKey !== "gamesPlayed") {
      const gpDiff = (Number(b.gamesPlayed) || 0) - (Number(a.gamesPlayed) || 0);
      if (gpDiff !== 0) return gpDiff;
    }
    return (Number(b.xp) || 0) - (Number(a.xp) || 0);
  });
  return copy;
}

/**
 * Opens the interactive High Court Leaderboard Modal.
 * Always fetches fresh data from `GET /api/leaderboard`.
 *
 * @param {object} [options]
 * @param {string | null} [options.currentAccountId=null]
 * @param {(profile: object, entry: object) => void} [options.onInspectProfile]
 */
export function openLeaderboardModal({
  currentAccountId = null,
  onInspectProfile = null,
} = {}) {
  let sortKey = "xp";
  /** @type {Array<object>} */
  let rawEntries = [];
  let loading = true;
  let errorMsg = "";

  const dialog = document.createElement("div");
  dialog.className = "account-dialog leaderboard-modal";

  // Header
  const header = document.createElement("div");
  header.className = "account-dialog__header";

  const titleWrap = document.createElement("div");
  titleWrap.className = "modal-title-wrap";

  const eyebrow = document.createElement("div");
  eyebrow.className = "modal-eyebrow";
  eyebrow.textContent = "High Court Standings";

  const title = document.createElement("h2");
  title.id = "leaderboard-modal-title";
  title.className = "modal-title";
  title.textContent = "Court Leaderboard";

  const subtitle = document.createElement("p");
  subtitle.className = "modal-subtitle";
  subtitle.textContent = "Select any noble row to inspect their complete Career Dossier.";

  titleWrap.append(eyebrow, title, subtitle);

  const headerActions = document.createElement("div");
  headerActions.style.display = "flex";
  headerActions.style.alignItems = "center";
  headerActions.style.gap = "8px";

  const refreshBtn = document.createElement("button");
  refreshBtn.type = "button";
  refreshBtn.className = "btn btn-ghost btn-sm";
  const refIcon = document.createElement("span");
  refIcon.innerHTML = ICONS.refresh;
  refIcon.firstElementChild?.setAttribute("width", "13");
  refIcon.firstElementChild?.setAttribute("height", "13");
  const refLbl = document.createElement("span");
  refLbl.textContent = "Refresh";
  refreshBtn.append(refIcon, refLbl);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "modal-close";
  closeBtn.setAttribute("aria-label", "Close leaderboard");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => {
    soundFX.playClick();
    closeAccountModal();
  });

  headerActions.append(refreshBtn, closeBtn);
  header.append(titleWrap, headerActions);

  // Sort Pill Controls Bar
  const controls = document.createElement("div");
  controls.className = "lb-controls";

  const sortBar = document.createElement("div");
  sortBar.className = "lb-sort-bar";

  const sortLabel = document.createElement("span");
  sortLabel.className = "lb-sort-label";
  sortLabel.textContent = "Sort by";
  sortBar.appendChild(sortLabel);

  /** @type {Map<string, HTMLButtonElement>} */
  const sortButtons = new Map();

  for (const s of LEADERBOARD_SORTS) {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = `lb-sort-pill${s.key === sortKey ? " is-active" : ""}`;
    pill.textContent = s.label;
    pill.addEventListener("click", () => {
      if (sortKey === s.key) return;
      soundFX.playClick();
      sortKey = s.key;
      for (const [k, b] of sortButtons.entries()) {
        b.classList.toggle("is-active", k === sortKey);
      }
      renderTableBody();
    });
    sortButtons.set(s.key, pill);
    sortBar.appendChild(pill);
  }

  const countPill = document.createElement("span");
  countPill.className = "badge badge-gold";
  countPill.textContent = "Loading…";

  controls.append(sortBar, countPill);

  // Scrollable Body
  const body = document.createElement("div");
  body.className = "account-dialog__body";

  const inspectRow = async (entry, tr) => {
    soundFX.playClick();
    tr.classList.add("is-loading");
    try {
      const fetchedProfile = await authClient.fetchPlayerProfile(entry.username || entry.id);
      if (typeof onInspectProfile === "function") {
        onInspectProfile(fetchedProfile, entry);
      } else {
        openProfileModal({
          profile: fetchedProfile,
          isOwnProfile: Boolean(currentAccountId && fetchedProfile.id === currentAccountId),
          onBack: () => openLeaderboardModal({ currentAccountId, onInspectProfile }),
        });
      }
    } catch (err) {
      tr.classList.remove("is-loading");
      subtitle.textContent =
        err instanceof Error ? err.message : "Could not load player dossier.";
    }
  };

  const renderTableBody = () => {
    body.innerHTML = "";

    if (loading) {
      const box = document.createElement("div");
      box.className = "lb-state-box";
      const spinner = document.createElement("div");
      spinner.className = "lb-spinner";
      const msg = document.createElement("p");
      msg.textContent = "Retrieving High Court standings…";
      box.append(spinner, msg);
      body.appendChild(box);
      return;
    }

    if (errorMsg) {
      const box = document.createElement("div");
      box.className = "lb-state-box";
      const errText = document.createElement("p");
      errText.style.color = "#fca5a5";
      errText.textContent = errorMsg;
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn btn-gold btn-sm";
      retryBtn.textContent = "Retry";
      retryBtn.addEventListener("click", () => {
        soundFX.playClick();
        void loadLeaderboard();
      });
      box.append(errText, retryBtn);
      body.appendChild(box);
      return;
    }

    if (rawEntries.length === 0) {
      const empty = document.createElement("div");
      empty.className = "dossier-empty";
      const icon = document.createElement("div");
      icon.className = "dossier-empty__icon";
      icon.innerHTML = ICONS.trophy;
      const heading = document.createElement("div");
      heading.className = "dossier-empty__title";
      heading.textContent = "The Sovereign Court Standings Await";
      const sub = document.createElement("div");
      sub.className = "dossier-empty__sub";
      sub.textContent =
        "Create an account and complete matches to claim the #1 seat on the leaderboard.";
      empty.append(icon, heading, sub);
      body.appendChild(empty);
      return;
    }

    const sorted = sortLeaderboardEntries(rawEntries, sortKey);

    const tableWrap = document.createElement("div");
    tableWrap.className = "lb-table-wrap";

    const table = document.createElement("table");
    table.className = "lb-table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");

    const columns = [
      { key: "rank", label: "#", num: false },
      { key: "noble", label: "Noble", num: false },
      { key: "gamesPlayed", label: "Games", num: true },
      { key: "winRatePct", label: "Win %", num: true },
      { key: "bluffRatePct", label: "Bluff %", num: true },
      { key: "bluffSuccessRatePct", label: "Bluff Win %", num: true },
      { key: "challengeAccuracyPct", label: "Chal. Acc", num: true },
      { key: "eliminationsScored", label: "Elims", num: true },
      { key: "xp", label: "XP", num: true },
      { key: "action", label: "", num: true },
    ];

    const sortableKeys = new Set(LEADERBOARD_SORTS.map((s) => s.key));

    for (const col of columns) {
      const th = document.createElement("th");
      if (col.num) th.classList.add("is-num");
      if (sortableKeys.has(col.key)) {
        th.classList.add("is-sortable");
        th.title = `Sort by ${col.label}`;
        th.addEventListener("click", () => {
          if (sortKey === col.key) return;
          soundFX.playClick();
          sortKey = col.key;
          for (const [k, b] of sortButtons.entries()) {
            b.classList.toggle("is-active", k === sortKey);
          }
          renderTableBody();
        });
      }
      if (col.key === sortKey) th.classList.add("is-sorted");
      th.textContent = col.label;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);

    const tbody = document.createElement("tbody");

    sorted.forEach((entry, idx) => {
      const displayRank = idx + 1;
      const isMe = Boolean(currentAccountId && entry.id === currentAccountId);

      const tr = document.createElement("tr");
      if (isMe) tr.classList.add("is-current-user");
      tr.tabIndex = 0;
      tr.setAttribute(
        "aria-label",
        `Inspect dossier for ${entry.displayName || entry.username}`,
      );

      tr.addEventListener("click", () => {
        void inspectRow(entry, tr);
      });
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          void inspectRow(entry, tr);
        }
      });

      // # Rank medal
      const tdRank = document.createElement("td");
      const medal = document.createElement("span");
      medal.className =
        displayRank <= 3
          ? `lb-rank-medal lb-rank-medal--${displayRank}`
          : "lb-rank-medal";
      medal.textContent = `#${displayRank}`;
      tdRank.appendChild(medal);

      // Noble identity
      const tdPlayer = document.createElement("td");
      const cell = document.createElement("div");
      cell.className = "lb-player-cell";

      const crestWrap = document.createElement("span");
      crestWrap.className = "lb-player-crest";
      const crest = applyCrestVars(crestWrap, entry.avatarId);
      crestWrap.innerHTML = crest.sigilSvg;

      const info = document.createElement("div");
      info.className = "lb-player-info";

      const nameRow = document.createElement("div");
      nameRow.className = "lb-player-name-row";

      const nameEl = document.createElement("span");
      nameEl.className = "lb-player-name";
      nameEl.textContent = entry.displayName || entry.username || "Noble";

      const lvlPill = document.createElement("span");
      lvlPill.className = "account-pill__lvl";
      lvlPill.textContent = `LV ${Number(entry.level) || 1}`;

      nameRow.append(nameEl, lvlPill);

      if (isMe) {
        const youBadge = document.createElement("span");
        youBadge.className = "badge badge-gold";
        youBadge.textContent = "YOU";
        nameRow.appendChild(youBadge);
      }

      const subLine = document.createElement("div");
      subLine.className = "lb-player-sub";
      const parts = [entry.rankTitle || "Court Initiate"];
      if (entry.username) parts.push(`@${entry.username}`);
      if (entry.favoriteRole) parts.push(`Fav: ${entry.favoriteRole}`);
      subLine.textContent = parts.join(" · ");

      info.append(nameRow, subLine);
      cell.append(crestWrap, info);
      tdPlayer.appendChild(cell);

      // Numeric stat cells
      const makeNumTd = (colKey, text) => {
        const td = document.createElement("td");
        td.className = "is-num";
        if (colKey === sortKey) td.classList.add("is-sorted-col");
        td.textContent = text;
        return td;
      };

      const gamesPlayed = Number(entry.gamesPlayed) || 0;
      const tdGames = makeNumTd("gamesPlayed", formatNumber(gamesPlayed));
      const tdWin = makeNumTd(
        "winRatePct",
        gamesPlayed > 0 ? formatPct(entry.winRatePct) : "—",
      );
      const tdBluff = makeNumTd(
        "bluffRatePct",
        gamesPlayed > 0 ? formatPct(entry.bluffRatePct) : "—",
      );
      const tdBluffWin = makeNumTd(
        "bluffSuccessRatePct",
        gamesPlayed > 0 ? formatPct(entry.bluffSuccessRatePct) : "—",
      );
      const tdChal = makeNumTd(
        "challengeAccuracyPct",
        gamesPlayed > 0 ? formatPct(entry.challengeAccuracyPct) : "—",
      );
      const tdElims = makeNumTd(
        "eliminationsScored",
        formatNumber(entry.eliminationsScored),
      );
      const tdXp = makeNumTd("xp", formatNumber(entry.xp));

      // Inspect affordance column
      const tdInspect = document.createElement("td");
      tdInspect.className = "is-num";
      const cue = document.createElement("span");
      cue.className = "lb-inspect-cue";
      const cueTxt = document.createElement("span");
      cueTxt.textContent = "Dossier";
      const cueArr = document.createElement("span");
      cueArr.innerHTML = ICONS.arrowRight;
      cueArr.firstElementChild?.setAttribute("width", "12");
      cueArr.firstElementChild?.setAttribute("height", "12");
      cue.append(cueTxt, cueArr);
      tdInspect.appendChild(cue);

      tr.append(
        tdRank,
        tdPlayer,
        tdGames,
        tdWin,
        tdBluff,
        tdBluffWin,
        tdChal,
        tdElims,
        tdXp,
        tdInspect,
      );
      tbody.appendChild(tr);
    });

    table.append(thead, tbody);
    tableWrap.appendChild(table);
    body.appendChild(tableWrap);
  };

  const loadLeaderboard = async () => {
    loading = true;
    errorMsg = "";
    refreshBtn.disabled = true;
    countPill.textContent = "Loading…";
    renderTableBody();

    try {
      rawEntries = await authClient.fetchLeaderboard();
      loading = false;
      countPill.textContent = `${rawEntries.length} ${rawEntries.length === 1 ? "Noble" : "Nobles"}`;
    } catch (err) {
      loading = false;
      errorMsg =
        err instanceof Error ? err.message : "Failed to load Court Leaderboard.";
      countPill.textContent = "Unavailable";
    } finally {
      refreshBtn.disabled = false;
      renderTableBody();
    }
  };

  refreshBtn.addEventListener("click", () => {
    soundFX.playClick();
    void loadLeaderboard();
  });

  dialog.append(header, controls, body);
  mountAccountModal(dialog, "leaderboard-modal-title");
  void loadLeaderboard();
}

/* ==========================================================================
   8. Post-Match Career Progress Card (`createDebriefCareerCard`)
   ========================================================================== */

/**
 * Returns a ready-to-mount `.debrief-career` DOM element for the Victory /
 * Match Debrief modal displaying XP earned, breakdown pills, animated XP bar,
 * celebratory LEVEL UP ribbon, and newly unlocked Court Honors.
 *
 * @param {object} delta - MatchProgressDelta
 * @returns {HTMLElement}
 */
export function createDebriefCareerCard(delta) {
  const card = document.createElement("section");
  card.className = "debrief-career";
  card.setAttribute("aria-label", "Post-match career progression");

  if (!delta || typeof delta !== "object") {
    return card;
  }

  const prof = delta.profile || {};
  const crest = getAvatarCrest(prof.avatarId ?? 0);
  const displayName = delta.displayName || prof.displayName || delta.username || "Noble";
  const newLevel = Number(delta.newLevel ?? prof.level) || 1;
  const prevLevel = Number(delta.previousLevel ?? newLevel) || newLevel;
  const rankTitle = delta.rankTitle || prof.rankTitle || "Court Initiate";
  const xpEarned = Number(delta.xpEarned) || 0;

  // 1. Top XP Header Row
  const topRow = document.createElement("div");
  topRow.className = "debrief-xp-row";

  const left = document.createElement("div");
  left.className = "debrief-xp-row__left";

  const crestEl = document.createElement("span");
  crestEl.className = "lb-player-crest";
  applyCrestVars(crestEl, prof.avatarId ?? 0);
  crestEl.innerHTML = crest.sigilSvg;

  const titles = document.createElement("div");
  titles.className = "debrief-xp-row__titles";

  const eyebrow = document.createElement("span");
  eyebrow.className = "debrief-xp-row__eyebrow";
  eyebrow.textContent = "Career Progression";

  const nameEl = document.createElement("span");
  nameEl.className = "debrief-xp-row__name";
  nameEl.textContent = `${displayName} · ${rankTitle}`;

  titles.append(eyebrow, nameEl);
  left.append(crestEl, titles);

  const right = document.createElement("div");
  right.className = "debrief-xp-row__right";

  const lvlBadge = document.createElement("span");
  lvlBadge.className = "account-pill__lvl";
  lvlBadge.textContent =
    delta.leveledUp && newLevel > prevLevel
      ? `LV ${prevLevel} → ${newLevel}`
      : `LV ${newLevel}`;

  const gainBadge = document.createElement("span");
  gainBadge.className = "debrief-xp-gain";
  gainBadge.textContent = `+${formatNumber(xpEarned)} XP`;

  right.append(lvlBadge, gainBadge);
  topRow.append(left, right);
  card.appendChild(topRow);

  // 2. Celebratory LEVEL UP Ribbon (if leveled up)
  if (delta.leveledUp) {
    const ribbon = document.createElement("div");
    ribbon.className = "debrief-levelup";

    const badge = document.createElement("span");
    badge.className = "debrief-levelup__badge";
    const crownIcon = document.createElement("span");
    crownIcon.innerHTML = ICONS.crown;
    crownIcon.firstElementChild?.setAttribute("width", "16");
    crownIcon.firstElementChild?.setAttribute("height", "16");
    const lvlUpTxt = document.createElement("span");
    lvlUpTxt.textContent = "LEVEL UP!";
    badge.append(crownIcon, lvlUpTxt);

    const detail = document.createElement("span");
    detail.className = "debrief-levelup__detail";
    detail.textContent = `Ascended to Level ${newLevel} · ${rankTitle}`;

    ribbon.append(badge, detail);
    card.appendChild(ribbon);
  }

  // 3. Animated XP Bar
  const curXp = Number(prof.currentLevelXp) || 0;
  const nextXp = Math.max(1, Number(prof.nextLevelXp) || 100);
  const targetPct = Math.max(
    0,
    Math.min(100, Number(prof.levelProgressPct) || (curXp / nextXp) * 100),
  );
  const startPct = delta.leveledUp
    ? 0
    : Math.max(0, Math.min(targetPct, ((curXp - xpEarned) / nextXp) * 100));

  const barWrap = document.createElement("div");
  barWrap.className = "debrief-xp-bar-wrap";

  const bar = document.createElement("div");
  bar.className = "debrief-xp-bar";
  const fill = document.createElement("div");
  fill.className = "debrief-xp-bar__fill";
  fill.style.width = `${startPct}%`;
  bar.appendChild(fill);

  const meta = document.createElement("div");
  meta.className = "xp-meta";
  const metaLeft = document.createElement("span");
  metaLeft.className = "xp-meta__primary";
  metaLeft.textContent = `${formatNumber(curXp)} / ${formatNumber(nextXp)} XP`;
  const metaRight = document.createElement("span");
  metaRight.className = "xp-meta__secondary";
  metaRight.textContent = `Total ${formatNumber(prof.xp ?? 0)} XP`;
  meta.append(metaLeft, metaRight);

  barWrap.append(bar, meta);
  card.appendChild(barWrap);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      fill.style.width = `${targetPct}%`;
    });
  });

  // 4. XP Breakdown Pills
  if (Array.isArray(delta.xpBreakdown) && delta.xpBreakdown.length > 0) {
    const pills = document.createElement("div");
    pills.className = "debrief-xp-pills";

    for (const item of delta.xpBreakdown) {
      if (!item || !Number(item.amount)) continue;
      const pill = document.createElement("span");
      pill.className = "debrief-xp-pill";

      const lbl = document.createElement("span");
      lbl.textContent = String(item.label || "Match Bonus");

      const amt = document.createElement("span");
      amt.className = "debrief-xp-pill__amt";
      amt.textContent = `+${formatNumber(item.amount)}`;

      pill.append(lbl, amt);
      pills.appendChild(pill);
    }

    if (pills.childElementCount > 0) {
      card.appendChild(pills);
    }
  }

  // 5. Newly Unlocked Achievements Strip
  const unlocked = Array.isArray(delta.newlyUnlockedAchievements)
    ? delta.newlyUnlockedAchievements
    : [];

  if (unlocked.length > 0) {
    const strip = document.createElement("div");
    strip.className = "debrief-ach-strip";

    const stripLabel = document.createElement("div");
    stripLabel.className = "debrief-ach-strip__label";
    const sparkSpan = document.createElement("span");
    sparkSpan.innerHTML = ICONS.sparkles;
    sparkSpan.firstElementChild?.setAttribute("width", "13");
    sparkSpan.firstElementChild?.setAttribute("height", "13");
    const stripText = document.createElement("span");
    stripText.textContent =
      unlocked.length === 1 ? "New Court Honor Unlocked" : `${unlocked.length} New Court Honors Unlocked`;
    stripLabel.append(sparkSpan, stripText);

    const list = document.createElement("div");
    list.className = "debrief-ach-list";

    for (const ach of unlocked) {
      const med = document.createElement("div");
      med.className = "debrief-ach-medallion";

      const iconWrap = document.createElement("span");
      iconWrap.className = "debrief-ach-medallion__icon";
      iconWrap.innerHTML = getAchievementIconSvg(ach.icon, ach.id);

      const textWrap = document.createElement("span");
      textWrap.className = "debrief-ach-medallion__text";

      const t = document.createElement("span");
      t.className = "debrief-ach-medallion__title";
      t.textContent = ach.title || "Court Honor";

      const d = document.createElement("span");
      d.className = "debrief-ach-medallion__desc";
      d.textContent = ach.description || "";

      textWrap.append(t, d);
      med.append(iconWrap, textWrap);
      list.appendChild(med);
    }

    strip.append(stripLabel, list);
    card.appendChild(strip);
  }

  return card;
}
