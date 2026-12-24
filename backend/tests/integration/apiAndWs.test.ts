import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import WebSocket from "ws";
import bcrypt from "bcryptjs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address() as net.AddressInfo;
      srv.close((err) => (err ? reject(err) : resolve(addr.port)));
    });
    srv.on("error", reject);
  });
}

let pglite: PGlite | null = null;
let pgServer: PGLiteSocketServer | null = null;
let server: http.Server;
let baseUrl = "";
let wsBaseUrl = "";

let prisma: (typeof import("../../src/config/prisma"))["prisma"];
let matchSimulator: (typeof import("../../src/simulator/matchSimulator"))["matchSimulator"];
let wsHub: (typeof import("../../src/websocket/wsHub"))["wsHub"];
let UNSUPPORTED_QUESTION_RESPONSE: string;

describe("API, Auth, Predictions, Chat & WebSocket Integration (Isolated PostgreSQL)", () => {
  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.AI_PROVIDER = "mock";
    process.env.GEMINI_API_KEY = "";
    process.env.REDIS_URL = "";

    const port = await findFreePort();
    pglite = new PGlite();
    await pglite.waitReady;

    const migrationPath = path.resolve(
      __dirname,
      "../../prisma/migrations/20261224000000_init/migration.sql"
    );
    const migrationSql = fs.readFileSync(migrationPath, "utf8");
    await pglite.exec(migrationSql);

    pgServer = new PGLiteSocketServer({
      db: pglite,
      port,
      host: "127.0.0.1",
      maxConnections: 1,
    });
    await pgServer.start();

    process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable&connection_limit=1&pool_timeout=20`;
    process.env.DATABASE_URL_UNPOOLED = process.env.DATABASE_URL;

    const prismaMod = await import("../../src/config/prisma");
    const appMod = await import("../../src/app");
    const simMod = await import("../../src/simulator/matchSimulator");
    const wsMod = await import("../../src/websocket/wsHub");
    const askMod = await import("../../src/ai/askMatch");

    prisma = prismaMod.prisma;
    matchSimulator = simMod.matchSimulator;
    wsHub = wsMod.wsHub;
    UNSUPPORTED_QUESTION_RESPONSE = askMod.UNSUPPORTED_QUESTION_RESPONSE;

    await prisma.$queryRaw`SELECT 1`;
    await matchSimulator.ensureInitialized();

    const app = appMod.createApp();
    server = http.createServer(app);
    wsHub.attach(server);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as net.AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
  }, 45_000);

  afterAll(async () => {
    matchSimulator?.stop();
    await matchSimulator?.flushBackgroundWork();
    await wsHub?.close();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await prisma?.$disconnect();
    await pgServer?.stop();
    await pglite?.close();
  });

  it("enforces full auth lifecycle, RBAC, prediction locking/concurrency/scoring, chat moderation/rate-limits, and WS replay", async () => {
    const healthRes = await request(baseUrl).get("/api/health");
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe("ok");
    expect(healthRes.body.database).toBe("connected");

    const uniqueSuffix = Date.now();
    const fanEmail = `integration-fan-${uniqueSuffix}@example.com`;
    const adminEmail = `integration-admin-${uniqueSuffix}@example.com`;

    // Signup always creates fan role even if role:"admin" is sent
    const signupRes = await request(baseUrl).post("/api/auth/signup").send({
      email: fanEmail,
      password: "StrongPassword123!",
      name: "Test Fan",
      role: "admin",
    });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.user.role).toBe("fan");
    const fanToken = signupRes.body.token as string;

    // Duplicate email rejected
    const dupRes = await request(baseUrl).post("/api/auth/signup").send({
      email: fanEmail,
      password: "StrongPassword123!",
      name: "Test Fan 2",
    });
    expect(dupRes.status).toBe(409);

    // Wrong password rejected
    const badLogin = await request(baseUrl).post("/api/auth/login").send({
      email: fanEmail,
      password: "WrongPassword!",
    });
    expect(badLogin.status).toBe(401);

    // Fan denied admin simulate route
    const fanSim = await request(baseUrl)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ action: "step" });
    expect(fanSim.status).toBe(403);

    // Seed an admin user directly and test admin simulation
    const adminHash = await bcrypt.hash("AdminSecret123!", 10);
    await prisma.user.create({
      data: {
        email: adminEmail,
        name: "Test Referee",
        passwordHash: adminHash,
        role: "admin",
      },
    });
    const adminLogin = await request(baseUrl).post("/api/auth/login").send({
      email: adminEmail,
      password: "AdminSecret123!",
    });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.token as string;

    // Concurrent duplicate prediction prevention on over 2 before over 2 starts
    const [p1, p2] = await Promise.all([
      request(baseUrl)
        .post("/api/matches/demo/predictions")
        .set("Authorization", `Bearer ${fanToken}`)
        .send({ innings: 1, over: 2, bucket: "6-10" }),
      request(baseUrl)
        .post("/api/matches/demo/predictions")
        .set("Authorization", `Bearer ${fanToken}`)
        .send({ innings: 1, over: 2, bucket: "0-5" }),
    ]);
    expect([p1.status, p2.status].sort()).toEqual([201, 409]);

    // Step 1 ball in over 1 -> over 1 is immediately locked (even if illegal)
    const adminSim = await request(baseUrl)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "step" });
    expect(adminSim.status).toBe(200);
    expect(adminSim.body.ball.seq).toBe(1);

    const lateOver1 = await request(baseUrl)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: "6-10" });
    expect(lateOver1.status).toBe(409);

    // Step deliveries until Over 2 completes and verify prediction auto-scores
    let scored = false;
    for (let i = 0; i < 16; i++) {
      await request(baseUrl)
        .post("/api/matches/demo/simulate")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ action: "step" });
      const mine = await request(baseUrl)
        .get("/api/matches/demo/predictions/me")
        .set("Authorization", `Bearer ${fanToken}`);
      const over2Pred = mine.body.predictions?.find(
        (p: { innings: number; over: number }) => p.innings === 1 && p.over === 2
      );
      if (over2Pred?.isScored) {
        expect([0, 3, 10]).toContain(over2Pred.pointsAwarded);
        scored = true;
        break;
      }
    }
    expect(scored).toBe(true);

    // 5 allowed chat messages, 6th -> 429
    for (let i = 1; i <= 5; i++) {
      const okChat = await request(baseUrl)
        .post("/api/matches/demo/chat")
        .set("Authorization", `Bearer ${fanToken}`)
        .send({ text: `Great shot number ${i}!` });
      expect(okChat.status).toBe(201);
    }
    const rateLimitedChat = await request(baseUrl)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "Sixth message in window" });
    expect(rateLimitedChat.status).toBe(429);

    // Abusive chat -> 422 (using second fan so rate limit isn't triggered)
    const modFan = await request(baseUrl).post("/api/auth/signup").send({
      email: `mod-fan-${uniqueSuffix}@example.com`,
      password: "StrongPassword123!",
      name: "Mod Fan",
    });
    expect(modFan.status).toBe(201);
    const abusiveRes = await request(baseUrl)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${modFan.body.token}`)
      .send({ text: "You are a fucking idiot" });
    expect(abusiveRes.status).toBe(422);

    // Ask the Match grounded & unsupported check
    const validAsk = await request(baseUrl)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the current run rate?" });
    expect(validAsk.status).toBe(200);
    expect(validAsk.body.supported).toBe(true);

    const invalidAsk = await request(baseUrl)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the price of gold today?" });
    expect(invalidAsk.status).toBe(200);
    expect(invalidAsk.body.answer).toBe(UNSUPPORTED_QUESTION_RESPONSE);

    // WebSocket ordered replay test
    const beforeMatch = (await request(baseUrl).get("/api/matches/demo")).body.match;
    const beforeSeq = beforeMatch.currentSeq as number;
    await matchSimulator.stepMatch("demo", false);
    await matchSimulator.stepMatch("demo", false);

    const replayedSeqs: number[] = [];
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}?matchId=demo&since=${beforeSeq}`);
      const timeout = setTimeout(() => {
        ws.close();
        reject(new Error("WS replay timeout"));
      }, 5000);

      ws.on("message", (raw) => {
        const msg = JSON.parse(String(raw)) as { type: string; seq?: number };
        if (msg.type === "ball" && typeof msg.seq === "number") {
          replayedSeqs.push(msg.seq);
        } else if (msg.type === "replay_complete") {
          clearTimeout(timeout);
          ws.close();
          resolve();
        }
      });
      ws.on("error", reject);
    });

    expect(replayedSeqs.length).toBe(2);
    expect(replayedSeqs).toEqual([beforeSeq + 1, beforeSeq + 2]);
  });
});
