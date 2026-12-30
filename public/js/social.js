/**
 * DARBAR (दरबार) — Social Invite Studio (Instagram, Facebook, Web Share & Story Card PNG)
 */

import { escapeHtml } from "./animations.js";

let cachedFbAppId = null;

export async function loadSocialConfig() {
  try {
    const res = await fetch("/api/config");
    const data = await res.json();
    cachedFbAppId = data.facebookAppId || null;
  } catch {
    cachedFbAppId = null;
  }
}

export function buildInviteUrl({ roomCode = null, scheduleCode = null } = {}) {
  const base = window.location.origin;
  if (scheduleCode) return `${base}/?schedule=${encodeURIComponent(scheduleCode)}`;
  if (roomCode) return `${base}/?room=${encodeURIComponent(roomCode)}`;
  return base;
}

export function buildInviteText({ title = "Darbar", roomCode = null, scheduleCode = null, scheduledForMs = null } = {}) {
  const url = buildInviteUrl({ roomCode, scheduleCode });
  if (scheduleCode && scheduledForMs) {
    const when = new Date(scheduledForMs).toLocaleString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    return `You're invited to "${title}" in Darbar (दरबार) on ${when}! RSVP & join the royal court: ${url}`;
  }
  return `Join my Darbar (दरबार) game room ${roomCode ? `(${roomCode})` : ""} — claim the crown: "Hoon main Samrat." ${url}`;
}

