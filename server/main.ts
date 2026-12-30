import { AccountStore } from "./accounts/accountStore.ts";
import { DarbarDatabase } from "./db/database.ts";
import {
  type ClientTransport,
  RoomManager,
} from "./rooms/roomManager.ts";
import type { BotDifficulty, ClientMessage, ServerMessage } from "./types.ts";

const SCHEDULE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateScheduleCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += SCHEDULE_ALPHABET[bytes[i] % SCHEDULE_ALPHABET.length];
  }
  return code;
}

function escapeAttr(str: string): string {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

const APP_VERSION = "1.0.0";
const MAX_WS_PAYLOAD_BYTES = 64 * 1024;
const PUBLIC_ROOT_URL = new URL("../public/", import.meta.url);

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function getEnvSafe(key: string, fallback: string): string {
  try {
    const perm = Deno.permissions.querySync({ name: "env", variable: key });
    if (perm.state === "granted") {
      return Deno.env.get(key) ?? fallback;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function getExtension(pathname: string): string {
  const lastSlash = pathname.lastIndexOf("/");
  const lastDot = pathname.lastIndexOf(".");
  if (lastDot <= lastSlash) return "";
  return pathname.slice(lastDot).toLowerCase();
}

function getCacheControl(relPath: string, ext: string): string {
  if (relPath.startsWith("assets/")) {
    return "public, max-age=86400";
  }
  if (ext === ".html" || ext === ".js" || ext === ".mjs" || ext === ".css") {
    return "no-cache";
  }
  return "public, max-age=3600";
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.get("authorization");
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

type ReadJsonBodyResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; error: string };

async function readJsonBody(
  req: Request,
  maxBytes = 16384,
): Promise<ReadJsonBodyResult> {
  const contentLengthRaw = req.headers.get("content-length");
  if (contentLengthRaw !== null) {
    const contentLength = Number(contentLengthRaw);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      try {
        await req.body?.cancel();
      } catch {
        // Ignore stream cancellation error
      }
      return { ok: false, status: 413, error: "Request payload too large." };
    }
  }

  let rawText: string;
  try {
    const buffer = await req.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      return { ok: false, status: 413, error: "Request payload too large." };
    }
    rawText = new TextDecoder().decode(buffer);
  } catch {
    return { ok: false, status: 400, error: "Failed to read request body." };
  }

  if (!rawText.trim()) {
    return { ok: false, status: 400, error: "JSON request body is required." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON payload." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: "Request body must be a JSON object." };
  }

  return { ok: true, data: parsed as Record<string, unknown> };
}

function handleWebSocketUpgrade(
  req: Request,
  roomManager: RoomManager,
): Response {
  const upgrade = req.headers.get("upgrade")?.toLowerCase();
  if (upgrade !== "websocket") {
    return new Response("Expected WebSocket upgrade request.", { status: 426 });
  }

  const { socket, response } = Deno.upgradeWebSocket(req);

  const transport: ClientTransport = {
    send(msg: ServerMessage): void {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(msg));
      }
    },
    isOpen(): boolean {
      return socket.readyState === WebSocket.OPEN;
    },
  };

  let connectionId: string | null = null;

  const ensureRegistered = (): string => {
    if (connectionId === null) {
      connectionId = roomManager.addConnection(transport);
    }
    return connectionId;
  };

  socket.onopen = () => {
    ensureRegistered();
  };

  socket.onmessage = (event: MessageEvent) => {
    const connId = ensureRegistered();
    if (typeof event.data !== "string") {
      transport.send({
        type: "error",
        message: "Binary WebSocket frames are not supported.",
        code: "INVALID_FRAME",
      });
      return;
    }
    if (event.data.length > MAX_WS_PAYLOAD_BYTES) {
      transport.send({
        type: "error",
        message: "Message exceeds maximum allowed size.",
        code: "PAYLOAD_TOO_LARGE",
      });
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(event.data);
    } catch {
      transport.send({
        type: "error",
        message: "Invalid JSON payload.",
        code: "INVALID_JSON",
      });
      return;
    }

    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof (parsed as { type?: unknown }).type !== "string"
    ) {
      transport.send({
        type: "error",
        message: "Message must be a JSON object with a string 'type' field.",
        code: "MALFORMED_MESSAGE",
      });
      return;
    }

    roomManager.handleMessage(connId, parsed as ClientMessage);
  };

  socket.onclose = () => {
    if (connectionId !== null) {
      roomManager.removeConnection(connectionId);
      connectionId = null;
    }
  };

  socket.onerror = (event: Event) => {
    const errMsg = "message" in event
      ? String((event as ErrorEvent).message)
      : "WebSocket transport error";
    console.warn(`[ws] ${errMsg}`);
  };

  return response;
}

