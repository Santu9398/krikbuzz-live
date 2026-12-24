import type {
  BallPayload,
  BatterRow,
  BowlerRow,
  InningsSnapshot,
  InningsSummaryPayload,
  LeaderboardEntry,
  MatchSnapshot,
} from "@krikbuzz/shared";
import {
  calculateRequiredRunRate,
  calculateRunRate,
  formatOvers,
} from "@krikbuzz/shared";
import { prisma } from "../config/prisma";

export async function getMatchSnapshot(matchId: string): Promise<MatchSnapshot | null> {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match || !match.currentCycleId) return null;

  const [cycle, recentBallsDb] = await Promise.all([
    prisma.matchCycle.findUnique({
      where: { id: match.currentCycleId },
      include: {
        innings: {
          orderBy: { inningsNumber: "asc" },
          include: {
            battingTeam: true,
            bowlingTeam: true,
            batterStats: {
              include: { player: true },
              orderBy: { battingPosition: "asc" },
            },
            bowlerStats: {
              include: { player: true },
              orderBy: { player: { battingOrder: "asc" } },
            },
          },
        },
        inningsSummaries: {
          orderBy: { inningsNumber: "asc" },
        },
      },
    }),
    prisma.ball.findMany({
      where: { matchId, cycleId: match.currentCycleId },
      orderBy: { seq: "desc" },
      take: 24,
      include: {
        batter: true,
        nonStriker: true,
        bowler: true,
        commentary: true,
      },
    }),
  ]);

  if (!cycle) return null;

  const inningsSnapshots: InningsSnapshot[] = cycle.innings.map((inn) => {
    const remainingBalls = Math.max(0, 120 - inn.legalBalls);
    const remainingRuns =
      inn.targetRuns !== null ? Math.max(0, inn.targetRuns - inn.totalRuns) : null;

    const batters: BatterRow[] = inn.batterStats.map((b) => ({
      playerId: b.playerId,
      name: b.player.name,
      role: b.player.role,
      runs: b.runs,
      ballsFaced: b.ballsFaced,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate:
        b.ballsFaced > 0 ? Number(((b.runs * 100) / b.ballsFaced).toFixed(1)) : 0,
      isOut: b.isOut,
      dismissalText: b.dismissalText,
      battingPosition: b.battingPosition,
      isStriker: inn.strikerId === b.playerId,
      isNonStriker: inn.nonStrikerId === b.playerId,
    }));

    const bowlers: BowlerRow[] = inn.bowlerStats.map((bw) => ({
      playerId: bw.playerId,
      name: bw.player.name,
      overs: formatOvers(bw.legalBalls),
      legalBalls: bw.legalBalls,
      maidens: bw.maidens,
      runsConceded: bw.runsConceded,
      wickets: bw.wickets,
      wides: bw.wides,
      noBalls: bw.noBalls,
      economy:
        bw.legalBalls > 0
          ? Number(((bw.runsConceded * 6) / bw.legalBalls).toFixed(2))
          : 0,
      isCurrentBowler: inn.currentBowlerId === bw.playerId,
    }));

    return {
      id: inn.id,
      inningsNumber: inn.inningsNumber,
      battingTeamId: inn.battingTeamId,
      battingTeamName: inn.battingTeam.name,
      battingTeamShort: inn.battingTeam.shortName,
      battingTeamColor: inn.battingTeam.primaryColor,
      bowlingTeamId: inn.bowlingTeamId,
      bowlingTeamName: inn.bowlingTeam.name,
      bowlingTeamShort: inn.bowlingTeam.shortName,
      bowlingTeamColor: inn.bowlingTeam.primaryColor,
      totalRuns: inn.totalRuns,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
      overs: formatOvers(inn.legalBalls),
      runRate: calculateRunRate(inn.totalRuns, inn.legalBalls),
      requiredRunRate:
        inn.inningsNumber === 2 && remainingRuns !== null
          ? calculateRequiredRunRate(remainingRuns, remainingBalls)
          : null,
      targetRuns: inn.targetRuns,
      remainingRuns,
      remainingBalls,
      extras: inn.extras,
      wides: inn.wides,
      noBalls: inn.noBalls,
      freeHitPending: inn.freeHitPending,
      partnershipRuns: inn.partnershipRuns,
      partnershipBalls: inn.partnershipBalls,
      isCompleted: inn.isCompleted,
      strikerId: inn.strikerId,
      nonStrikerId: inn.nonStrikerId,
      currentBowlerId: inn.currentBowlerId,
      batters,
      bowlers,
    };
  });

  const activeInnings =
    inningsSnapshots.find((i) => i.inningsNumber === match.currentInningsNumber) ??
    inningsSnapshots[inningsSnapshots.length - 1];

  const currentOverIndex = activeInnings
    ? Math.floor(activeInnings.legalBalls / 6) + 1
    : 1;
  const ballsIntoCurrentOver = activeInnings ? activeInnings.legalBalls % 6 : 0;

  // Check if any ball (even illegal wide/no-ball) has already been bowled in currentOverIndex
  const currentOverStarted =
    activeInnings && !activeInnings.isCompleted
      ? (await prisma.ball.count({
          where: {
            cycleId: cycle.id,
            inningsNumber: activeInnings.inningsNumber,
            overNumber: currentOverIndex,
          },
        })) > 0
      : false;

  const upcomingOverNumber =
    activeInnings && currentOverIndex < 20
      ? currentOverStarted
        ? currentOverIndex + 1
        : currentOverIndex
      : 20;

  const upcomingInnings = activeInnings?.inningsNumber ?? 1;
  const upcomingOverHasStarted =
    activeInnings
      ? (await prisma.ball.count({
          where: {
            cycleId: cycle.id,
            inningsNumber: upcomingInnings,
            overNumber: upcomingOverNumber,
          },
        })) > 0
      : false;

  const recentBalls: BallPayload[] = [...recentBallsDb]
    .reverse()
    .map((b) => ({
      id: b.id,
      matchId: b.matchId,
      cycleId: b.cycleId,
      cycleNumber: cycle.cycleNumber,
      seq: b.seq,
      inningsNumber: b.inningsNumber,
      overNumber: b.overNumber,
      ballInOver: b.ballInOver,
      batterId: b.batterId,
      batterName: b.batter.name,
      nonStrikerId: b.nonStrikerId,
      nonStrikerName: b.nonStriker.name,
      bowlerId: b.bowlerId,
      bowlerName: b.bowler.name,
      runsOffBat: b.runsOffBat,
      extras: b.extras,
      extraType: b.extraType,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
      dismissedPlayerId: b.dismissedPlayerId,
      isLegal: b.isLegal,
      isBoundaryFour: b.isBoundaryFour,
      isBoundarySix: b.isBoundarySix,
      isFreeHit: b.isFreeHit,
      outcomeLabel: b.outcomeLabel,
      scoreRunsAfter: b.scoreRunsAfter,
      scoreWicketsAfter: b.scoreWicketsAfter,
      oversAfter: b.oversAfter,
      createdAt: b.createdAt.toISOString(),
      commentary: b.commentary
        ? {
            id: b.commentary.id,
            matchId: b.commentary.matchId,
            cycleId: b.commentary.cycleId,
            seq: b.commentary.seq,
            text: b.commentary.text,
            source: b.commentary.source === "ai" ? "ai" : "fallback",
            provider: b.commentary.provider,
            model: b.commentary.model,
            createdAt: b.commentary.createdAt.toISOString(),
          }
        : null,
    }));

  const inningsSummaries: InningsSummaryPayload[] = cycle.inningsSummaries.map((s) => ({
    id: s.id,
    matchId: s.matchId,
    cycleId: s.cycleId,
    inningsNumber: s.inningsNumber,
    highlights: Array.isArray(s.highlights) ? (s.highlights as string[]) : [],
    summaryText: s.summaryText,
    source: s.source === "ai" ? "ai" : "fallback",
    createdAt: s.createdAt.toISOString(),
  }));

  return {
    id: match.id,
    title: match.title,
    format: match.format,
    venue: match.venue,
    status: match.status,
    cycleId: cycle.id,
    cycleNumber: cycle.cycleNumber,
    currentInningsNumber: match.currentInningsNumber,
    currentSeq: match.currentSeq,
    isSimulating: match.isSimulating,
    resultText: cycle.resultText,
    winnerTeamId: cycle.winnerTeamId,
    innings: inningsSnapshots,
    recentBalls,
    inningsSummaries,
    upcomingPredictionOver: {
      innings: upcomingInnings,
      over: upcomingOverNumber,
      isLocked: upcomingOverHasStarted || (activeInnings?.isCompleted ?? false),
      secondsRemainingEstimate: currentOverStarted
        ? Math.max(0, (6 - ballsIntoCurrentOver) * 2)
        : 12,
    },
  };
}