/** Generates a 1080×1920 vertical Instagram/Facebook Story invite card PNG */
async function downloadStoryCard({ title, code, subtitle, url }) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");

  // Rich Mughal Obsidian-to-Plum gradient
  const bg = ctx.createLinearGradient(0, 0, 0, 1920);
  bg.addColorStop(0, "#140b24");
  bg.addColorStop(0.5, "#1f1230");
  bg.addColorStop(1, "#0b0712");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1920);

  // Ornate gold double frame
  ctx.strokeStyle = "#f5b942";
  ctx.lineWidth = 6;
  ctx.strokeRect(56, 56, 968, 1808);
  ctx.strokeStyle = "rgba(254, 243, 199, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(84, 84, 912, 1752);

  // Central emerald aura
  const glow = ctx.createRadialGradient(540, 820, 40, 540, 820, 460);
  glow.addColorStop(0, "rgba(16, 185, 129, 0.32)");
  glow.addColorStop(1, "rgba(16, 185, 129, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 300, 1080, 1040);

  // Try drawing Vetal / card back artwork in center
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = "/assets/cards/card-back.jpg";
    });
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(300, 520, 480, 700, 28);
    ctx.clip();
    ctx.drawImage(img, 300, 520, 480, 700);
    ctx.restore();
    ctx.strokeStyle = "#f5b942";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(300, 520, 480, 700, 28);
    ctx.stroke();
  } catch {
    // Artwork optional
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#f5b942";
  ctx.font = "700 42px Georgia, serif";
  ctx.fillText("दरबार  ·  INVITATION", 540, 240);

  ctx.fillStyle = "#fff8e7";
  ctx.font = "700 96px Georgia, serif";
  ctx.fillText("DARBAR", 540, 360);

  ctx.fillStyle = "#c2b29a";
  ctx.font = "500 36px system-ui, sans-serif";
  ctx.fillText(title.slice(0, 32), 540, 445);

  if (code) {
    ctx.fillStyle = "rgba(245, 185, 66, 0.16)";
    ctx.strokeStyle = "#f5b942";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(220, 1300, 640, 150, 26);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#c2b29a";
    ctx.font = "600 28px system-ui, sans-serif";
    ctx.fillText("ROOM CODE", 540, 1354);
    ctx.fillStyle = "#fef3c7";
    ctx.font = "700 68px monospace";
    ctx.fillText(code, 540, 1424);
  }

  ctx.fillStyle = "#fde68a";
  ctx.font = "500 32px system-ui, sans-serif";
  ctx.fillText(subtitle, 540, 1545);

  ctx.fillStyle = "#c2b29a";
  ctx.font = "400 26px system-ui, sans-serif";
  ctx.fillText(url.replace(/^https?:\/\//, ""), 540, 1690);

  ctx.fillStyle = "#f5b942";
  ctx.font = "italic 34px Georgia, serif";
  ctx.fillText('"Hoon main Samrat."', 540, 1775);

  const link = document.createElement("a");
  link.download = `darbar-invite-${code || "court"}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export function openSocialInviteModal({ title = "Darbar", roomCode = null, scheduleCode = null, scheduledForMs = null, onToast }) {
  const root = document.getElementById("modal-root");
  if (!root) return;
  const url = buildInviteUrl({ roomCode, scheduleCode });
  const text = buildInviteText({ title, roomCode, scheduleCode, scheduledForMs });
  const subtitle = scheduledForMs
    ? new Date(scheduledForMs).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : "Claim the crown right now";

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) backdrop.remove(); });

  const card = document.createElement("div");
  card.className = "glass-panel modal-card modal-card--sm";
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <div>
        <div class="badge">Social Invite</div>
        <h2 class="panel-title" style="margin:6px 0 0;">Invite Friends to ${escapeHtml(title)}</h2>
      </div>
      <button class="btn btn--sm btn--ghost" data-close-soc>Close</button>
    </div>

    <div class="room-code-box" style="margin-bottom:14px;">
      <div>
        <div class="court-center__label">${scheduleCode ? "Schedule Code" : "Room Code"}</div>
        <div class="room-code-box__code" style="font-size:22px;">${escapeHtml(scheduleCode || roomCode || "DARBAR")}</div>
      </div>
      <button class="btn btn--sm btn--gold" id="btn-soc-copy">Copy Link</button>
    </div>

    <div style="display:grid;gap:10px;">
      <button class="btn" id="btn-soc-fb" style="border-color:#3b82f6;background:rgba(37,99,235,0.2);">
        Share on Facebook
      </button>
      ${cachedFbAppId ? `<button class="btn" id="btn-soc-msg" style="border-color:#60a5fa;background:rgba(59,130,246,0.16);">Send via Facebook Messenger</button>` : ""}
      <button class="btn" id="btn-soc-ig" style="border-color:#e1306c;background:linear-gradient(90deg,rgba(131,58,180,0.28),rgba(225,48,108,0.28),rgba(252,176,69,0.22));">
        Copy Invite &amp; Open Instagram Direct
      </button>
      <button class="btn" id="btn-soc-story" style="border-color:var(--gold-bright);">
        Download Instagram / FB Story Card (PNG)
      </button>
      ${typeof navigator !== "undefined" && navigator.share ? `<button class="btn btn--ghost" id="btn-soc-native">More Apps (WhatsApp, iMessage, …)</button>` : ""}
    </div>

    <p class="muted" style="font-size:11.5px;line-height:1.45;margin:14px 0 0;">
      Rich Open Graph preview cards are automatically embedded in every room &amp; scheduled-game link for Facebook and Instagram DMs.
      ${cachedFbAppId ? "" : "Set FACEBOOK_APP_ID on the server to also enable the Messenger Send dialog."}
    </p>
  `;

  card.querySelector("[data-close-soc]").addEventListener("click", () => backdrop.remove());
  card.querySelector("#btn-soc-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(url); } catch {}
    onToast?.("Invite link copied!");
  });
  card.querySelector("#btn-soc-fb").addEventListener("click", () => {
    const shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(text)}`;
    window.open(shareUrl, "_blank", "noopener,noreferrer,width=640,height=560");
  });
  card.querySelector("#btn-soc-msg")?.addEventListener("click", () => {
    const msgUrl = `https://www.facebook.com/dialog/send?app_id=${encodeURIComponent(cachedFbAppId)}&link=${encodeURIComponent(url)}&redirect_uri=${encodeURIComponent(url)}`;
    window.open(msgUrl, "_blank", "noopener,noreferrer,width=640,height=560");
  });
  card.querySelector("#btn-soc-ig").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(text); } catch {}
    onToast?.("Invite copied — paste it into your Instagram DM!");
    window.open("https://www.instagram.com/direct/inbox/", "_blank", "noopener,noreferrer");
  });
  card.querySelector("#btn-soc-story").addEventListener("click", async () => {
    onToast?.("Generating 1080×1920 Story Card…");
    await downloadStoryCard({ title, code: scheduleCode || roomCode, subtitle, url });
    onToast?.("Story Card PNG downloaded!");
  });
  card.querySelector("#btn-soc-native")?.addEventListener("click", async () => {
    try { await navigator.share({ title, text, url }); } catch {}
  });

  backdrop.appendChild(card);
  root.innerHTML = "";
  root.appendChild(backdrop);
}
