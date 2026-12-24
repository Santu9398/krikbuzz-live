import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import WebSocket from "ws";
import bcrypt from "bcryptjs";
import { createApp } from "../../src/app";
import { prisma } from "../../src/config/prisma";
import { matchSimulator } from "../../src/simulator/matchSimulator";
import { wsHub } from "../../src/websocket/wsHub";
import { UNSUPPORTED_QUESTION_RESPONSE } from "../../src/ai/askMatch";

let dbReachable = false;
let server: http.Server;
let baseUrl = "";
let wsBaseUrl = "";

describe("API, Auth, Predictions, Chat & WebSocket Integration", () => {
  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbReachable = true;
    } catch {
      dbReachable = false;
      return;
    }

    await matchSimulator.ensureInitialized();
    const app = createApp();
    server = http.createServer(app);
    wsHub.attach(server);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
  });

  afterAll(async () => {
    if (!dbReachable) return;
    await wsHub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  });

  it("enforces full auth lifecycle, RBAC, predictions, chat moderation/rate-limits, and WS replay", async () => {
    if (!dbReachable) {
      console.warn("Skipping DB integration test: PostgreSQL endpoint unreachable in current environment.");
      return;
    }

    const healthRes = await request(baseUrl).get("/api/health");
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe("ok");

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

    const adminSim = await request(baseUrl)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "step" });
    expect(adminSim.status).toBe(200);
    expect(adminSim.body.ball.seq).toBeGreaterThan(0);

    // Abusive chat -> 422
    const abusiveRes = await request(baseUrl)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "You are a fucking idiot" });
    expect(abusiveRes.status).toBe(422);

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
    const beforeSeq = adminSim.body.ball.seq as number;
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

    expect(replayedSeqs.length).toBeGreaterThanOrEqual(2);
    expect(replayedSeqs).toEqual([...replayedSeqs].sort((a, b) => a - b));
    expect(new Set(replayedSeqs).size).toBe(replayedSeqs.length);
  });
});
