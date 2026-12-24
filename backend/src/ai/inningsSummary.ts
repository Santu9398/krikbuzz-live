import type { InningsSummaryPayload } from "@krikbuzz/shared";
import { calculateRunRate, formatOvers } from "@krikbuzz/shared";
import { prisma } from "../config/prisma";
import { getLLMProvider, recordAiMetric } from "./provider";

export async function generateInningsSummary(
  matchId: string,
  cycleId: string,
  inningsNumber: number
): Promise<InningsSummaryPayload | null> {
  const existing = await prisma.inningsSummary.findUnique({
    where: { cycleId_inningsNumber: { cycleId, inningsNumber } },
  });
  if (existing) {
    return {
      id: existing.id,
      matchId: existing.matchId,
      cycleId: existing.cycleId,
      inningsNumber: existing.inningsNumber,
      highlights: Array.isArray(existing.highlights)
        ? (existing.highlights as string[])
        : [],
      summaryText: existing.summaryText,
      source: existing.source === "ai" ? "ai" : "fallback",
      createdAt: existing.createdAt.toISOString(),
    };
  }

  const innings = await prisma.innings.findUnique({
    where: { cycleId_inningsNumber: { cycleId, inningsNumber } },
    include: {
      battingTeam: true,
      bowlingTeam: true,
      batterStats: {
        include: { player: true },
        orderBy: [{ runs: "desc" }, { ballsFaced: "asc" }],
      },
      bowlerStats: {
        include: { player: true },
        orderBy: [{ wickets: "desc" }, { runsConceded: "asc" }],
      },
    },
  });

  if (!innings) return null;

  const topBatter = innings.batterStats[0];
  const topBowler = innings.bowlerStats[0];
  const totalFours = innings.batterStats.reduce((s, b) => s + b.fours, 0);
  const totalSixes = innings.batterStats.reduce((s, b) => s + b.sixes, 0);
  const overs = formatOvers(innings.legalBalls);
  const crr = calculateRunRate(innings.totalRuns, innings.legalBalls);

  const deterministicHighlights: [string, string, string] = [
    `${innings.battingTeam.name} posted ${innings.totalRuns}/${innings.wickets} in ${overs} overs (CRR ${crr}).`,
    topBatter
      ? `Top batter: ${topBatter.player.name} scored ${topBatter.runs} off ${topBatter.ballsFaced} balls (${topBatter.fours}x4, ${topBatter.sixes}x6).`
      : `Team boundary count reached ${totalFours} fours and ${totalSixes} sixes.`,
    topBowler
      ? `Bowling leader: ${topBowler.player.name} returned ${topBowler.wickets}/${topBowler.runsConceded} in ${formatOvers(topBowler.legalBalls)} overs.`
      : `${innings.bowlingTeam.name} conceded ${innings.extras} extras (${innings.wides} wides, ${innings.noBalls} no-balls).`,
  ];

  let highlights: string[] = deterministicHighlights;
  let summaryText = deterministicHighlights.join(" ");
  let source: "ai" | "fallback" = "fallback";

  const provider = getLLMProvider();
  if (provider.isConfigured()) {
    const prompt = `Summarize this completed T20 innings into EXACTLY 3 concise bullet highlights using ONLY these verified facts.
Return strict JSON: {"highlights":["...","...","..."],"summary":"one sentence"}.
Facts: ${JSON.stringify({
      battingTeam: innings.battingTeam.name,
      bowlingTeam: innings.bowlingTeam.name,
      totalRuns: innings.totalRuns,
      wickets: innings.wickets,
      overs,
      crr,
      topBatter: topBatter
        ? { name: topBatter.player.name, runs: topBatter.runs, balls: topBatter.ballsFaced }
        : null,
      topBowler: topBowler
        ? {
            name: topBowler.player.name,
            wickets: topBowler.wickets,
            runsConceded: topBowler.runsConceded,
          }
        : null,
      fours: totalFours,
      sixes: totalSixes,
    })}`;

    const aiRes = await provider.generateText(prompt, {
      temperature: 0.25,
      maxOutputTokens: 200,
      timeoutMs: 6500,
      purpose: "summary",
    });

    if (aiRes?.text) {
      const matchJson = aiRes.text.match(/\{[\s\S]*\}/);
      if (matchJson) {
        try {
          const parsed = JSON.parse(matchJson[0]) as {
            highlights?: unknown;
            summary?: string;
          };
          if (
            Array.isArray(parsed.highlights) &&
            parsed.highlights.length === 3 &&
            parsed.highlights.every((h) => typeof h === "string" && h.trim().length > 8)
          ) {
            highlights = parsed.highlights.map((h) => h.trim());
            summaryText =
              typeof parsed.summary === "string" && parsed.summary.trim().length > 10
                ? parsed.summary.trim()
                : highlights.join(" ");
            source = "ai";
            recordAiMetric("summaryAi", 1);
          }
        } catch {
          // keep deterministic 3 highlights
        }
      }
    }
  }

  if (source === "fallback") {
    recordAiMetric("summaryFallback", 1);
  }

  const saved = await prisma.inningsSummary.create({
    data: {
      matchId,
      cycleId,
      inningsNumber,
      highlights,
      summaryText,
      source,
    },
  });

  return {
    id: saved.id,
    matchId: saved.matchId,
    cycleId: saved.cycleId,
    inningsNumber: saved.inningsNumber,
    highlights: Array.isArray(saved.highlights) ? (saved.highlights as string[]) : highlights,
    summaryText: saved.summaryText,
    source: saved.source === "ai" ? "ai" : "fallback",
    createdAt: saved.createdAt.toISOString(),
  };
}
