import type {
  BallPayload,
  MatchSnapshot,
  PredictionBucket,
} from "@krikbuzz/shared";
import { getBucketForRuns, scorePredictionBucket } from "@krikbuzz/shared";
import { commentaryQueue } from "../ai/commentary";
import { generateInningsSummary } from "../ai/inningsSummary";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { redisCoordinator } from "../config/redis";
import { pushService } from "../services/pushService";
import { getMatchLeaderboard, getMatchSnapshot } from "../services/snapshotService";
import { logger } from "../utils/logger";
import { wsHub } from "../websocket/wsHub";
import {
  applyDeliveryToState,
  computeMatchResult,
  pickWeightedOutcome,
} from "./cricketRules";
import { DEMO_TEAMS } from "./teams";

const DEMO_MATCH_ID = "demo";
const SIMULATOR_LOCK_KEY = "lock:simulator:demo";

class MatchSimulator {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private tickInFlight = false;
  private paused = false;
  private lastScheduleDelayMs = 0;
  private lastTxDurationMs = 0;
  private lastStepTotalMs = 0;

  async ensureInitialized(): Promise<void> {
    // Ensure both original teams & 11 players each exist
    for (const teamDef of DEMO_TEAMS) {
      const team = await prisma.team.upsert({
        where: { name: teamDef.name },
        update: {
          shortName: teamDef.shortName,
          primaryColor: teamDef.primaryColor,
          secondaryColor: teamDef.secondaryColor,
          logoCode: teamDef.logoCode,
        },
        create: {
          name: teamDef.name,
          shortName: teamDef.shortName,
          primaryColor: teamDef.primaryColor,
          secondaryColor: teamDef.secondaryColor,
          logoCode: teamDef.logoCode,
        },
      });

      for (const p of teamDef.players) {
        await prisma.player.upsert({
          where: { teamId_battingOrder: { teamId: team.id, battingOrder: p.battingOrder } },
          update: {
            name: p.name,
            role: p.role,
            battingStyle: p.battingStyle,
            bowlingStyle: p.bowlingStyle ?? null,
          },
          create: {
            teamId: team.id,
            name: p.name,
            role: p.role,
            battingOrder: p.battingOrder,
            battingStyle: p.battingStyle,
            bowlingStyle: p.bowlingStyle ?? null,
          },
        });
      }
    }

    const match = await prisma.match.upsert({
      where: { id: DEMO_MATCH_ID },
      update: {},
      create: {
        id: DEMO_MATCH_ID,
        title: "Hyderabad Hawks vs Bengaluru Blazers",
        format: "T20",
        venue: "Rajiv Gandhi International Cricket Stadium, Hyderabad",
        status: "LIVE",
        currentInningsNumber: 1,
        currentSeq: 0,
        isSimulating: true,
      },
    });

    if (!match.currentCycleId) {
      await this.startNewCycle(DEMO_MATCH_ID, 1);
    }
  }

