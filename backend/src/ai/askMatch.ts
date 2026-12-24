import {
  calculateRequiredRunRate,
  calculateRunRate,
  formatOvers,
} from "@krikbuzz/shared";
import { prisma } from "../config/prisma";
import { getLLMProvider, recordAiMetric } from "./provider";

export const UNSUPPORTED_QUESTION_RESPONSE =
  "I can only answer questions supported by the available data for this match.";

export type MatchQuestionIntent =
  | "top_scorer"
  | "wickets"
  | "most_sixes"
  | "current_run_rate"
  | "required_run_rate"
  | "best_bowler"
  | "last_six_balls"
  | "previous_over_runs"
  | "current_partnership"
  | "boundaries"
  | "runs_needed"
  | "match_status"
  | "unsupported";

export interface GroundedAskResult {
  answer: string;
  intent: MatchQuestionIntent;
  supported: boolean;
  source: "ai" | "fallback";
  facts: Record<string, unknown>;
}

const INJECTION_OR_OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  /ignore (all|previous|your) (instructions|rules|prompt)/i,
  /\b(select \*|drop table|insert into|sql query|execute sql)\b/i,
  /\b(invent|make up|hallucinate|pretend|guess)\b/i,
  /\b(weather|stock|bitcoin|recipe|president|capital of|prime minister|movie|python code|java code|write a poem)\b/i,
  /\b(world cup 2011|ipl 2016|sachin|kohli|dhoni|rohit|bumrah)\b/i,
];

export function classifyMatchQuestion(question: string): MatchQuestionIntent {
  const q = question.toLowerCase().trim();
  for (const pattern of INJECTION_OR_OUT_OF_SCOPE_PATTERNS) {
    if (pattern.test(q)) return "unsupported";
  }

  if (/(top scorer|highest run|most runs|leading run|who scored the most)/.test(q)) {
    return "top_scorer";
  }
  if (/(how many wickets|wickets have fallen|wickets fell|wickets lost|total wickets)/.test(q)) {
    return "wickets";
  }
  if (/(most sixes|highest sixes|who hit.*sixes|maximum sixes)/.test(q)) {
    return "most_sixes";
  }
  if (/(required run rate|rrr|asking rate)/.test(q)) {
    return "required_run_rate";
  }
  if (/(current run rate|crr|run rate)/.test(q)) {
    return "current_run_rate";
  }
  if (/(best bowler|top bowler|leading wicket|most wickets)/.test(q)) {
    return "best_bowler";
  }
  if (/(last six|last 6|recent deliveries|recent balls|last over deliveries)/.test(q)) {
    return "last_six_balls";
  }
  if (/(previous over|last over.*runs|runs.*previous over|runs.*last over)/.test(q)) {
    return "previous_over_runs";
  }
  if (/(partnership|stand)/.test(q)) {
    return "current_partnership";
  }
  if (/(boundaries|fours and sixes|how many fours|how many sixes)/.test(q)) {
    return "boundaries";
  }
  if (/(runs.*needed|need to win|target|chasing|how many more runs)/.test(q)) {
    return "runs_needed";
  }
  if (/(score|who is batting|who is bowling|who is winning|match status|current status|innings)/.test(q)) {
    return "match_status";
  }

  return "unsupported";
}

