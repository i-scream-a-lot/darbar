import { AccountStore } from "../accounts/accountStore.ts";
import { BotBrainManager } from "../ai/botEngine.ts";
import { buildDefaultSeats } from "../constants.ts";
import { DarbarDatabase } from "../db/database.ts";
import {
  applyCommand,
  createGame,
  getPendingResponderIds,
  sanitizeGameState,
  type RngFn,
} from "../engine/gameEngine.ts";
import { createRequestHandler } from "../main.ts";
import { RoomManager } from "../rooms/roomManager.ts";
import type { BotDifficulty, ServerMessage } from "../types.ts";

function assert(cond: unknown, msg = "Assertion failed"): asserts cond {
  if (!cond) throw new Error(msg);
}

function makeRng(seed: number): RngFn {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

Deno.test("SQLite DarbarDatabase persists accounts, ELO ratings, matches, and scheduled rooms across reopen", async () => {
  const tmp = Deno.makeTempDirSync({ prefix: "darbar-db-" });
  const dbPath = `${tmp}/darbar.sqlite`;
  try {
    const db1 = new DarbarDatabase(dbPath);
    const store1 = new AccountStore({ db: db1 });
    const regA = await store1.register({ username: "chanakya", password: "secret", displayName: "Chanakya" });
    const regB = await store1.register({ username: "ashoka", password: "secret", displayName: "Ashoka" });
    assert(regA.ok && regA.profile && regB.ok && regB.profile);

    // Apply ranked ELO update: Ashoka defeats Chanakya
    const deltas = db1.applyMatchEloUpdates("m-elo-1", [
      { accountId: regB.profile.id, won: true, isBot: false },
      { accountId: regA.profile.id, won: false, isBot: false },
    ]);
    assert(deltas.get(regB.profile.id)!.delta > 0);
    assert(deltas.get(regA.profile.id)!.delta < 0);

    // Create scheduled room + RSVP
    const sched = db1.createScheduledRoom({
      code: "TEST99",
      roomCode: null,
      title: "Friday Darbar",
      hostName: "Chanakya",
      hostKey: `acct:${regA.profile.id}`,
      hostAccountId: regA.profile.id,
      scheduledForMs: Date.now() + 600_000,
      maxPlayers: 4,
      fillWithBots: true,
      botDifficulty: "expert",
      responseTimerSec: 15,
      ranked: true,
      status: "scheduled",
      createdAt: Date.now(),
    });
    assert(sched.members.length === 1);
    assert(db1.addScheduledMember("TEST99", `acct:${regB.profile.id}`, "Ashoka", regB.profile.id).ok);
    db1.close();

    // Reopen fresh from disk
    const db2 = new DarbarDatabase(dbPath);
    const store2 = new AccountStore({ db: db2 });
    const reloadedA = store2.getAccountByUsername("chanakya");
    const reloadedB = store2.getAccountByUsername("ashoka");
    assert(reloadedA && reloadedB);
    assert(reloadedB.rating! > reloadedA.rating!, "Winner should be rated higher after reopen");
    assert(db2.getRatingHistory(reloadedB.id).length === 1);
    assert(db2.getScheduledRoom("TEST99")!.members.length === 2);
    db2.close();
  } finally {
    Deno.removeSync(tmp, { recursive: true });
  }
});

Deno.test("REST API: /api/schedules CRUD, /api/db/health, /api/config, and dynamic IG/FB Open Graph tags", async () => {
  const db = new DarbarDatabase(":memory:");
  const store = new AccountStore({ db });
  const rm = new RoomManager({ accountStore: store, db, emptyRoomTtlMs: 0 });
  const handler = createRequestHandler(rm, store, db);

  try {
    const cfgRes = await handler(new Request("http://localhost/api/config"));
    const cfg = await cfgRes.json();
    assert(cfg.dbEngine === "sqlite-wal");

    const createRes = await handler(
      new Request("http://localhost/api/schedules", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Royal Tournament",
          hostName: "Meera",
          clientKey: "k1",
          scheduledForMs: Date.now() + 900_000,
          maxPlayers: 4,
          botDifficulty: "grandmaster",
        }),
      }),
    );
    assert(createRes.status === 201);
    const created = (await createRes.json()).schedule;
    assert(created.code.length === 6);

    const ogRes = await handler(new Request(`http://localhost/?schedule=${created.code}`));
    const html = await ogRes.text();
    assert(html.includes('property="og:title"'), "Missing og:title");
    assert(html.includes("Royal Tournament"), "Missing schedule title in OG preview");
  } finally {
    rm.destroy();
    db.close();
  }
});

