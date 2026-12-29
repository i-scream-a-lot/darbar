/**
 * COUP: SOVEREIGN COURT — Kinetic Visual FX & Event Choreography Engine
 * Pure ES Module (zero external dependencies)
 */

import { CARD_BACK_URL, ROLE_CATALOG, getRoleEmblemSvg } from "./cardRenderer.js";
import { soundFX } from "./sound.js";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const CALLOUT_VARIANT_MAP = Object.freeze({
  challenge: "challenge",
  bluff: "bluff",
  proof: "proof",
  success: "proof",
  block: "block",
  coup: "coup",
  danger: "coup",
  eliminated: "coup",
  gold: "gold",
  neutral: "gold",
});

/**
 * Safely computes the viewport center of a DOM element.
 * @param {HTMLElement | null | undefined} el
 * @returns {{ x: number, y: number } | null}
 */
function getElementCenter(el) {
  if (!el || typeof el.getBoundingClientRect !== "function") return null;
  const rect = el.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) return null;
  return {
    x: rect.left + rect.width * 0.5,
    y: rect.top + rect.height * 0.5,
  };
}

/**
 * Quadratic Bezier point at t in [0, 1].
 */
function quadBezier(p0, p1, p2, t) {
  const inv = 1 - t;
  return inv * inv * p0 + 2 * inv * t * p1 + t * t * p2;
}

/**
 * Smooth easeOutCubic curve.
 */
function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Smooth easeInOutQuad curve.
 */