export async function getBallsSince(
  matchId: string,
  sinceSeq: number,
  limit = 500
): Promise<BallPayload[]> {
  const balls = await prisma.ball.findMany({
    where: {
      matchId,
      seq: { gt: sinceSeq },
    },
    orderBy: { seq: "asc" },
    take: limit,
    include: {
      cycle: { select: { cycleNumber: true } },
      batter: true,
      nonStriker: true,
      bowler: true,
      commentary: true,
    },
  });

  return balls.map((b) => ({
    id: b.id,
    matchId: b.matchId,
    cycleId: b.cycleId,
    cycleNumber: b.cycle.cycleNumber,
    seq: b.seq,
    inningsNumber: b.inningsNumber,
    overNumber: b.overNumber,
    ballInOver: b.ballInOver,
    batterId: b.batterId,
    batterName: b.batter.name,
    nonStrikerId: b.nonStrikerId,
    nonStrikerName: b.nonStriker.name,
    bowlerId: b.bowlerId,
    bowlerName: b.bowler.name,
    runsOffBat: b.runsOffBat,
    extras: b.extras,
    extraType: b.extraType,
    totalRuns: b.totalRuns,
    isWicket: b.isWicket,
    wicketType: b.wicketType,
    dismissedPlayerId: b.dismissedPlayerId,
    isLegal: b.isLegal,
    isBoundaryFour: b.isBoundaryFour,
    isBoundarySix: b.isBoundarySix,
    isFreeHit: b.isFreeHit,
    outcomeLabel: b.outcomeLabel,
    scoreRunsAfter: b.scoreRunsAfter,
    scoreWicketsAfter: b.scoreWicketsAfter,
    oversAfter: b.oversAfter,
    createdAt: b.createdAt.toISOString(),
    commentary: b.commentary
      ? {
          id: b.commentary.id,
          matchId: b.commentary.matchId,
          cycleId: b.commentary.cycleId,
          seq: b.commentary.seq,
          text: b.commentary.text,
          source: b.commentary.source === "ai" ? "ai" : "fallback",
          provider: b.commentary.provider,
          model: b.commentary.model,
          createdAt: b.commentary.createdAt.toISOString(),
        }
      : null,
  }));
}