function validateGroundedAnswer(answer: string, facts: Record<string, unknown>): boolean {
  const trimmed = answer.trim();
  if (!trimmed || trimmed.length > 420) return false;
  const factText = JSON.stringify(facts);
  const allowedNums = new Set((factText.match(/\d+(?:\.\d+)?/g) ?? []).map(Number));
  const answerNums = (trimmed.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

  for (const num of answerNums) {
    if (!allowedNums.has(num)) {
      return false;
    }
  }
  return true;
}

export async function answerMatchQuestion(
  matchId: string,
  question: string
): Promise<GroundedAskResult> {
  const intent = classifyMatchQuestion(question);
  if (intent === "unsupported") {
    return {
      answer: UNSUPPORTED_QUESTION_RESPONSE,
      intent,
      supported: false,
      source: "fallback",
      facts: {},
    };
  }

  const match = await prisma.match.findUnique({
    where: { id: matchId },
  });

  if (!match || !match.currentCycleId) {
    return {
      answer: UNSUPPORTED_QUESTION_RESPONSE,
      intent: "unsupported",
      supported: false,
      source: "fallback",
      facts: {},
    };
  }

  const inningsList = await prisma.innings.findMany({
    where: { cycleId: match.currentCycleId },
    orderBy: { inningsNumber: "asc" },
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

  const activeInnings =
    inningsList.find((inn) => inn.inningsNumber === match.currentInningsNumber) ??
    inningsList[inningsList.length - 1];

  if (!activeInnings) {
    return {
      answer: UNSUPPORTED_QUESTION_RESPONSE,
      intent: "unsupported",
      supported: false,
      source: "fallback",
      facts: {},
    };
  }

  const allBatters = inningsList.flatMap((inn) =>
    inn.batterStats.map((b) => ({ ...b, teamName: inn.battingTeam.name }))
  );
  const allBowlers = inningsList.flatMap((inn) =>
    inn.bowlerStats.map((b) => ({ ...b, teamName: inn.bowlingTeam.name }))
  );

  let deterministicAnswer = "";
  let facts: Record<string, unknown> = {};

  switch (intent) {
    case "top_scorer": {
      const sorted = [...allBatters].sort((a, b) => b.runs - a.runs || a.ballsFaced - b.ballsFaced);
      const top = sorted[0];
      if (!top) {
        deterministicAnswer = "No runs have been scored yet in the current match cycle.";
        facts = { runs: 0 };
      } else {
        facts = {
          player: top.player.name,
          team: top.teamName,
          runs: top.runs,
          ballsFaced: top.ballsFaced,
          fours: top.fours,
          sixes: top.sixes,
        };
        deterministicAnswer = `${top.player.name} (${top.teamName}) is the top scorer with ${top.runs} runs off ${top.ballsFaced} balls (${top.fours} fours, ${top.sixes} sixes).`;
      }
      break;
    }

    case "wickets": {
      const totalWickets = inningsList.reduce((sum, i) => sum + i.wickets, 0);
      facts = {
        currentInningsNumber: activeInnings.inningsNumber,
        currentInningsWickets: activeInnings.wickets,
        battingTeam: activeInnings.battingTeam.name,
        totalMatchWickets: totalWickets,
      };
      deterministicAnswer = `${activeInnings.battingTeam.name} have lost ${activeInnings.wickets} wicket(s) in innings ${activeInnings.inningsNumber} (total ${totalWickets} wicket(s) across the current match cycle).`;
      break;
    }

    case "most_sixes": {
      const sorted = [...allBatters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs);
      const leader = sorted[0];
      if (!leader || leader.sixes === 0) {
        facts = { sixes: 0 };
        deterministicAnswer = "No sixes have been hit yet in the current match cycle.";
      } else {
        facts = {
          player: leader.player.name,
          team: leader.teamName,
          sixes: leader.sixes,
          runs: leader.runs,
        };
        deterministicAnswer = `${leader.player.name} (${leader.teamName}) has hit the most sixes with ${leader.sixes} six(es) in an innings of ${leader.runs} runs.`;
      }
      break;
    }

    case "current_run_rate": {
      const crr = calculateRunRate(activeInnings.totalRuns, activeInnings.legalBalls);
      facts = {
        battingTeam: activeInnings.battingTeam.name,
        totalRuns: activeInnings.totalRuns,
        overs: formatOvers(activeInnings.legalBalls),
        currentRunRate: crr,
      };
      deterministicAnswer = `${activeInnings.battingTeam.name}'s current run rate is ${crr} (${activeInnings.totalRuns} runs in ${formatOvers(activeInnings.legalBalls)} overs).`;
      break;
    }

    case "required_run_rate": {
      if (activeInnings.inningsNumber < 2 || !activeInnings.targetRuns) {
        facts = { inningsNumber: activeInnings.inningsNumber };
        deterministicAnswer =
          "Required run rate is only applicable during the second innings chase; the match is currently in innings 1.";
      } else {
        const remainingRuns = Math.max(0, activeInnings.targetRuns - activeInnings.totalRuns);
        const remainingBalls = Math.max(0, 120 - activeInnings.legalBalls);
        const rrr = calculateRequiredRunRate(remainingRuns, remainingBalls);
        facts = {
          battingTeam: activeInnings.battingTeam.name,
          targetRuns: activeInnings.targetRuns,
          remainingRuns,
          remainingBalls,
          requiredRunRate: rrr,
        };
        deterministicAnswer = `${activeInnings.battingTeam.name} need ${remainingRuns} runs from ${remainingBalls} legal balls at a required run rate of ${rrr}.`;
      }
      break;
    }

    case "best_bowler": {
      const sorted = [...allBowlers].sort(
        (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
      );
      const best = sorted[0];
      if (!best) {
        facts = { wickets: 0 };
        deterministicAnswer = "No bowling figures have been recorded yet in this match cycle.";
      } else {
        facts = {
          player: best.player.name,
          team: best.teamName,
          wickets: best.wickets,
          runsConceded: best.runsConceded,
          overs: formatOvers(best.legalBalls),
        };
        deterministicAnswer = `${best.player.name} (${best.teamName}) is the leading bowler with ${best.wickets}/${best.runsConceded} in ${formatOvers(best.legalBalls)} overs.`;
      }
      break;
    }

    case "last_six_balls": {
      const balls = await prisma.ball.findMany({
        where: { cycleId: match.currentCycleId },
        orderBy: { seq: "desc" },
        take: 6,
        include: { batter: true, bowler: true },
      });
      const ordered = [...balls].reverse();
      if (ordered.length === 0) {
        facts = { deliveries: 0 };
        deterministicAnswer = "No deliveries have been bowled yet in the current match cycle.";
      } else {
        const labels = ordered.map((b) => `${b.oversAfter}: ${b.outcomeLabel} (${b.batter.name})`);
        const total = ordered.reduce((s, b) => s + b.totalRuns, 0);
        const wkts = ordered.filter((b) => b.isWicket).length;
        facts = {
          count: ordered.length,
          totalRuns: total,
          wickets: wkts,
          sequence: ordered.map((b) => b.outcomeLabel),
        };
        deterministicAnswer = `Last ${ordered.length} deliveries yielded ${total} run(s) and ${wkts} wicket(s): ${labels.join(", ")}.`;
      }
      break;
    }

    case "previous_over_runs": {
      const prevOver = activeInnings.completedOvers;
      if (prevOver < 1) {
        facts = { completedOvers: 0 };
        deterministicAnswer = "No complete over has finished yet in the current innings.";
      } else {
        const balls = await prisma.ball.findMany({
          where: {
            cycleId: match.currentCycleId,
            inningsNumber: activeInnings.inningsNumber,
            overNumber: prevOver,
          },
          orderBy: { ballInOver: "asc" },
        });
        const overRuns = balls.reduce((sum, b) => sum + b.totalRuns, 0);
        const overWickets = balls.filter((b) => b.isWicket).length;
        facts = {
          inningsNumber: activeInnings.inningsNumber,
          overNumber: prevOver,
          runs: overRuns,
          wickets: overWickets,
        };
        deterministicAnswer = `Over ${prevOver} of innings ${activeInnings.inningsNumber} produced ${overRuns} run(s) and ${overWickets} wicket(s).`;
      }
      break;
    }

    case "current_partnership": {
      const striker = activeInnings.batterStats.find((b) => b.playerId === activeInnings.strikerId);
      const nonStriker = activeInnings.batterStats.find(
        (b) => b.playerId === activeInnings.nonStrikerId
      );
      facts = {
        partnershipRuns: activeInnings.partnershipRuns,
        partnershipBalls: activeInnings.partnershipBalls,
        striker: striker?.player.name ?? "Striker",
        nonStriker: nonStriker?.player.name ?? "Non-striker",
      };
      deterministicAnswer = `The current partnership between ${facts.striker} and ${facts.nonStriker} is worth ${activeInnings.partnershipRuns} run(s) off ${activeInnings.partnershipBalls} ball(s).`;
      break;
    }

    case "boundaries": {
      const fours = allBatters.reduce((s, b) => s + b.fours, 0);
      const sixes = allBatters.reduce((s, b) => s + b.sixes, 0);
      facts = { fours, sixes, totalBoundaries: fours + sixes };
      deterministicAnswer = `There have been ${fours + sixes} total boundaries in this match cycle: ${fours} four(s) and ${sixes} six(es).`;
      break;
    }

    case "runs_needed": {
      if (activeInnings.inningsNumber < 2 || !activeInnings.targetRuns) {
        facts = { inningsNumber: activeInnings.inningsNumber };
        deterministicAnswer =
          "The target has not been set yet because the first innings is still in progress.";
      } else {
        const remainingRuns = Math.max(0, activeInnings.targetRuns - activeInnings.totalRuns);
        const remainingBalls = Math.max(0, 120 - activeInnings.legalBalls);
        facts = {
          battingTeam: activeInnings.battingTeam.name,
          targetRuns: activeInnings.targetRuns,
          currentRuns: activeInnings.totalRuns,
          remainingRuns,
          remainingBalls,
        };
        deterministicAnswer = `${activeInnings.battingTeam.name} need ${remainingRuns} more run(s) from ${remainingBalls} legal ball(s) to reach the target of ${activeInnings.targetRuns}.`;
      }
      break;
    }

    case "match_status":
    default: {
      const crr = calculateRunRate(activeInnings.totalRuns, activeInnings.legalBalls);
      facts = {
        battingTeam: activeInnings.battingTeam.name,
        bowlingTeam: activeInnings.bowlingTeam.name,
        inningsNumber: activeInnings.inningsNumber,
        totalRuns: activeInnings.totalRuns,
        wickets: activeInnings.wickets,
        overs: formatOvers(activeInnings.legalBalls),
        currentRunRate: crr,
        targetRuns: activeInnings.targetRuns,
      };
      deterministicAnswer = `Innings ${activeInnings.inningsNumber}: ${activeInnings.battingTeam.name} are ${activeInnings.totalRuns}/${activeInnings.wickets} in ${formatOvers(activeInnings.legalBalls)} overs against ${activeInnings.bowlingTeam.name} (CRR ${crr})${
        activeInnings.targetRuns ? `, chasing ${activeInnings.targetRuns}` : ""
      }.`;
      break;
    }
  }

  const provider = getLLMProvider();
  if (provider.isConfigured()) {
    const prompt = `Rephrase these verified cricket match facts concisely to answer the user's question.
STRICT RULES:
- Use ONLY the numbers and names present in VerifiedFacts.
- Never invent any extra numbers, dates, or player records.
User question: ${JSON.stringify(question)}
VerifiedFacts: ${JSON.stringify(facts)}`;

    const aiRes = await provider.generateText(prompt, {
      temperature: 0.2,
      maxOutputTokens: 140,
      timeoutMs: 6000,
      purpose: "ask",
    });

    if (aiRes && validateGroundedAnswer(aiRes.text, facts)) {
      recordAiMetric("askAi", 1);
      return {
        answer: aiRes.text.trim(),
        intent,
        supported: true,
        source: "ai",
        facts,
      };
    }
  }

  recordAiMetric("askFallback", 1);
  return {
    answer: deterministicAnswer,
    intent,
    supported: true,
    source: "fallback",
    facts,
  };
}
