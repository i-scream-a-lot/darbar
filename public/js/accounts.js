/**
 * DARBAR (दरबार) — Accounts, Career Stats Dossier, ELO Rating & Global Leaderboard
 */

import { escapeHtml } from "./animations.js";
import { getPlayerColor } from "./cardRenderer.js";

const TOKEN_KEY = "darbar_session_token";

export class AuthClient {
  constructor() {
    this.token = this._loadToken();
    this.account = null;
  }

  _loadToken() {
    try { return localStorage.getItem(TOKEN_KEY) || null; } catch { return null; }
  }

  _saveToken(token) {
    this.token = token || null;
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {}
  }

  authHeaders() {
    const h = { "content-type": "application/json" };
    if (this.token) h.authorization = `Bearer ${this.token}`;
    return h;
  }

  async restoreSession() {
    if (!this.token) return null;
    try {
      const res = await fetch("/api/auth/me", { headers: this.authHeaders() });
      if (!res.ok) {
        this._saveToken(null);
        this.account = null;
        return null;
      }
      const data = await res.json();
      this.account = data.account || null;
      return this.account;
    } catch {
      return null;
    }
  }

  async register({ username, password, displayName }) {
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password, displayName }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Registration failed.");
    this._saveToken(data.sessionToken);
    this.account = data.account;
    return data;
  }

  async login({ username, password }) {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Login failed.");
    this._saveToken(data.sessionToken);
    this.account = data.account;
    return data;
  }

  async logout() {
    try { await fetch("/api/auth/logout", { method: "POST", headers: this.authHeaders() }); } catch {}
    this._saveToken(null);
    this.account = null;
  }

  async fetchLeaderboard() {
    const res = await fetch("/api/leaderboard");
    const data = await res.json();
    return data.leaderboard || [];
  }
}

export const auth = new AuthClient();

export function openAuthModal({ onAuthChange, onToast }) {
  const root = document.getElementById("modal-root");
  if (!root) return;
  let mode = "login";

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) backdrop.remove(); });

  const render = () => {
    backdrop.innerHTML = `
      <div class="glass-panel modal-card modal-card--sm">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 class="panel-title" style="margin:0;">${mode === "login" ? "Sign In to Darbar" : "Create Court Account"}</h2>
          <button class="btn btn--sm btn--ghost" data-close-auth>Close</button>
        </div>
        <div class="mode-tabs" style="grid-template-columns:1fr 1fr;margin-bottom:14px;">
          <button class="mode-tab${mode === "login" ? " is-active" : ""}" data-sw="login">Sign In</button>
          <button class="mode-tab${mode === "register" ? " is-active" : ""}" data-sw="register">Register</button>
        </div>
        <form id="auth-form" style="display:grid;gap:12px;">
          <div class="field">
            <label>Username</label>
            <input name="username" required minlength="2" maxlength="20" placeholder="chanakya" />
          </div>
          ${mode === "register" ? `<div class="field"><label>Display Name</label><input name="displayName" maxlength="22" placeholder="Raja Arjun" /></div>` : ""}
          <div class="field">
            <label>Password</label>
            <input name="password" type="password" required minlength="4" placeholder="••••••" />
          </div>
          <div id="auth-err" style="color:#fda4af;font-size:12.5px;"></div>
          <button class="btn btn--gold btn--block" type="submit">${mode === "login" ? "Sign In" : "Create Account"}</button>
        </form>
      </div>
    `;
    backdrop.querySelector("[data-close-auth]").addEventListener("click", () => backdrop.remove());
    backdrop.querySelectorAll("[data-sw]").forEach((b) =>
      b.addEventListener("click", () => { mode = b.dataset.sw; render(); }),
    );
    backdrop.querySelector("#auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const errEl = backdrop.querySelector("#auth-err");
      errEl.textContent = "";
      try {
        if (mode === "login") {
          await auth.login({ username: String(fd.get("username")), password: String(fd.get("password")) });
        } else {
          await auth.register({
            username: String(fd.get("username")),
            password: String(fd.get("password")),
            displayName: String(fd.get("displayName") || fd.get("username")),
          });
        }
        onToast?.(`Welcome, ${auth.account.displayName}!`);
        onAuthChange?.(auth.account);
        backdrop.remove();
      } catch (err) {
        errEl.textContent = err.message;
      }
    });
  };
  render();
  root.innerHTML = "";
  root.appendChild(backdrop);
}