export async function getMatchLeaderboard(
  matchId: string,
  currentUserId?: string
): Promise<{ entries: LeaderboardEntry[]; currentUserRank: LeaderboardEntry | null }> {
  const users = await prisma.user.findMany({
    where: {
      role: "fan",
    },
    select: {
      id: true,
      name: true,
      totalPoints: true,
      predictions: {
        where: { matchId },
        select: {
          pointsAwarded: true,
          isScored: true,
        },
      },
    },
    orderBy: [{ totalPoints: "desc" }, { createdAt: "asc" }],
    take: 100,
  });

  const ranked = users
    .map((u) => {
      const scored = u.predictions.filter((p) => p.isScored);
      const correct = scored.filter((p) => p.pointsAwarded === 10).length;
      const total = u.predictions.length;
      const accuracy =
        scored.length > 0 ? Number(((correct / scored.length) * 100).toFixed(1)) : 0;
      return {
        userId: u.id,
        username: u.name,
        totalPoints: u.totalPoints,
        correctPredictions: correct,
        totalPredictions: total,
        accuracy,
      };
    })
    .sort((a, b) => b.totalPoints - a.totalPoints || b.correctPredictions - a.correctPredictions)
    .map((item, idx) => ({
      rank: idx + 1,
      ...item,
    }));

  const currentUserRank = currentUserId
    ? ranked.find((entry) => entry.userId === currentUserId) ?? null
    : null;

  return {
    entries: ranked,
    currentUserRank,
  };
}