  private async startNewCycle(matchId: string, cycleNumber: number): Promise<string> {
    const teams = await prisma.team.findMany({
      where: { name: { in: DEMO_TEAMS.map((t) => t.name) } },
      include: { players: { orderBy: { battingOrder: "asc" } } },
    });

    const hawks = teams.find((t) => t.shortName === "HYD") ?? teams[0];
    const blazers = teams.find((t) => t.shortName === "BLR") ?? teams[1];
    const batFirst = cycleNumber % 2 === 1 ? hawks : blazers;
    const bowlFirst = cycleNumber % 2 === 1 ? blazers : hawks;

    const cycleId = await prisma.$transaction(async (tx) => {
      const cycle = await tx.matchCycle.create({
        data: {
          matchId,
          cycleNumber,
          status: "LIVE",
        },
      });

      const opener1 = batFirst.players[0];
      const opener2 = batFirst.players[1];
      const openingBowler = bowlFirst.players[bowlFirst.players.length - 1];

      const innings = await tx.innings.create({
        data: {
          matchId,
          cycleId: cycle.id,
          inningsNumber: 1,
          battingTeamId: batFirst.id,
          bowlingTeamId: bowlFirst.id,
          strikerId: opener1.id,
          nonStrikerId: opener2.id,
          currentBowlerId: openingBowler.id,
        },
      });

      await tx.batterStats.createMany({
        data: [
          { inningsId: innings.id, playerId: opener1.id, battingPosition: 1 },
          { inningsId: innings.id, playerId: opener2.id, battingPosition: 2 },
        ],
      });

      await tx.bowlerStats.create({
        data: { inningsId: innings.id, playerId: openingBowler.id },
      });

      await tx.match.update({
        where: { id: matchId },
        data: {
          status: "LIVE",
          currentCycleId: cycle.id,
          currentInningsNumber: 1,
          isSimulating: true,
        },
      });

      return cycle.id;
    }, { maxWait: 10000, timeout: 15000 });

    return cycleId;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    commentaryQueue.setBroadcaster(async (commentary) => {
      await wsHub.broadcast({
        type: "commentary",
        seq: commentary.seq,
        matchId: commentary.matchId,
        commentary,
      });
    });

    const intervalMs = env.SIMULATOR_INTERVAL_MS;
    const scheduleNext = (delayMs: number) => {
      if (!this.running) return;
      const targetAt = Date.now() + delayMs;
      this.timer = setTimeout(async () => {
        const startedAt = Date.now();
        this.lastScheduleDelayMs = Math.max(0, startedAt - targetAt);
        if (!this.paused) {
          await this.tickWithLock();
        }
        const elapsed = Date.now() - startedAt;
        scheduleNext(Math.max(150, intervalMs - elapsed));
      }, delayMs);
    };
    scheduleNext(intervalMs);

    logger.info("Cricket match simulator started", {
      matchId: DEMO_MATCH_ID,
      intervalMs,
    });
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    void redisCoordinator.releaseLock(SIMULATOR_LOCK_KEY);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  isPaused(): boolean {
    return this.paused;
  }

  getLatencyStats() {
    return {
      scheduleDelayMs: this.lastScheduleDelayMs,
      txDurationMs: this.lastTxDurationMs,
      stepTotalMs: this.lastStepTotalMs,
      ...wsHub.getBroadcastMetrics(),
    };
  }

  async restartCycle(matchId = DEMO_MATCH_ID): Promise<MatchSnapshot | null> {
    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return null;
    const latestCycle = await prisma.matchCycle.findFirst({
      where: { matchId },
      orderBy: { cycleNumber: "desc" },
    });
    const nextCycleNumber = (latestCycle?.cycleNumber ?? 0) + 1;
    if (match.currentCycleId) {
      await prisma.matchCycle.updateMany({
        where: { id: match.currentCycleId, status: { not: "COMPLETED" } },
        data: {
          status: "COMPLETED",
          resultText: "Cycle restarted by referee",
          endedAt: new Date(),
        },
      });
    }
    const newCycleId = await this.startNewCycle(matchId, nextCycleNumber);
    const snapshot = await getMatchSnapshot(matchId);
    if (snapshot) {
      await wsHub.broadcast({
        type: "match_start",
        matchId,
        cycleId: newCycleId,
        cycleNumber: nextCycleNumber,
        snapshot,
      });
    }
    return snapshot;
  }

  private async tickWithLock(): Promise<void> {
    if (this.tickInFlight) return;
    const acquired = await redisCoordinator.acquireLock(SIMULATOR_LOCK_KEY, 4000);
    if (!acquired) return;
    await redisCoordinator.renewLock(SIMULATOR_LOCK_KEY, 4000);
    await this.stepMatch(DEMO_MATCH_ID, false);
  }

  async stepMatch(
    matchId = DEMO_MATCH_ID,
    forceWicket = false
  ): Promise<{ ball: BallPayload; snapshot: MatchSnapshot } | null> {
    if (this.tickInFlight) return null;
    this.tickInFlight = true;
    const stepT0 = performance.now();

    try {
      const txT0 = performance.now();
      const txResult = await prisma.$transaction(async (tx) => {
        const match = await tx.match.findUnique({ where: { id: matchId } });
        if (!match || !match.currentCycleId) return null;

        const [cycle, innings] = await Promise.all([
          tx.matchCycle.findUnique({ where: { id: match.currentCycleId } }),
          tx.innings.findUnique({
            where: {
              cycleId_inningsNumber: {
                cycleId: match.currentCycleId,
                inningsNumber: match.currentInningsNumber,
              },
            },
            include: {
              battingTeam: { include: { players: { orderBy: { battingOrder: "asc" } } } },
              bowlingTeam: { include: { players: { orderBy: { battingOrder: "asc" } } } },
              batterStats: { orderBy: { battingPosition: "asc" } },
              bowlerStats: true,
            },
          }),
        ]);
        if (!cycle || !innings || innings.isCompleted) return null;

        const strikerId = innings.strikerId ?? innings.battingTeam.players[0].id;
        const nonStrikerId = innings.nonStrikerId ?? innings.battingTeam.players[1].id;
        const currentBowlerId =
          innings.currentBowlerId ??
          innings.bowlingTeam.players[innings.bowlingTeam.players.length - 1].id;

        const usedBatterIds = new Set(innings.batterStats.map((b) => b.playerId));
        const nextBatter = innings.battingTeam.players.find(
          (p) => !usedBatterIds.has(p.id)
        );

        const eligibleBowlers = innings.bowlingTeam.players
          .filter((p) => p.bowlingStyle || p.battingOrder >= 5)
          .reverse();
        const bowlerOversMap = new Map(
          innings.bowlerStats.map((bw) => [bw.playerId, bw.legalBalls])
        );
        const nextBowler =
          eligibleBowlers.find(
            (p) => p.id !== currentBowlerId && (bowlerOversMap.get(p.id) ?? 0) < 24
          ) ??
          eligibleBowlers.find((p) => p.id !== currentBowlerId) ??
          innings.bowlingTeam.players[innings.bowlingTeam.players.length - 1];

        const outcome = pickWeightedOutcome(
          Math.random,
          innings.freeHitPending,
          forceWicket
        );
        const applied = applyDeliveryToState(
          {
            inningsNumber: innings.inningsNumber,
            totalRuns: innings.totalRuns,
            wickets: innings.wickets,
            legalBalls: innings.legalBalls,
            extras: innings.extras,
            wides: innings.wides,
            noBalls: innings.noBalls,
            targetRuns: innings.targetRuns,
            freeHitPending: innings.freeHitPending,
            strikerId,
            nonStrikerId,
            currentBowlerId,
            partnershipRuns: innings.partnershipRuns,
            partnershipBalls: innings.partnershipBalls,
            nextBatterId: nextBatter?.id ?? null,
            nextBowlerId: nextBowler?.id ?? null,
          },
          outcome
        );

        const existingOverDeliveries = await tx.ball.count({
          where: {
            cycleId: cycle.id,
            inningsNumber: innings.inningsNumber,
            overNumber: applied.overNumber,
          },
        });
        const ballInOver = existingOverDeliveries + 1;
        const nextSeq = match.currentSeq + 1;

        const strikerPlayer =
          innings.battingTeam.players.find((p) => p.id === strikerId) ??
          innings.battingTeam.players[0];
        const nonStrikerPlayer =
          innings.battingTeam.players.find((p) => p.id === nonStrikerId) ??
          innings.battingTeam.players[1];
        const bowlerPlayer =
          innings.bowlingTeam.players.find((p) => p.id === currentBowlerId) ??
          innings.bowlingTeam.players[0];

        const [createdBall] = await Promise.all([
          tx.ball.create({
            data: {
              matchId,
              cycleId: cycle.id,
              inningsId: innings.id,
              seq: nextSeq,
              inningsNumber: innings.inningsNumber,
              overNumber: applied.overNumber,
              ballInOver,
              batterId: strikerId,
              nonStrikerId,
              bowlerId: currentBowlerId,
              runsOffBat: outcome.runsOffBat,
              extras: outcome.extras,
              extraType: outcome.extraType,
              totalRuns: applied.totalDeliveryRuns,
              isWicket: outcome.isWicket,
              wicketType: outcome.wicketType,
              dismissedPlayerId: outcome.isWicket ? strikerId : null,
              isLegal: outcome.isLegal,
              isBoundaryFour: outcome.isBoundaryFour,
              isBoundarySix: outcome.isBoundarySix,
              isFreeHit: innings.freeHitPending && outcome.isLegal,
              outcomeLabel: outcome.outcomeLabel,
              scoreRunsAfter: applied.newTotalRuns,
              scoreWicketsAfter: applied.newWickets,
              oversAfter: applied.oversAfter,
            },
          }),
          tx.batterStats.upsert({
            where: { inningsId_playerId: { inningsId: innings.id, playerId: strikerId } },
            update: {
              runs: { increment: outcome.runsOffBat },
              ballsFaced: { increment: outcome.extraType === "WIDE" ? 0 : 1 },
              fours: { increment: outcome.isBoundaryFour ? 1 : 0 },
              sixes: { increment: outcome.isBoundarySix ? 1 : 0 },
              isOut: outcome.isWicket ? true : undefined,
              dismissalText: outcome.isWicket
                ? `${outcome.wicketType} b ${bowlerPlayer.name}`
                : undefined,
            },
            create: {
              inningsId: innings.id,
              playerId: strikerId,
              runs: outcome.runsOffBat,
              ballsFaced: outcome.extraType === "WIDE" ? 0 : 1,
              fours: outcome.isBoundaryFour ? 1 : 0,
              sixes: outcome.isBoundarySix ? 1 : 0,
              isOut: outcome.isWicket,
              dismissalText: outcome.isWicket
                ? `${outcome.wicketType} b ${bowlerPlayer.name}`
                : null,
              battingPosition: strikerPlayer.battingOrder,
            },
          }),
          ...(outcome.isWicket && !applied.inningsCompleted && nextBatter
            ? [
                tx.batterStats.upsert({
                  where: { inningsId_playerId: { inningsId: innings.id, playerId: nextBatter.id } },
                  update: {},
                  create: {
                    inningsId: innings.id,
                    playerId: nextBatter.id,
                    battingPosition: innings.batterStats.length + 1,
                  },
                }),
              ]
            : []),
          tx.bowlerStats.upsert({
            where: { inningsId_playerId: { inningsId: innings.id, playerId: currentBowlerId } },
            update: {
              legalBalls: { increment: outcome.isLegal ? 1 : 0 },
              runsConceded: { increment: applied.totalDeliveryRuns },
              wickets: { increment: outcome.isWicket && outcome.wicketType !== "Run Out" ? 1 : 0 },
              wides: { increment: outcome.extraType === "WIDE" ? 1 : 0 },
              noBalls: { increment: outcome.extraType === "NO_BALL" ? 1 : 0 },
            },
            create: {
              inningsId: innings.id,
              playerId: currentBowlerId,
              legalBalls: outcome.isLegal ? 1 : 0,
              runsConceded: applied.totalDeliveryRuns,
              wickets: outcome.isWicket && outcome.wicketType !== "Run Out" ? 1 : 0,
              wides: outcome.extraType === "WIDE" ? 1 : 0,
              noBalls: outcome.extraType === "NO_BALL" ? 1 : 0,
            },
          }),
          tx.innings.update({
            where: { id: innings.id },
            data: {
              totalRuns: applied.newTotalRuns,
              wickets: applied.newWickets,
              legalBalls: applied.newLegalBalls,
              extras: applied.newExtras,
              wides: applied.newWides,
              noBalls: applied.newNoBalls,
              strikerId: applied.nextStrikerId,
              nonStrikerId: applied.nextNonStrikerId,
              currentBowlerId: applied.nextBowlerId,
              freeHitPending: applied.nextFreeHitPending,
              partnershipRuns: applied.newPartnershipRuns,
              partnershipBalls: applied.newPartnershipBalls,
              completedOvers: applied.completedOvers,
              isCompleted: applied.inningsCompleted,
            },
          }),
          tx.match.update({
            where: { id: matchId },
            data: { currentSeq: nextSeq },
          }),
        ]);

        // Score predictions if over completed (or innings completed mid-over)
        let predictionScoreSummary: {
          inningsNumber: number;
          overNumber: number;
          actualOverRuns: number;
          actualBucket: PredictionBucket;
          scoredCount: number;
        } | null = null;

        if (applied.overCompleted || applied.inningsCompleted) {
          const overToScore = applied.overNumber;
          const overBalls = await tx.ball.findMany({
            where: {
              cycleId: cycle.id,
              inningsNumber: innings.inningsNumber,
              overNumber: overToScore,
            },
            select: { totalRuns: true },
          });
          const actualOverRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
          const actualBucket = getBucketForRuns(actualOverRuns);

          const pendingPredictions = await tx.prediction.findMany({
            where: {
              cycleId: cycle.id,
              inningsNumber: innings.inningsNumber,
              overNumber: overToScore,
              isScored: false,
            },
          });

          let scoredCount = 0;
          for (const pred of pendingPredictions) {
            const bucketStr: PredictionBucket =
              pred.bucket === "BUCKET_0_5"
                ? "0-5"
                : pred.bucket === "BUCKET_6_10"
                ? "6-10"
                : "11+";
            const pts = scorePredictionBucket(bucketStr, actualOverRuns);
            const updated = await tx.prediction.updateMany({
              where: { id: pred.id, isScored: false },
              data: {
                actualOverRuns,
                pointsAwarded: pts,
                isScored: true,
                scoredAt: new Date(),
              },
            });
            if (updated.count === 1) {
              scoredCount += 1;
              if (pts > 0) {
                await tx.user.update({
                  where: { id: pred.userId },
                  data: { totalPoints: { increment: pts } },
                });
              }
            }
          }

          if (scoredCount > 0) {
            predictionScoreSummary = {
              inningsNumber: innings.inningsNumber,
              overNumber: overToScore,
              actualOverRuns,
              actualBucket,
              scoredCount,
            };
          }
        }

        // Handle innings/match transitions
        let endedInningsNumber: number | null = null;
        let matchEndInfo: {
          cycleId: string;
          cycleNumber: number;
          resultText: string;
          winnerTeamId: string | null;
        } | null = null;
        let newCycleStarted: { cycleId: string; cycleNumber: number } | null = null;

        if (applied.inningsCompleted) {
          endedInningsNumber = innings.inningsNumber;

          if (innings.inningsNumber === 1) {
            const targetRuns = applied.newTotalRuns + 1;
            const secondBatPlayers = innings.bowlingTeam.players;
            const secondBowlPlayers = innings.battingTeam.players;
            const opener1 = secondBatPlayers[0];
            const opener2 = secondBatPlayers[1];
            const openingBowler = secondBowlPlayers[secondBowlPlayers.length - 1];

            await tx.matchCycle.update({
              where: { id: cycle.id },
              data: { targetRuns },
            });

            const innings2 = await tx.innings.create({
              data: {
                matchId,
                cycleId: cycle.id,
                inningsNumber: 2,
                battingTeamId: innings.bowlingTeamId,
                bowlingTeamId: innings.battingTeamId,
                targetRuns,
                strikerId: opener1.id,
                nonStrikerId: opener2.id,
                currentBowlerId: openingBowler.id,
              },
            });

            await tx.batterStats.createMany({
              data: [
                { inningsId: innings2.id, playerId: opener1.id, battingPosition: 1 },
                { inningsId: innings2.id, playerId: opener2.id, battingPosition: 2 },
              ],
            });
            await tx.bowlerStats.create({
              data: { inningsId: innings2.id, playerId: openingBowler.id },
            });

            await tx.match.update({
              where: { id: matchId },
              data: { currentInningsNumber: 2 },
            });
          } else {
            const innings1 = await tx.innings.findUnique({
              where: {
                cycleId_inningsNumber: { cycleId: cycle.id, inningsNumber: 1 },
              },
              include: { battingTeam: true },
            });
            const result = computeMatchResult({
              innings1Runs: innings1?.totalRuns ?? 0,
              innings1TeamId: innings.bowlingTeamId,
              innings1TeamName: innings1?.battingTeam.name ?? innings.bowlingTeam.name,
              innings2Runs: applied.newTotalRuns,
              innings2Wickets: applied.newWickets,
              innings2TeamId: innings.battingTeamId,
              innings2TeamName: innings.battingTeam.name,
            });

            await tx.matchCycle.update({
              where: { id: cycle.id },
              data: {
                status: "COMPLETED",
                winnerTeamId: result.winnerTeamId,
                resultText: result.resultText,
                endedAt: new Date(),
              },
            });

            matchEndInfo = {
              cycleId: cycle.id,
              cycleNumber: cycle.cycleNumber,
              resultText: result.resultText,
              winnerTeamId: result.winnerTeamId,
            };

            const nextCycleNumber = cycle.cycleNumber + 1;
            const batFirst = innings.battingTeam;
            const bowlFirst = innings.bowlingTeam;
            const newCycle = await tx.matchCycle.create({
              data: {
                matchId,
                cycleNumber: nextCycleNumber,
                status: "LIVE",
              },
            });
            const opener1 = batFirst.players[0];
            const opener2 = batFirst.players[1];
            const openingBowler = bowlFirst.players[bowlFirst.players.length - 1];

            const nextInnings = await tx.innings.create({
              data: {
                matchId,
                cycleId: newCycle.id,
                inningsNumber: 1,
                battingTeamId: batFirst.id,
                bowlingTeamId: bowlFirst.id,
                strikerId: opener1.id,
                nonStrikerId: opener2.id,
                currentBowlerId: openingBowler.id,
              },
            });
            await tx.batterStats.createMany({
              data: [
                { inningsId: nextInnings.id, playerId: opener1.id, battingPosition: 1 },
                { inningsId: nextInnings.id, playerId: opener2.id, battingPosition: 2 },
              ],
            });
            await tx.bowlerStats.create({
              data: { inningsId: nextInnings.id, playerId: openingBowler.id },
            });
            await tx.match.update({
              where: { id: matchId },
              data: {
                currentCycleId: newCycle.id,
                currentInningsNumber: 1,
                status: "LIVE",
              },
            });

            newCycleStarted = {
              cycleId: newCycle.id,
              cycleNumber: nextCycleNumber,
            };
          }
        }

        const ballPayload: BallPayload = {
          id: createdBall.id,
          matchId,
          cycleId: cycle.id,
          cycleNumber: cycle.cycleNumber,
          seq: createdBall.seq,
          inningsNumber: createdBall.inningsNumber,
          overNumber: createdBall.overNumber,
          ballInOver: createdBall.ballInOver,
          batterId: strikerId,
          batterName: strikerPlayer.name,
          nonStrikerId,
          nonStrikerName: nonStrikerPlayer.name,
          bowlerId: currentBowlerId,
          bowlerName: bowlerPlayer.name,
          runsOffBat: createdBall.runsOffBat,
          extras: createdBall.extras,
          extraType: createdBall.extraType,
          totalRuns: createdBall.totalRuns,
          isWicket: createdBall.isWicket,
          wicketType: createdBall.wicketType,
          dismissedPlayerId: createdBall.dismissedPlayerId,
          isLegal: createdBall.isLegal,
          isBoundaryFour: createdBall.isBoundaryFour,
          isBoundarySix: createdBall.isBoundarySix,
          isFreeHit: createdBall.isFreeHit,
          outcomeLabel: createdBall.outcomeLabel,
          scoreRunsAfter: createdBall.scoreRunsAfter,
          scoreWicketsAfter: createdBall.scoreWicketsAfter,
          oversAfter: createdBall.oversAfter,
          createdAt: createdBall.createdAt.toISOString(),
          commentary: null,
        };

        return {
          ballPayload,
          cycleId: cycle.id,
          predictionScoreSummary,
          endedInningsNumber,
          matchEndInfo,
          newCycleStarted,
        };
      }, { maxWait: 10000, timeout: 15000 });

      if (!txResult) return null;
      this.lastTxDurationMs = Number((performance.now() - txT0).toFixed(2));

      // Broadcast immediately after DB commit without waiting on extra snapshot DB round-trips;
      // refresh the cached full snapshot asynchronously in the background when needed.
      const cached = wsHub.getCachedSnapshot(matchId);
      const snapshot =
        cached &&
        cached.cycleId === txResult.cycleId &&
        txResult.endedInningsNumber === null &&
        !txResult.newCycleStarted
          ? {
              ...cached,
              currentSeq: txResult.ballPayload.seq,
              recentBalls: [...cached.recentBalls, txResult.ballPayload].slice(-24),
              innings: cached.innings.map((inn) =>
                inn.inningsNumber === txResult.ballPayload.inningsNumber
                  ? {
                      ...inn,
                      totalRuns: txResult.ballPayload.scoreRunsAfter,
                      wickets: txResult.ballPayload.scoreWicketsAfter,
                      overs: txResult.ballPayload.oversAfter,
                    }
                  : inn
              ),
            }
          : await getMatchSnapshot(matchId);

      // Keep WS ball payload compact by omitting redundant 24-ball history array
      const wsSnapshot = snapshot ? { ...snapshot, recentBalls: [] } : undefined;
      if (snapshot) {
        wsHub.updateCachedSnapshot(matchId, snapshot);
      }

      // Broadcast committed delivery immediately (<500ms, never waiting for AI or extra DB reads)
      await wsHub.broadcast({
        type: "ball",
        seq: txResult.ballPayload.seq,
        matchId,
        broadcastedAt: new Date().toISOString(),
        ball: txResult.ballPayload,
        ...(wsSnapshot ? { snapshot: wsSnapshot } : {}),
      });
      this.lastStepTotalMs = Number((performance.now() - stepT0).toFixed(2));

      // Refresh full batter/bowler snapshot asynchronously in background so REST + subsequent balls stay exact
      void getMatchSnapshot(matchId).then((fresh) => {
        if (fresh) {
          wsHub.updateCachedSnapshot(matchId, fresh);
        }
      });

      // Async AI commentary queue
      commentaryQueue.enqueue(txResult.ballPayload);

      // Async wicket push notifications
      if (txResult.ballPayload.isWicket) {
        void pushService.notifyWicket({
          matchId,
          batterName: txResult.ballPayload.batterName,
          bowlerName: txResult.ballPayload.bowlerName,
          wicketType: txResult.ballPayload.wicketType,
          scoreText: `${txResult.ballPayload.scoreRunsAfter}/${txResult.ballPayload.scoreWicketsAfter}`,
        });
      }

      if (txResult.predictionScoreSummary) {
        await wsHub.broadcast({
          type: "prediction_result",
          matchId,
          cycleId: txResult.cycleId,
          ...txResult.predictionScoreSummary,
        });
        const lb = await getMatchLeaderboard(matchId);
        await wsHub.broadcast({
          type: "leaderboard",
          matchId,
          entries: lb.entries,
        });
      }

      if (txResult.endedInningsNumber !== null) {
        const endedNum = txResult.endedInningsNumber;
        void generateInningsSummary(matchId, txResult.cycleId, endedNum).then(
          async (summary) => {
            if (summary) {
              await wsHub.broadcast({
                type: "innings_end",
                matchId,
                cycleId: txResult.cycleId,
                inningsNumber: endedNum,
                summary,
              });
            }
          }
        );
      }

      if (txResult.matchEndInfo) {
        await wsHub.broadcast({
          type: "match_end",
          matchId,
          ...txResult.matchEndInfo,
        });
      }

      if (txResult.newCycleStarted && snapshot) {
        await wsHub.broadcast({
          type: "match_start",
          matchId,
          cycleId: txResult.newCycleStarted.cycleId,
          cycleNumber: txResult.newCycleStarted.cycleNumber,
          snapshot,
        });
      }

      const finalSnapshot = snapshot ?? (await getMatchSnapshot(matchId));
      return finalSnapshot ? { ball: txResult.ballPayload, snapshot: finalSnapshot } : null;
    } catch (err) {
      logger.error("Simulator step failed", {
        matchId,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    } finally {
      this.tickInFlight = false;
    }
  }
}

export const matchSimulator = new MatchSimulator();
