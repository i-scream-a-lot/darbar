/**
 * DARBAR (दरबार) — Official Rulebook & Card Gallery Modal
 */

import { ALL_ROLES, ROLE_CATALOG, createCardElement } from "./cardRenderer.js";
import { escapeHtml } from "./animations.js";

export function openRulesModal() {
  const root = document.getElementById("modal-root");
  if (!root) return;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) backdrop.remove();
  });

  const card = document.createElement("div");
  card.className = "glass-panel modal-card";
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;">
      <div>
        <div class="badge badge--vetal">Official Rulebook</div>
        <h2 class="panel-title" style="margin:8px 0 0;font-size:26px;">Darbar (दरबार)</h2>
      </div>
      <button class="btn btn--ghost btn--sm" data-close-rules>Close</button>
    </div>

    <p class="muted" style="font-size:13.5px;line-height:1.55;margin-top:0;">
      <strong>2–6 players</strong> · <strong>20 cards</strong> (2–3P) or <strong>21 cards</strong> (4–6P with 1× <strong>Vetal</strong>).
      Start with <strong>2 Influence</strong> and <strong>2 coins</strong> from the <strong>Rajkosh</strong>.
      At <strong>10+ coins</strong>, you <em>must</em> launch <strong>Hathya (8c)</strong> or <strong>Balidhaan (10c, 4+P only)</strong>.
      Last player standing declares: <em>"Hoon main Samrat."</em>
    </p>

    <div class="gallery-grid" id="rules-gallery"></div>

    <div style="margin-top:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;font-size:12.5px;line-height:1.5;">
      <div class="gallery-card" style="text-align:left;">
        <strong style="color:var(--gold-bright);">Loot (2 Mantris)</strong>
        <p class="muted" style="margin:6px 0 0;">Requires 2+ Influence. Steal <strong>3 coins</strong> from 1 target, or <strong>1 coin</strong> from every player clockwise. Defenders with 2+ Influence may escape by claiming <strong>any named pair</strong>.</p>
      </div>
      <div class="gallery-card" style="text-align:left;">
        <strong style="color:#cbd5e1;">MaarKaat (Vetal · 5c · 4+P)</strong>
        <p class="muted" style="margin:6px 0 0;">5 coins stay in the Rajkosh even if caught bluffing. Name 1 role to purge clockwise. Lying about absence costs the purged card <strong>plus 1 extra Influence</strong>. Wrong challenges follow the penalty ladder.</p>
      </div>
      <div class="gallery-card" style="text-align:left;">
        <strong style="color:#fecdd3;">Balidhaan (Vetal · 10c · 4+P)</strong>
        <p class="muted" style="margin:6px 0 0;">Non-initiators may pay <strong>5 coins</strong> clockwise to escape. Everyone else <em>and</em> the initiator lose 1 Influence. If 0 players would survive, the initiator wins immediately (anti-draw)!</p>
      </div>
    </div>
  `;

  const gallery = card.querySelector("#rules-gallery");
  for (const role of ALL_ROLES) {
    const meta = ROLE_CATALOG[role];
    const box = document.createElement("div");
    box.className = "gallery-card";
    const cardEl = createCardElement({ role, size: "sm" });
    cardEl.style.margin = "0 auto 10px";
    box.appendChild(cardEl);
    const info = document.createElement("div");
    info.innerHTML = `
      <div style="font-family:var(--font-serif);color:var(--gold-pale);font-size:15px;">
        ${escapeHtml(meta.title)} <span style="font-family:var(--font-deva);font-size:12px;color:${meta.accent};">${escapeHtml(meta.hindi)}</span>
      </div>
      <div style="font-size:10.5px;color:var(--sand-dim);margin-bottom:6px;">${escapeHtml(meta.copies)} · ${escapeHtml(meta.epithet)}</div>
      <div style="font-size:11.5px;color:var(--ivory);">${escapeHtml(meta.actionSummary)}</div>
      <div style="font-size:11px;color:var(--sand-muted);margin-top:3px;">${escapeHtml(meta.blockSummary)}</div>
    `;
    box.appendChild(info);
    gallery.appendChild(box);
  }

  card.querySelector("[data-close-rules]").addEventListener("click", () => backdrop.remove());
  backdrop.appendChild(card);
  root.appendChild(backdrop);
}
