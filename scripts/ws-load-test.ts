import WebSocket from "ws";

const BASE_HTTP = (process.env.WS_TEST_URL || "http://localhost:3001").replace(/\/$/, "");
const BASE_WS = BASE_HTTP.replace(/^http/, "ws");
const CLIENT_COUNT = Number(process.env.WS_CLIENT_COUNT || 50);
const WAIT_BALLS = Number(process.env.WS_WAIT_BALLS || 5);

interface ClientResult {
  seqs: number[];
  broadcastLatenciesMs: number[];
  dbAgeLatenciesMs: number[];
  duplicates: number;
  outOfOrder: number;
}

async function runLoadTest(): Promise<void> {
  const matchRes = await fetch(`${BASE_HTTP}/api/matches/demo`);
  if (!matchRes.ok) {
    throw new Error(`Failed to fetch /api/matches/demo: ${matchRes.status}`);
  }
  const { match } = (await matchRes.json()) as { match: { currentSeq: number } };
  const startSeq = match.currentSeq;

  console.log(
    `Starting ${CLIENT_COUNT}-client WebSocket load test at ${BASE_WS}/ws?matchId=demo&since=${startSeq}`
  );

  const results: ClientResult[] = Array.from({ length: CLIENT_COUNT }, () => ({
    seqs: [],
    broadcastLatenciesMs: [],
    dbAgeLatenciesMs: [],
    duplicates: 0,
    outOfOrder: 0,
  }));

  const sockets: WebSocket[] = [];
  const targetSeq = startSeq + WAIT_BALLS;

  await new Promise<void>((resolve, reject) => {
    let completedClients = 0;
    const timeout = setTimeout(() => {
      const counts = results.map((r) => r.seqs.length);
      reject(
        new Error(
          `Timed out waiting for ${CLIENT_COUNT} clients to reach seq ${targetSeq} (min=${Math.min(...counts)}, max=${Math.max(...counts)})`
        )
      );
    }, 45_000);

    for (let i = 0; i < CLIENT_COUNT; i++) {
      const ws = new WebSocket(`${BASE_WS}/ws?matchId=demo&since=${startSeq}`);
      sockets.push(ws);

      ws.on("message", (raw) => {
        const msg = JSON.parse(String(raw)) as {
          type: string;
          seq?: number;
          broadcastedAt?: string;
          ball?: { createdAt?: string };
        };
        if (msg.type === "ball" && typeof msg.seq === "number") {
          const state = results[i];
          if (state.seqs.includes(msg.seq)) {
            state.duplicates += 1;
            return;
          }
          if (state.seqs.length > 0 && msg.seq <= state.seqs[state.seqs.length - 1]) {
            state.outOfOrder += 1;
          }
          state.seqs.push(msg.seq);
          const now = Date.now();
          if (msg.broadcastedAt) {
            state.broadcastLatenciesMs.push(
              Math.max(0, now - new Date(msg.broadcastedAt).getTime())
            );
          }
          if (msg.ball?.createdAt) {
            state.dbAgeLatenciesMs.push(
              Math.max(0, now - new Date(msg.ball.createdAt).getTime())
            );
          }

          if (state.seqs.length === WAIT_BALLS) {
            completedClients += 1;
            if (completedClients === CLIENT_COUNT) {
              clearTimeout(timeout);
              resolve();
            }
          }
        }
      });

      ws.on("error", (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    }
  });

  // Disconnect first 10 clients, wait for 2 new deliveries, then reconnect with since=lastSeq
  const reconnectClients = sockets.slice(0, 10);
  const pauseSeq = results[0].seqs[results[0].seqs.length - 1];
  for (const ws of reconnectClients) {
    ws.close();
  }

  await new Promise((r) => setTimeout(r, 4500));

  const replayedCounts = await Promise.all(
    reconnectClients.map(
      (_old, idx) =>
        new Promise<number>((resolve, reject) => {
          const ws = new WebSocket(`${BASE_WS}/ws?matchId=demo&since=${pauseSeq}`);
          const seen = new Set<number>();
          const timer = setTimeout(() => {
            ws.close();
            reject(new Error(`Reconnect client ${idx} timed out`));
          }, 10_000);

          ws.on("message", (raw) => {
            const msg = JSON.parse(String(raw)) as { type: string; seq?: number };
            if (msg.type === "ball" && typeof msg.seq === "number") {
              if (seen.has(msg.seq) || msg.seq <= pauseSeq) {
                clearTimeout(timer);
                ws.close();
                reject(new Error(`Invalid replay seq ${msg.seq} after ${pauseSeq}`));
                return;
              }
              seen.add(msg.seq);
            } else if (msg.type === "replay_complete") {
              clearTimeout(timer);
              ws.close();
              resolve(seen.size);
            }
          });
        })
    )
  );

  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) ws.close();
  }

  const broadcastAll = results
    .flatMap((r) => r.broadcastLatenciesMs)
    .sort((a, b) => a - b);
  const dbAgeAll = results
    .flatMap((r) => r.dbAgeLatenciesMs)
    .sort((a, b) => a - b);
  const totalDuplicates = results.reduce((s, r) => s + r.duplicates, 0);
  const totalOutOfOrder = results.reduce((s, r) => s + r.outOfOrder, 0);

  console.log(
    JSON.stringify(
      {
        clients: CLIENT_COUNT,
        ballsVerifiedPerClient: WAIT_BALLS,
        totalDeliveriesObserved: dbAgeAll.length,
        broadcastMedianLatencyMs: broadcastAll[Math.floor(broadcastAll.length * 0.5)] ?? null,
        broadcastP95LatencyMs: broadcastAll[Math.floor(broadcastAll.length * 0.95)] ?? null,
        broadcastMaxLatencyMs: broadcastAll[broadcastAll.length - 1] ?? null,
        dbAgeMedianLatencyMs: dbAgeAll[Math.floor(dbAgeAll.length * 0.5)] ?? 0,
        dbAgeP95LatencyMs: dbAgeAll[Math.floor(dbAgeAll.length * 0.95)] ?? 0,
        dbAgeMaxLatencyMs: dbAgeAll[dbAgeAll.length - 1] ?? 0,
        totalDuplicates,
        totalOutOfOrder,
        reconnectedClientsVerified: replayedCounts.length,
        minReplayedBalls: Math.min(...replayedCounts),
      },
      null,
      2
    )
  );

  if (totalDuplicates > 0 || totalOutOfOrder > 0) {
    throw new Error("Sequence integrity check failed");
  }
}

runLoadTest().catch((err) => {
  console.error("Load test failed:", err);
  process.exit(1);
});