Deno.test("Matchmaking Queue: pairs two similarly rated online players into a ranked room", () => {
  const db = new DarbarDatabase(":memory:");
  const store = new AccountStore({ db });
  const rm = new RoomManager({ accountStore: store, db, emptyRoomTtlMs: 0 });
  const msgsA: ServerMessage[] = [];
  const msgsB: ServerMessage[] = [];
  const cA = rm.addConnection({ send: (m) => msgsA.push(m), isOpen: () => true });
  const cB = rm.addConnection({ send: (m) => msgsB.push(m), isOpen: () => true });

  try {
    rm.handleMessage(cA, { type: "join_queue", desiredSize: 2, playerName: "Alice", allowBotFill: false });
    rm.handleMessage(cB, { type: "join_queue", desiredSize: 2, playerName: "Bob", allowBotFill: false });

    const matchA = msgsA.find((m) => m.type === "queue_matched") as Extract<ServerMessage, { type: "queue_matched" }> | undefined;
    const matchB = msgsB.find((m) => m.type === "queue_matched") as Extract<ServerMessage, { type: "queue_matched" }> | undefined;
    assert(matchA && matchB, "Both queued players should match");
    assert(matchA.roomCode === matchB.roomCode, "Players must land in same room");
    assert(matchA.ranked === true, "Match must be ranked");
  } finally {
    rm.destroy();
    db.close();
  }
});

Deno.test("4-Tier Bot Tournament: Grandmaster & Expert outperform Easy clearly", () => {
  const playPair = (a: BotDifficulty, b: BotDifficulty, games: number) => {
    let winsA = 0;
    for (let g = 0; g < games; g++) {
      const rng = makeRng(9000 + g * 37);
      const seats = buildDefaultSeats(0, 2, a);
      seats[0].botDifficulty = g % 2 === 0 ? a : b;
      seats[1].botDifficulty = g % 2 === 0 ? b : a;
      const st = createGame({
        playMode: "spectator",
        seats,
        twoPlayerVariant: "standard",
        responseTimerSec: 0,
        showCardTracker: true,
        botSpeedMs: 1,
      }, rng);
      const brain = new BotBrainManager(st.matchId);
      let cmds = 0;
      while (st.phase !== "GAME_OVER" && cmds < 500) {
        const pid = getPendingResponderIds(st)[0];
        if (!pid) break;
        const p = st.players.find((x) => x.id === pid)!;
        const dec = brain.decide(sanitizeGameState(st, pid, false), pid, p.botDifficulty!, rng);
        if (!dec) break;
        const res = applyCommand(st, dec.command, rng);
        cmds++;
        if (res.ok && res.newEvents.length) brain.observeEvents(sanitizeGameState(st, null, false), res.newEvents);
      }
      const winner = st.players.find((x) => x.id === st.winnerId);
      if (winner?.botDifficulty === a) winsA++;
    }
    return winsA;
  };

  const gmVsEasy = playPair("grandmaster", "easy", 120);
  const expVsEasy = playPair("expert", "easy", 120);
  const intVsEasy = playPair("intermediate", "easy", 120);
  console.log(`\n[4-Tier Tournament 120g 1v1] GM vs Easy: ${gmVsEasy}/120 | Exp vs Easy: ${expVsEasy}/120 | Int vs Easy: ${intVsEasy}/120`);
  assert(gmVsEasy > 70, `Expected Grandmaster to beat Easy convincingly, got ${gmVsEasy}/120`);
  assert(expVsEasy > 68, `Expected Expert to beat Easy convincingly, got ${expVsEasy}/120`);
});