async function serveStaticFile(
  pathname: string,
  method: string,
): Promise<Response> {
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  if (decoded.includes("\0") || decoded.includes("\\")) {
    return new Response("Forbidden", { status: 403 });
  }

  const normalizedPath = decoded === "/" ? "/index.html" : decoded;
  const rawSegments = normalizedPath.split("/");
  const safeSegments: string[] = [];

  for (const segment of rawSegments) {
    if (segment === "") continue;
    if (segment === "." || segment === "..") {
      return new Response("Forbidden", { status: 403 });
    }
    safeSegments.push(segment);
  }

  if (safeSegments.length === 0) {
    safeSegments.push("index.html");
  }

  const relPath = safeSegments.join("/");
  const fileUrl = new URL(relPath, PUBLIC_ROOT_URL);
  if (!fileUrl.href.startsWith(PUBLIC_ROOT_URL.href)) {
    return new Response("Forbidden", { status: 403 });
  }

  let stat: Deno.FileInfo;
  try {
    stat = await Deno.stat(fileUrl);
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) {
      return new Response("Not Found", { status: 404 });
    }
    console.error(`[static] stat failed for ${relPath}:`, err);
    return new Response("Internal Server Error", { status: 500 });
  }

  if (!stat.isFile) {
    return new Response("Not Found", { status: 404 });
  }

  const ext = getExtension(relPath);
  const contentType = CONTENT_TYPES[ext] ?? "application/octet-stream";
  const cacheControl = getCacheControl(relPath, ext);
  const headers = new Headers({
    "content-type": contentType,
    "cache-control": cacheControl,
    "content-length": String(stat.size),
    "x-content-type-options": "nosniff",
  });

  if (method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }

  try {
    const data = await Deno.readFile(fileUrl);
    return new Response(data, { status: 200, headers });
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) {
      return new Response("Not Found", { status: 404 });
    }
    console.error(`[static] read failed for ${relPath}:`, err);
    return new Response("Internal Server Error", { status: 500 });
  }
}