function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export class FXEngine {
  constructor() {
    /** @type {HTMLElement | null} */
    this.layerEl = null;
    /** @type {HTMLElement | null} */
    this._activeCalloutEl = null;
    /** @type {number | null} */
    this._calloutTimer = null;
    /** @type {HTMLElement | null} */
    this._activeBannerEl = null;
    /** @type {number | null} */
    this._bannerTimer = null;
    /** @type {number} */
    this._lastProcessedSeq = 0;
  }

  /**
   * Attaches the FX engine to the `#fx-layer` overlay element.
   * @param {HTMLElement | null} [layerEl]
   */
  init(layerEl = null) {
    if (layerEl instanceof HTMLElement) {
      this.layerEl = layerEl;
      return this.layerEl;
    }
    if (typeof document !== "undefined") {
      let existing = document.getElementById("fx-layer");
      if (!existing) {
        existing = document.createElement("div");
        existing.id = "fx-layer";
        existing.className = "fx-layer";
        existing.setAttribute("aria-hidden", "true");
        document.body.appendChild(existing);
      }
      this.layerEl = existing;
    }
    return this.layerEl;
  }

  /** @returns {HTMLElement | null} */
  _ensureLayer() {
    if (!this.layerEl || !this.layerEl.isConnected) {
      this.init();
    }
    return this.layerEl;
  }

  /**
   * Resets the processed event sequence cursor (call when starting/joining a new match).
   * @param {number} [lastSeq=0]
   */
  resetEventCursor(lastSeq = 0) {
    this._lastProcessedSeq = Number.isFinite(lastSeq) ? lastSeq : 0;
  }

  /**
   * Populates delicate rising golden candlelit embers inside a background container.
   * @param {HTMLElement | null} containerEl
   * @param {number} [count=16]
   */
  spawnEmbers(containerEl, count = 16) {
    if (!containerEl || typeof document === "undefined") return;

    // Remove only previously spawned embers so unrelated children stay untouched
    containerEl.querySelectorAll(".fx-ember").forEach((node) => node.remove());

    if (prefersReducedMotion()) return;

    const total = Math.max(0, Math.min(48, Math.round(count) || 0));
    const frag = document.createDocumentFragment();

    for (let i = 0; i < total; i++) {
      const ember = document.createElement("span");
      ember.className = "fx-ember anim-ember";

      const leftPct = (Math.random() * 96 + 2).toFixed(2);
      const bottomPct = (Math.random() * 68 - 6).toFixed(2);
      const sizePx = (2 + Math.random() * 3.2).toFixed(1);
      const opacity = (0.2 + Math.random() * 0.44).toFixed(2);
      const driftPx = ((Math.random() - 0.5) * 76).toFixed(1);
      const durSec = (5.8 + Math.random() * 7.2).toFixed(2);
      const delaySec = (-Math.random() * parseFloat(durSec)).toFixed(2);

      ember.style.left = `${leftPct}%`;
      ember.style.bottom = `${bottomPct}%`;
      ember.style.setProperty("--ember-size", `${sizePx}px`);
      ember.style.setProperty("--ember-opacity", opacity);
      ember.style.setProperty("--ember-drift", `${driftPx}px`);
      ember.style.setProperty("--ember-dur", `${durSec}s`);
      ember.style.animationDelay = `${delaySec}s`;

      frag.appendChild(ember);
    }

    containerEl.appendChild(frag);
  }

  /**
   * Spawns a subtle golden impact ring at the target viewport coordinates.
   * @param {number} x
   * @param {number} y
   */
  _spawnLandingRipple(x, y) {
    const layer = this._ensureLayer();
    if (!layer || prefersReducedMotion()) return;

    const ring = document.createElement("div");
    ring.className = "fx-coin-ripple";
    ring.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(0.45)`;
    ring.style.opacity = "0.9";
    layer.appendChild(ring);

    const start = performance.now();
    const dur = 360;

    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = easeOutCubic(p);
      const scale = 0.45 + eased * 1.45;
      ring.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      ring.style.opacity = String((1 - eased) * 0.85);
      if (p < 1) {
        requestAnimationFrame(tick);
      } else {
        ring.remove();
      }
    };
    requestAnimationFrame(tick);
  }

  /**
   * Animates shiny minted gold coin discs arching smoothly along a quadratic Bezier
   * trajectory from `fromEl` to `toEl`, synchronized with metallic coin audio.
   *
   * @param {HTMLElement | null} fromEl
   * @param {HTMLElement | null} toEl
   * @param {number} [count=2]
   * @param {{ silent?: boolean, durationMs?: number }} [options]
   */
  flyCoins(fromEl, toEl, count = 2, options = {}) {
    const coinCount = Math.max(1, Math.min(8, Math.round(count) || 1));

    if (!options.silent) {
      soundFX.playCoin(coinCount);
    }

    if (prefersReducedMotion()) return;

    const layer = this._ensureLayer();
    const startPt = getElementCenter(fromEl);
    const endPt = getElementCenter(toEl);
    if (!layer || !startPt || !endPt) return;

    const dx = endPt.x - startPt.x;
    const dy = endPt.y - startPt.y;
    const dist = Math.hypot(dx, dy);
    const baseArcLift = Math.max(44, Math.min(138, dist * 0.28 + 30));
    const baseDur = options.durationMs ?? Math.max(520, Math.min(780, 440 + dist * 0.38));

    for (let i = 0; i < coinCount; i++) {
      const staggerMs = i * 68;
      const spreadX = (Math.random() - 0.5) * 20;
      const spreadY = (Math.random() - 0.5) * 14;
      const arcBias = (i - (coinCount - 1) * 0.5) * 16;

      const sx = startPt.x + spreadX * 0.5;
      const sy = startPt.y + spreadY * 0.5;
      const ex = endPt.x + spreadX * 0.35;
      const ey = endPt.y + spreadY * 0.35;

      // Quadratic Bezier control point arched gracefully upward
      const cx = (sx + ex) * 0.5 + arcBias;
      const cy = Math.min(sy, ey) - baseArcLift - Math.random() * 18;
      const spinTurns = 540 + Math.random() * 240;

      setTimeout(() => {
        if (!layer.isConnected) return;
        const coin = document.createElement("div");
        coin.className = "fx-coin";
        coin.style.opacity = "0";
        layer.appendChild(coin);

        const t0 = performance.now();

        const step = (now) => {
          const raw = (now - t0) / baseDur;
          if (raw >= 1) {
            coin.remove();
            if (i === coinCount - 1) {
              this._spawnLandingRipple(endPt.x, endPt.y);
            }
            return;
          }

          const t = easeInOutQuad(raw);
          const x = quadBezier(sx, cx, ex, t);
          const y = quadBezier(sy, cy, ey, t);
          const scale = raw < 0.15
            ? 0.55 + (raw / 0.15) * 0.58
            : raw > 0.85
            ? 1.0 - ((raw - 0.85) / 0.15) * 0.42
            : 1.0 + Math.sin(raw * Math.PI) * 0.16;
          const opacity = raw < 0.1 ? raw / 0.1 : raw > 0.9 ? (1 - raw) / 0.1 : 1;
          const rotY = raw * spinTurns;

          coin.style.opacity = opacity.toFixed(3);
          coin.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotateY(${rotY.toFixed(1)}deg)`;

          requestAnimationFrame(step);
        };

        requestAnimationFrame(step);
      }, staggerMs);
    }
  }

  /**
   * Animates miniature gilded card-back(s) gliding smoothly between Court Deck and a Player seat.
   *
   * @param {HTMLElement | null} fromEl
   * @param {HTMLElement | null} toEl
   * @param {{ count?: number, delayMs?: number, durationMs?: number, silent?: boolean }} [options]
   */
  flyCard(fromEl, toEl, options = {}) {
    const cardCount = Math.max(1, Math.min(4, Math.round(options.count ?? 1)));
    const initialDelay = Math.max(0, options.delayMs ?? 0);

    if (!options.silent) {
      setTimeout(() => soundFX.playCardDeal(), initialDelay);
    }

    if (prefersReducedMotion()) return;

    const layer = this._ensureLayer();
    const startPt = getElementCenter(fromEl);
    const endPt = getElementCenter(toEl);
    if (!layer || !startPt || !endPt) return;

    const dx = endPt.x - startPt.x;
    const dy = endPt.y - startPt.y;
    const dist = Math.hypot(dx, dy);
    const dur = options.durationMs ?? Math.max(460, Math.min(680, 390 + dist * 0.34));
    const directionSign = dx >= 0 ? 1 : -1;

    for (let i = 0; i < cardCount; i++) {
      const stagger = initialDelay + i * 110;
      const sx = startPt.x;
      const sy = startPt.y;
      const ex = endPt.x + (i - (cardCount - 1) * 0.5) * 14;
      const ey = endPt.y;
      const cx = (sx + ex) * 0.5 + directionSign * 22;
      const cy = Math.min(sy, ey) - Math.max(38, dist * 0.22);

      setTimeout(() => {
        if (!layer.isConnected) return;

        const card = document.createElement("div");
        card.className = "fx-card-fly";
        card.style.backgroundImage = `url("${CARD_BACK_URL}")`;
        card.style.opacity = "0";
        layer.appendChild(card);

        const t0 = performance.now();

        const step = (now) => {
          const raw = (now - t0) / dur;
          if (raw >= 1) {
            card.remove();
            return;
          }

          const t = easeOutCubic(raw);
          const x = quadBezier(sx, cx, ex, t);
          const y = quadBezier(sy, cy, ey, t);
          const bank = Math.sin(raw * Math.PI) * 14 * directionSign;
          const scale = 0.82 + Math.sin(raw * Math.PI) * 0.28;
          const opacity = raw < 0.12 ? raw / 0.12 : raw > 0.86 ? (1 - raw) / 0.14 : 1;

          card.style.opacity = opacity.toFixed(3);
          card.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${bank.toFixed(1)}deg)`;

          requestAnimationFrame(step);
        };

        requestAnimationFrame(step);
      }, stagger);
    }
  }

  /**
   * Displays a brief, non-blocking theatrical center-screen callout banner
   * (CHALLENGED!, BLUFF CAUGHT!, PROOF REVEALED!, BLOCKED!, COUP!, ELIMINATED!).
   *
   * @param {object} config
   * @param {string} config.title
   * @param {string} [config.subtitle=""]
   * @param {string} [config.eyebrow=""]
   * @param {string} [config.variant="gold"]
   * @param {string | null} [config.role=null]
   * @param {number} [config.durationMs=1850]
   */
  showCallout({
    title,
    subtitle = "",
    eyebrow = "",
    variant = "gold",
    role = null,
    durationMs = 1850,
  } = {}) {
    const layer = this._ensureLayer();
    if (!layer || !title) return;

    // Cleanly replace any active callout so stacked banners never clutter the board
    if (this._calloutTimer !== null) {
      clearTimeout(this._calloutTimer);
      this._calloutTimer = null;
    }
    if (this._activeCalloutEl) {
      this._activeCalloutEl.remove();
      this._activeCalloutEl = null;
    }

    const theme = CALLOUT_VARIANT_MAP[variant] || "gold";
    const dur = Math.max(900, Number(durationMs) || 1850);

    const el = document.createElement("div");
    el.className = `fx-callout fx-callout--${theme}`;
    el.style.setProperty("--callout-dur", `${dur}ms`);
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");

    // Optional role crest + eyebrow header
    if (eyebrow || role) {
      const header = document.createElement("div");
      header.className = "fx-callout__header";

      if (role && ROLE_CATALOG[role]) {
        const emblem = document.createElement("span");
        emblem.className = "fx-callout__emblem";
        emblem.innerHTML = getRoleEmblemSvg(role, 18);
        header.appendChild(emblem);
      }

      if (eyebrow) {
        const eyebrowEl = document.createElement("div");
        eyebrowEl.className = "fx-callout__eyebrow";
        eyebrowEl.textContent = eyebrow;
        header.appendChild(eyebrowEl);
      }

      el.appendChild(header);
    }

    const titleEl = document.createElement("div");
    titleEl.className = "fx-callout__title";
    titleEl.textContent = title;
    el.appendChild(titleEl);

    if (subtitle) {
      const subEl = document.createElement("div");
      subEl.className = "fx-callout__subtitle";
      subEl.textContent = subtitle;
      el.appendChild(subEl);
    }

    layer.appendChild(el);
    this._activeCalloutEl = el;

    this._calloutTimer = window.setTimeout(() => {
      if (this._activeCalloutEl === el) {
        el.remove();
        this._activeCalloutEl = null;
      }
      this._calloutTimer = null;
    }, dur + 60);
  }

  /**
   * Displays a lighter floating role-claim pill at upper-center table for character actions.
   * @param {{ text: string, role?: string | null, durationMs?: number }} config
   */
  showRoleBanner({ text, role = null, durationMs = 1650 } = {}) {
    const layer = this._ensureLayer();
    if (!layer || !text) return;

    if (this._bannerTimer !== null) {
      clearTimeout(this._bannerTimer);
      this._bannerTimer = null;
    }
    if (this._activeBannerEl) {
      this._activeBannerEl.remove();
      this._activeBannerEl = null;
    }

    const dur = Math.max(900, Number(durationMs) || 1650);
    const meta = role && ROLE_CATALOG[role] ? ROLE_CATALOG[role] : null;

    const el = document.createElement("div");
    el.className = "fx-role-banner";
    el.style.setProperty("--banner-dur", `${dur}ms`);
    if (meta) {
      el.style.setProperty("--banner-accent", meta.accent);
      el.style.setProperty("--banner-glow", meta.glow);
    }

    if (meta) {
      const icon = document.createElement("span");
      icon.className = "fx-role-banner__icon";
      icon.innerHTML = getRoleEmblemSvg(meta.role, 16);
      el.appendChild(icon);
    }

    const label = document.createElement("span");
    label.textContent = text;
    el.appendChild(label);

    layer.appendChild(el);
    this._activeBannerEl = el;

    this._bannerTimer = window.setTimeout(() => {
      if (this._activeBannerEl === el) {
        el.remove();
        this._activeBannerEl = null;
      }
      this._bannerTimer = null;
    }, dur + 60);
  }

  /** Immediately clears all active callouts, banners, and particles (e.g. on returning to Lobby). */
  clearAll() {
    if (this._calloutTimer !== null) {
      clearTimeout(this._calloutTimer);
      this._calloutTimer = null;
    }
    if (this._activeCalloutEl) {
      this._activeCalloutEl.remove();
      this._activeCalloutEl = null;
    }
    if (this._bannerTimer !== null) {
      clearTimeout(this._bannerTimer);
      this._bannerTimer = null;
    }
    if (this._activeBannerEl) {
      this._activeBannerEl.remove();
      this._activeBannerEl = null;
    }
    const layer = this._ensureLayer();
    if (layer) {
      layer.innerHTML = "";
    }
  }

  /**
   * Reliably triggers a one-shot CSS animation class on any DOM element (seats, cards, badges).
   * @param {HTMLElement | null} el
   * @param {string} animClass
   * @param {number} [durationMs=720]
   */
  pulseElement(el, animClass, durationMs = 720) {
    if (!el || prefersReducedMotion()) return;
    el.classList.remove(animClass);
    // Force reflow so rapid repeated triggers restart smoothly
    void el.offsetWidth;
    el.classList.add(animClass);
    window.setTimeout(() => {
      el.classList.remove(animClass);
    }, durationMs);
  }

  /**
   * Processes newly arrived `GameEvent[]` from the server and choreographs flying coins,
   * flying cards, dramatic callout banners, seat shakes/flashes, and procedural soundFX
   * cleanly without spamming audio or stacking overlapping overlays.
   *
   * @param {Array<object>} events
   * @param {object} [context]
   * @param {(playerId: string) => HTMLElement | null} [context.getSeatEl]
   * @param {() => HTMLElement | null} [context.getTreasuryEl]
   * @param {() => HTMLElement | null} [context.getDeckEl]
   * @param {(playerId: string) => string} [context.getPlayerName]
   * @param {string | null} [context.viewerPlayerId]
   * @param {boolean} [context.force=false]
   */
  processGameEvents(events, context = {}) {
    if (!Array.isArray(events) || events.length === 0) return;

    const {
      getSeatEl = () => null,
      getTreasuryEl = () => null,
      getDeckEl = () => null,
      getPlayerName = (id) => id || "Player",
      viewerPlayerId = null,
      force = false,
    } = context;

    // Deduplicate events by monotonic sequence number
    const freshEvents = [];
    for (const ev of events) {
      if (!ev || typeof ev !== "object") continue;
      if (!force && typeof ev.seq === "number" && ev.seq <= this._lastProcessedSeq) {
        continue;
      }
      if (typeof ev.seq === "number" && ev.seq > this._lastProcessedSeq) {
        this._lastProcessedSeq = ev.seq;
      }
      freshEvents.push(ev);
    }

    if (freshEvents.length === 0) return;

    const resolveEndpoint = (endpointId) => {
      if (!endpointId) return null;
      if (endpointId === "treasury") return getTreasuryEl();
      return getSeatEl(endpointId);
    };

    // Inspect batch to avoid double-playing overlapping coin/coup sounds or flashing competing banners
    const hasCoinTransfer = freshEvents.some((e) => e.type === "coins_transferred");
    const hasElimination = freshEvents.some((e) => e.type === "player_eliminated");

    /** @type {{ priority: number, payload: object } | null} */
    let bestCallout = null;
    /** @type {{ text: string, role?: string | null } | null} */
    let pendingBanner = null;
    /** @type {{ priority: number, text: string } | null} */
    let bestAnnouncement = null;
    let playedSoundKeys = new Set();

    const considerCallout = (priority, payload) => {
      if (!bestCallout || priority >= bestCallout.priority) {
        bestCallout = { priority, payload };
      }
    };

    const considerAnnouncement = (priority, text) => {
      if (!text) return;
      if (!bestAnnouncement || priority >= bestAnnouncement.priority) {
        bestAnnouncement = { priority, text };
      }
    };

    const playOnce = (key, fn) => {
      if (playedSoundKeys.has(key)) return;
      playedSoundKeys.add(key);
      fn();
    };

    for (const ev of freshEvents) {
      switch (ev.type) {
        case "coins_transferred": {
          const fromEl = resolveEndpoint(ev.fromId);
          const toEl = resolveEndpoint(ev.toId);
          const amt = Math.max(1, Number(ev.amount) || 1);
          const silent = playedSoundKeys.has("coin");
          playedSoundKeys.add("coin");
          this.flyCoins(fromEl, toEl, amt, { silent });
          break;
        }

        case "card_swapped": {
          const seatEl = getSeatEl(ev.actorId);
          const deckEl = getDeckEl();
          this.flyCard(seatEl, deckEl, { count: 1, delayMs: 0, silent: false });
          this.flyCard(deckEl, seatEl, { count: 1, delayMs: 200, silent: true });
          playOnce("flip", () => soundFX.playCardFlip());
          break;
        }

        case "exchange_started": {
          const seatEl = getSeatEl(ev.actorId);
          const deckEl = getDeckEl();
          this.flyCard(deckEl, seatEl, { count: Math.min(2, ev.amount || 2) });
          break;
        }

        case "exchange_completed": {
          const seatEl = getSeatEl(ev.actorId);
          const deckEl = getDeckEl();
          this.flyCard(seatEl, deckEl, { count: Math.min(2, ev.amount || 2) });
          break;
        }

        case "action_declared": {
          const actorName = getPlayerName(ev.actorId);
          const targetName = ev.targetId ? getPlayerName(ev.targetId) : null;

          if (ev.action === "coup") {
            playOnce("coup", () => soundFX.playCoup());
            this.pulseElement(getSeatEl(ev.targetId), "anim-challenge-flash", 760);
            considerCallout(60, {
              eyebrow: "IMPERIAL DECREE · 7 COINS",
              title: "COUP!",
              subtitle: targetName
                ? `${actorName} strikes ${targetName}`
                : ev.message,
              variant: "coup",
              durationMs: 1750,
            });
            considerAnnouncement(
              60,
              targetName
                ? `${actorName} launches a Coup against ${targetName}!`
                : `${actorName} launches a Coup!`,
            );
          } else {
            // Avoid double coin sound if coins_transferred is already firing in the same batch
            const isCoinAction = ev.action === "income" || ev.action === "foreign_aid";
            if (!isCoinAction || !hasCoinTransfer) {
              playOnce(`action_${ev.action}`, () => soundFX.playAction(ev.action));
            }
            if (ev.action === "income") {
              considerAnnouncement(30, `${actorName} takes Income.`);
            } else if (ev.action === "foreign_aid") {
              considerAnnouncement(35, `${actorName} requests Foreign Aid.`);
            } else if (ev.action === "tax") {
              considerAnnouncement(40, `${actorName} claims Duke to Tax.`);
            } else if (ev.action === "exchange") {
              considerAnnouncement(40, `${actorName} claims Ambassador to Exchange.`);
            } else if (ev.action === "steal") {
              considerAnnouncement(
                42,
                targetName
                  ? `${actorName} claims Captain to Steal from ${targetName}.`
                  : `${actorName} claims Captain to Steal.`,
              );
            } else if (ev.action === "assassinate") {
              considerAnnouncement(
                48,
                targetName
                  ? `${actorName} claims Assassin to Assassinate ${targetName}!`
                  : `${actorName} claims Assassin!`,
              );
            }
            if (ev.role) {
              const targetSuffix = targetName ? ` → ${targetName}` : "";
              pendingBanner = {
                text: `${actorName} claims ${ev.role}${targetSuffix}`,
                role: ev.role,
              };
            }
          }
          break;
        }

        case "block_declared": {
          playOnce("block", () => soundFX.playBlock());
          const blockerName = getPlayerName(ev.actorId);
          this.pulseElement(getSeatEl(ev.actorId), "anim-challenge-flash", 620);
          considerCallout(55, {
            eyebrow: ev.role ? `${ev.role.toUpperCase()} COUNTER-ACTION` : "COUNTER-ACTION",
            title: "BLOCKED!",
            subtitle: ev.message || `${blockerName} blocks with ${ev.role || "Counter-Action"}`,
            variant: "block",
            role: ev.role || null,
            durationMs: 1650,
          });
          considerAnnouncement(
            55,
            `${blockerName} blocks with ${ev.role || "a counter-action"}!`,
          );
          break;
        }

        case "action_challenged":
        case "block_challenged": {
          playOnce("challenge", () => soundFX.playChallenge());
          const challengerName = getPlayerName(ev.actorId);
          this.pulseElement(getSeatEl(ev.actorId), "anim-challenge-flash", 720);
          this.pulseElement(getSeatEl(ev.targetId), "anim-challenge-flash", 720);
          considerCallout(70, {
            eyebrow: "COURT CHALLENGE",
            title: "CHALLENGED!",
            subtitle: ev.message,
            variant: "challenge",
            role: ev.role || null,
            durationMs: 1650,
          });
          considerAnnouncement(70, `${challengerName} challenges!`);
          break;
        }

        case "challenge_succeeded_bluff_caught": {
          playOnce("bluff_caught", () => soundFX.playBluffCaught());
          const blufferName = getPlayerName(ev.targetId);
          this.pulseElement(getSeatEl(ev.targetId), "anim-bluff-shake", 620);
          considerCallout(85, {
            eyebrow: "DECEPTION EXPOSED",
            title: "BLUFF CAUGHT!",
            subtitle: ev.message,
            variant: "bluff",
            role: ev.role || null,
            durationMs: 1900,
          });
          considerAnnouncement(85, `Bluff caught! ${blufferName} loses an influence.`);
          break;
        }

        case "challenge_failed_proof_revealed": {
          playOnce("proof", () => soundFX.playProof());
          const proverName = getPlayerName(ev.actorId);
          this.pulseElement(getSeatEl(ev.actorId), "anim-challenge-flash", 720);
          this.pulseElement(getSeatEl(ev.targetId), "anim-bluff-shake", 580);
          considerCallout(85, {
            eyebrow: ev.role ? `${ev.role.toUpperCase()} PROVEN` : "CLAIM VERIFIED",
            title: "PROOF REVEALED!",
            subtitle: ev.message,
            variant: "proof",
            role: ev.role || null,
            durationMs: 1900,
          });
          considerAnnouncement(85, `${proverName} reveals ${ev.role || "the card"}!`);
          break;
        }

        case "influence_lost": {
          playOnce("flip", () => soundFX.playCardFlip());
          this.pulseElement(getSeatEl(ev.actorId), "anim-bluff-shake", 600);
          break;
        }

        case "player_eliminated": {
          playOnce("coup", () => soundFX.playCoup());
          const elimName = getPlayerName(ev.actorId);
          this.pulseElement(getSeatEl(ev.actorId), "anim-bluff-shake", 680);
          considerCallout(92, {
            eyebrow: "SEAT VACATED",
            title: "ELIMINATED!",
            subtitle: ev.message,
            variant: "coup",
            durationMs: 2000,
          });
          considerAnnouncement(92, `${elimName} has been eliminated!`);
          break;
        }

        case "turn_started": {
          if (viewerPlayerId && ev.actorId === viewerPlayerId && !hasElimination) {
            playOnce("turn_bell", () => soundFX.playTurnBell());
            considerAnnouncement(20, "Your turn.");
          }
          break;
        }

        case "game_over": {
          playOnce("victory", () => soundFX.playVictory());
          considerCallout(100, {
            eyebrow: "SOVEREIGN COURT CLAIMED",
            title: "VICTORY!",
            subtitle: ev.message,
            variant: "gold",
            durationMs: 2500,
          });
          considerAnnouncement(100, ev.message || "Game over!");
          break;
        }

        default:
          break;
      }
    }

    if (bestCallout) {
      this.showCallout(bestCallout.payload);
    }
    if (bestAnnouncement) {
      soundFX.announce(bestAnnouncement.text);
    }
  }
}

export const fxEngine = new FXEngine();
export default fxEngine;