export function openProfileModal(profile, { onLogout, isOwn = false }) {
  const root = document.getElementById("modal-root");
  if (!root || !profile) return;
  const s = profile.stats;
  const c = getPlayerColor(profile.avatarId);
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) backdrop.remove(); });
  backdrop.innerHTML = `
    <div class="glass-panel modal-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;">
        <div>
          <span class="badge" style="border-color:${c.hex};color:${c.hex};">${escapeHtml(profile.ratingTier || "Unranked")} · ELO ${profile.rating ?? 1200}</span>
          <h2 class="panel-title" style="margin:6px 0 0;font-size:26px;">${escapeHtml(profile.displayName)} <span class="muted" style="font-size:14px;">@${escapeHtml(profile.username)}</span></h2>
          <div class="muted" style="font-size:12px;">Level ${profile.level} · ${escapeHtml(profile.rankTitle)} · Peak ELO ${profile.peakRating ?? 1200}</div>
        </div>
        <div style="display:flex;gap:8px;">
          ${isOwn ? `<button class="btn btn--sm btn--danger" id="btn-prof-logout">Sign Out</button>` : ""}
          <button class="btn btn--sm btn--ghost" data-close-prof>Close</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:16px;">
        ${[
          ["Win Rate", `${s.winRatePct}% (${s.gamesWon}/${s.gamesPlayed})`],
          ["Ranked", `${profile.rankedWon ?? 0}W / ${Math.max(0, (profile.rankedPlayed ?? 0) - (profile.rankedWon ?? 0))}L`],
          ["Bluff Rate", `${s.bluffRatePct}%`],
          ["Bluff Success", `${s.bluffSuccessRatePct}%`],
          ["Challenge Acc", `${s.challengeAccuracyPct}%`],
          ["Best Streak", `${s.bestWinStreak}`],
          ["Eliminations", `${s.eliminationsScored}`],
          ["Favorite Role", s.favoriteRole || "—"],
        ]
          .map(
            ([k, v]) => `<div class="seat-row" style="flex-direction:column;align-items:flex-start;gap:2px;"><span class="court-center__label">${k}</span><strong style="font-size:16px;color:var(--gold-pale);">${escapeHtml(v)}</strong></div>`,
          )
          .join("")}
      </div>

      <h3 style="margin:12px 0 8px;font-family:var(--font-serif);font-size:15px;color:var(--gold-bright);">Recent Matches</h3>
      <div style="display:grid;gap:6px;max-height:220px;overflow-y:auto;">
        ${profile.recentMatches?.length
          ? profile.recentMatches
              .slice(0, 10)
              .map(
                (m) => `
                  <div class="tracker-row">
                    <span>
                      <strong style="color:${m.won ? "var(--success)" : "#fb7185"};">${m.won ? "WIN" : "LOSS"}</strong>
                      · ${escapeHtml(m.playMode)} (${m.playerCount}P)
                      ${m.ratingDelta !== undefined ? `<span class="mono" style="color:${m.ratingDelta >= 0 ? "var(--success)" : "#fb7185"};">${m.ratingDelta >= 0 ? `+${m.ratingDelta}` : m.ratingDelta} ELO</span>` : ""}
                    </span>
                    <span class="muted mono">${m.turns}t · +${m.xpEarned} XP</span>
                  </div>`,
              )
              .join("")
          : `<div class="muted" style="font-size:13px;">No matches recorded yet.</div>`}
      </div>
    </div>
  `;
  backdrop.querySelector("[data-close-prof]").addEventListener("click", () => backdrop.remove());
  backdrop.querySelector("#btn-prof-logout")?.addEventListener("click", () => {
    backdrop.remove();
    onLogout?.();
  });
  root.innerHTML = "";
  root.appendChild(backdrop);
}

export async function openLeaderboardModal({ onInspectProfile }) {
  const root = document.getElementById("modal-root");
  if (!root) return;
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) backdrop.remove(); });
  backdrop.innerHTML = `<div class="glass-panel modal-card"><h2 class="panel-title">Global Darbar Leaderboard</h2><div class="muted">Loading rankings…</div></div>`;
  root.innerHTML = "";
  root.appendChild(backdrop);

  const rows = await auth.fetchLeaderboard();
  const card = backdrop.querySelector(".modal-card");
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
      <div>
        <div class="badge">Skill Ratings · SQLite Leaderboard</div>
        <h2 class="panel-title" style="margin:6px 0 0;">Grand Darbar Rankings</h2>
      </div>
      <button class="btn btn--sm btn--ghost" data-close-lb>Close</button>
    </div>
    <div style="overflow-x:auto;">
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="border-bottom:1px solid var(--gold-line);color:var(--sand-muted);text-align:left;">
            <th style="padding:8px;">#</th>
            <th style="padding:8px;">Player</th>
            <th style="padding:8px;">Tier</th>
            <th style="padding:8px;">ELO</th>
            <th style="padding:8px;">Win %</th>
            <th style="padding:8px;">Bluff %</th>
            <th style="padding:8px;">Chal %</th>
            <th style="padding:8px;">Games</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length
            ? rows
                .map(
                  (r) => `
                <tr data-pid="${escapeHtml(r.id)}" style="border-bottom:1px solid rgba(245,185,66,0.12);cursor:pointer;">
                  <td style="padding:8px;" class="mono">${r.rank}</td>
                  <td style="padding:8px;"><strong>${escapeHtml(r.displayName)}</strong></td>
                  <td style="padding:8px;"><span class="badge">${escapeHtml(r.ratingTier || "Unranked")}</span></td>
                  <td style="padding:8px;color:var(--gold-bright);" class="mono">${r.rating ?? 1200}</td>
                  <td style="padding:8px;" class="mono">${r.winRatePct}%</td>
                  <td style="padding:8px;" class="mono">${r.bluffRatePct}%</td>
                  <td style="padding:8px;" class="mono">${r.challengeAccuracyPct}%</td>
                  <td style="padding:8px;" class="mono">${r.gamesPlayed}</td>
                </tr>`,
                )
                .join("")
            : `<tr><td colspan="8" style="padding:18px;text-align:center;" class="muted">No ranked players yet — register & play your first match!</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
  card.querySelector("[data-close-lb]").addEventListener("click", () => backdrop.remove());
  card.querySelectorAll("tr[data-pid]").forEach((tr) =>
    tr.addEventListener("click", async () => {
      try {
        const res = await fetch(`/api/players/${encodeURIComponent(tr.dataset.pid)}`);
        const data = await res.json();
        if (data.profile) onInspectProfile?.(data.profile);
      } catch {}
    }),
  );
}