export function createRequestHandler(
  roomManager: RoomManager,
  accountStore?: AccountStore,
  db?: DarbarDatabase,
): (req: Request) => Response | Promise<Response> {
  const store = accountStore ?? new AccountStore({ filePath: null });
  const facebookAppId = getEnvSafe("FACEBOOK_APP_ID", "");

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const { pathname } = url;

    // WebSocket endpoint
    if (pathname === "/ws") {
      return handleWebSocketUpgrade(req, roomManager);
    }

    // Dynamic Open Graph tags on `/` so Facebook & Instagram DM links render rich previews
    if (pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
      const roomParam = url.searchParams.get("room");
      const schedParam = url.searchParams.get("schedule");
      if ((roomParam || schedParam) && req.method === "GET") {
        try {
          let ogTitle = "Darbar (दरबार) — Join the Royal Court";
          let ogDesc = "Outbluff your friends in Darbar with paired Loot, Vetal's MaarKaat purge, and Balidhaan!";
          let ogImage = `${url.origin}/assets/bg/layer0-throne.jpg`;
          if (roomParam) {
            const clean = roomParam.trim().toUpperCase().slice(0, 10);
            ogTitle = `Join Darbar Room ${clean}!`;
            ogDesc = `You've been summoned to Darbar Room ${clean}. Take your seat and claim the crown: "Hoon main Samrat."`;
          } else if (schedParam && db) {
            const sc = db.getScheduledRoom(schedParam.trim().toUpperCase());
            if (sc) {
              const dt = new Date(sc.scheduledForMs).toUTCString();
              ogTitle = `Darbar Game: ${sc.title}`;
              ogDesc = `Hosted by ${sc.hostName} · ${sc.members.length}/${sc.maxPlayers} joined · Scheduled for ${dt}.`;
              ogImage = `${url.origin}/assets/cards/vetal.jpg?v=3`;
            }
          }
          const html = await Deno.readTextFile(new URL("index.html", PUBLIC_ROOT_URL));
          const ogTags = [
            `<meta property="og:type" content="website" />`,
            `<meta property="og:title" content="${escapeAttr(ogTitle)}" />`,
            `<meta property="og:description" content="${escapeAttr(ogDesc)}" />`,
            `<meta property="og:image" content="${escapeAttr(ogImage)}" />`,
            `<meta property="og:url" content="${escapeAttr(url.href)}" />`,
            `<meta name="twitter:card" content="summary_large_image" />`,
            `<meta name="twitter:title" content="${escapeAttr(ogTitle)}" />`,
            `<meta name="twitter:description" content="${escapeAttr(ogDesc)}" />`,
            `<meta name="twitter:image" content="${escapeAttr(ogImage)}" />`,
          ].join("\n    ");
          return new Response(html.replace("</head>", `    ${ogTags}\n  </head>`), {
            status: 200,
            headers: {
              "content-type": "text/html; charset=utf-8",
              "cache-control": "no-cache",
            },
          });
        } catch {
          // Fall through to static serve
        }
      }
    }

    // REST API: public config (social app ID + DB mode)
    if (pathname === "/api/config" && req.method === "GET") {
      return jsonResponse({
        ok: true,
        facebookAppId: facebookAppId || null,
        dbEngine: db ? "sqlite-wal" : "memory",
        instagramShareSupported: true,
        version: APP_VERSION,
      });
    }

    // REST API: health check
    if (pathname === "/api/health" && req.method === "GET") {
      return jsonResponse({
        ok: true,
        rooms: roomManager.getActiveRoomCount(),
        version: APP_VERSION,
        db: db ? db.getHealth() : null,
      });
    }

    // REST API: database health
    if (pathname === "/api/db/health" && req.method === "GET") {
      return jsonResponse(db ? { ok: true, ...db.getHealth() } : { ok: false, engine: "none" }, db ? 200 : 503);
    }

    // REST API: Scheduled Game Rooms
    if (pathname === "/api/schedules" && req.method === "GET") {
      if (!db) return jsonResponse({ serverTimeMs: Date.now(), schedules: [] });
      // Auto-open any due scheduled rooms on fetch as well
      const list = db.listScheduledRooms();
      const now = Date.now();
      for (const s of list) {
        if (s.status === "scheduled" && now >= s.scheduledForMs) {
          const code = roomManager.ensureRoomForSchedule(s);
          s.status = "open";
          s.roomCode = code;
        }
      }
      return jsonResponse({ serverTimeMs: now, schedules: list });
    }

    if (pathname === "/api/schedules" && req.method === "POST") {
      if (!db) return jsonResponse({ error: "Database not configured." }, 503);
      const parsed = await readJsonBody(req);
      if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status);

      const token = extractBearerToken(req);
      const account = token ? store.getAccountByToken(token) : null;
      const title = String(parsed.data.title ?? "Royal Darbar").trim().slice(0, 48) || "Royal Darbar";
      const hostName = account
        ? account.displayName
        : String(parsed.data.hostName ?? "Samrat").trim().slice(0, 24) || "Samrat";
      const hostKey = account ? `acct:${account.id}` : `guest:${String(parsed.data.clientKey ?? hostName).slice(0, 40)}`;
      const scheduledForMs = Number(parsed.data.scheduledForMs);
      if (!Number.isFinite(scheduledForMs) || scheduledForMs < Date.now() - 60_000) {
        return jsonResponse({ error: "Please choose a future date and time." }, 400);
      }
      const maxPlayers = Math.max(2, Math.min(6, Math.floor(Number(parsed.data.maxPlayers ?? 4))));
      const rawDiff = String(parsed.data.botDifficulty ?? "intermediate");
      const botDifficulty: BotDifficulty =
        rawDiff === "easy" || rawDiff === "expert" || rawDiff === "grandmaster"
          ? rawDiff
          : "intermediate";
      const rawTimer = Number(parsed.data.responseTimerSec ?? 15);
      const responseTimerSec = rawTimer === 0 || rawTimer === 10 || rawTimer === 25 ? rawTimer : 15;

      const created = db.createScheduledRoom({
        code: generateScheduleCode(),
        roomCode: null,
        title,
        hostName,
        hostKey,
        hostAccountId: account?.id ?? null,
        scheduledForMs: Math.floor(scheduledForMs),
        maxPlayers,
        fillWithBots: parsed.data.fillWithBots !== false,
        botDifficulty,
        responseTimerSec,
        ranked: Boolean(parsed.data.ranked),
        status: "scheduled",
        createdAt: Date.now(),
      });
      return jsonResponse({ schedule: created, serverTimeMs: Date.now() }, 201);
    }

    if (pathname.startsWith("/api/schedules/")) {
      if (!db) return jsonResponse({ error: "Database not configured." }, 503);
      const rest = pathname.slice("/api/schedules/".length).split("/");
      const schedCode = decodeURIComponent(rest[0] || "").trim().toUpperCase();
      const action = rest[1] || "";

      if (req.method === "GET" && !action) {
        const s = db.getScheduledRoom(schedCode);
        if (!s) return jsonResponse({ error: "Scheduled room not found." }, 404);
        if (s.status === "scheduled" && Date.now() >= s.scheduledForMs) {
          s.roomCode = roomManager.ensureRoomForSchedule(s);
          s.status = "open";
        }
        return jsonResponse({ schedule: s, serverTimeMs: Date.now() });
      }

      if (req.method === "POST" && action === "rsvp") {
        const parsed = await readJsonBody(req);
        if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status);
        const token = extractBearerToken(req);
        const account = token ? store.getAccountByToken(token) : null;
        const name = account
          ? account.displayName
          : String(parsed.data.name ?? "Noble").trim().slice(0, 24) || "Noble";
        const memberKey = account ? `acct:${account.id}` : `guest:${String(parsed.data.clientKey ?? name).slice(0, 40)}`;
        const mode = String(parsed.data.action ?? "join");

        if (mode === "leave") {
          db.removeScheduledMember(schedCode, memberKey);
        } else {
          const r = db.addScheduledMember(schedCode, memberKey, name, account?.id ?? null);
          if (!r.ok) return jsonResponse({ error: r.error }, 400);
        }
        const updated = db.getScheduledRoom(schedCode);
        return jsonResponse({ schedule: updated, serverTimeMs: Date.now() });
      }

      if (req.method === "POST" && action === "launch") {
        const sched = db.getScheduledRoom(schedCode);
        if (!sched) return jsonResponse({ error: "Scheduled room not found." }, 404);
        if (sched.status === "cancelled") return jsonResponse({ error: "Scheduled room cancelled." }, 400);
        const roomCode = roomManager.ensureRoomForSchedule(sched);
        const updated = db.getScheduledRoom(schedCode);
        return jsonResponse({ roomCode, schedule: updated });
      }

      if (req.method === "DELETE" && !action) {
        const updated = db.updateScheduledRoomStatus(schedCode, "cancelled");
        if (!updated) return jsonResponse({ error: "Scheduled room not found." }, 404);
        return jsonResponse({ ok: true, schedule: updated });
      }
    }

    // REST API: room code lookup
    if (pathname.startsWith("/api/rooms/") && req.method === "GET") {
      const rawSegment = pathname.slice("/api/rooms/".length);
      if (!rawSegment || rawSegment.includes("/")) {
        return jsonResponse({ error: "Invalid room code path." }, 400);
      }
      let decodedCode: string;
      try {
        decodedCode = decodeURIComponent(rawSegment);
      } catch {
        return jsonResponse({ error: "Invalid room code encoding." }, 400);
      }
      return jsonResponse(roomManager.getRoomSummary(decodedCode));
    }

    // REST API: account registration
    if (pathname === "/api/auth/register" && req.method === "POST") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        return jsonResponse({ error: parsed.error }, parsed.status);
      }
      const result = await store.register({
        username: parsed.data.username as string,
        password: parsed.data.password as string,
        displayName: parsed.data.displayName as string | undefined,
        avatarId: parsed.data.avatarId as number | undefined,
      });
      if (result.ok && result.sessionToken && result.profile) {
        return jsonResponse(
          {
            sessionToken: result.sessionToken,
            account: result.profile,
          },
          201,
        );
      }
      const errMsg = result.error ?? "Registration failed.";
      const status = errMsg.toLowerCase().includes("already taken") ? 409 : 400;
      return jsonResponse({ error: errMsg }, status);
    }

    // REST API: account login
    if (pathname === "/api/auth/login" && req.method === "POST") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        return jsonResponse({ error: parsed.error }, parsed.status);
      }
      const result = await store.login({
        username: parsed.data.username as string,
        password: parsed.data.password as string,
      });
      if (result.ok && result.sessionToken && result.profile) {
        return jsonResponse(
          {
            sessionToken: result.sessionToken,
            account: result.profile,
          },
          200,
        );
      }
      return jsonResponse(
        { error: result.error ?? "Invalid username or password." },
        401,
      );
    }

    // REST API: account logout
    if (pathname === "/api/auth/logout" && req.method === "POST") {
      const token = extractBearerToken(req);
      if (token) {
        store.logout(token);
      }
      try {
        await req.body?.cancel();
      } catch {
        // Ignore stream cancellation error
      }
      return jsonResponse({ ok: true }, 200);
    }

    // REST API: current authenticated profile
    if (pathname === "/api/auth/me" && req.method === "GET") {
      const token = extractBearerToken(req);
      const account = token ? store.getAccountByToken(token) : null;
      if (!account) {
        return jsonResponse({ error: "Not signed in." }, 401);
      }
      return jsonResponse({ account }, 200);
    }

    // REST API: update authenticated profile
    if (pathname === "/api/auth/me" && req.method === "PATCH") {
      const token = extractBearerToken(req);
      const account = token ? store.getAccountByToken(token) : null;
      if (!account) {
        try {
          await req.body?.cancel();
        } catch {
          // Ignore stream cancellation error
        }
        return jsonResponse({ error: "Not signed in." }, 401);
      }
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        return jsonResponse({ error: parsed.error }, parsed.status);
      }
      const updated = store.updateProfile(account.id, {
        displayName: parsed.data.displayName as string | undefined,
        avatarId: parsed.data.avatarId as number | undefined,
      });
      if (!updated.ok || !updated.profile) {
        return jsonResponse(
          { error: updated.error ?? "Failed to update profile." },
          400,
        );
      }
      roomManager.syncAccountProfile(updated.profile);
      return jsonResponse({ account: updated.profile }, 200);
    }

    // REST API: compact registered account summaries (Pass & Play linking)
    if (pathname === "/api/accounts" && req.method === "GET") {
      return jsonResponse({ accounts: store.listAccountsSummary() }, 200);
    }

    // REST API: global leaderboard
    if (pathname === "/api/leaderboard" && req.method === "GET") {
      return jsonResponse({ leaderboard: store.getLeaderboard() }, 200);
    }

    // REST API: player public dossier lookup by ID or username
    if (pathname.startsWith("/api/players/") && req.method === "GET") {
      const rawSegment = pathname.slice("/api/players/".length);
      if (!rawSegment || rawSegment.includes("/")) {
        return jsonResponse({ error: "Invalid player identifier." }, 400);
      }
      let decoded: string;
      try {
        decoded = decodeURIComponent(rawSegment);
      } catch {
        return jsonResponse({ error: "Invalid player identifier encoding." }, 400);
      }
      const profile = store.getAccountById(decoded) ??
        store.getAccountByUsername(decoded);
      if (!profile) {
        return jsonResponse({ error: "Player not found." }, 404);
      }
      return jsonResponse({ profile }, 200);
    }

    // Static assets & SPA entry from public/
    return serveStaticFile(pathname, req.method);
  };
}

export const createAppHandler = createRequestHandler;

if (import.meta.main) {
  const portRaw = getEnvSafe("PORT", "8080");
  const parsedPort = Number.parseInt(portRaw, 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort < 65536
    ? parsedPort
    : 8080;
  const host = getEnvSafe("HOST", "0.0.0.0");

  const db = new DarbarDatabase();
  const accountStore = new AccountStore({ db });
  const roomManager = new RoomManager({ accountStore, db });
  const handler = createRequestHandler(roomManager, accountStore, db);

  // Auto-open scheduled game rooms when their countdown hits zero
  const scheduleTicker = setInterval(() => {
    try {
      const now = Date.now();
      for (const s of db.listScheduledRooms()) {
        if (s.status === "scheduled" && now >= s.scheduledForMs) {
          const roomCode = roomManager.ensureRoomForSchedule(s);
          console.log(`[schedule] Opened ${s.code} ("${s.title}") -> Room ${roomCode}`);
        }
      }
    } catch (err) {
      console.warn("[schedule] ticker error:", err);
    }
  }, 5_000);

  const server = Deno.serve(
    {
      hostname: host,
      port,
      onListen({ hostname, port: listenPort }) {
        const displayHost = hostname === "0.0.0.0" ? "localhost" : hostname;
        console.log(
          [
            "",
            "============================================================",
            "  DARBAR (दरबार) — Multiplayer Server v" + APP_VERSION,
            "============================================================",
            `  Local URL : http://${displayHost}:${listenPort}`,
            `  Bind Addr : http://${hostname}:${listenPort}`,
            `  WebSocket : ws://${displayHost}:${listenPort}/ws`,
            `  Health    : http://${displayHost}:${listenPort}/api/health`,
            "============================================================",
            "",
          ].join("\n"),
        );
      },
    },
    handler,
  );

  try {
    Deno.addSignalListener("SIGINT", () => {
      console.log("\n[server] Shutting down Darbar...");
      clearInterval(scheduleTicker);
      roomManager.destroy();
      db.close();
      void server.shutdown();
    });
  } catch {
    // Ignore on platforms that do not support SIGINT listeners.
  }
}
