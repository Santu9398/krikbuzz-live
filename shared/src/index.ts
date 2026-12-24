import { z } from "zod";

export type UserRole = "fan" | "admin";
export type PredictionBucket = "0-5" | "6-10" | "11+";
export type ExtraType = "NONE" | "WIDE" | "NO_BALL";
export type MatchStatus = "LIVE" | "INNINGS_BREAK" | "COMPLETED";

export const PREDICTION_BUCKETS: readonly PredictionBucket[] = ["0-5", "6-10", "11+"];

export const signupSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(60, "Name must be at most 60 characters"),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(["0-5", "6-10", "11+"]),
});

export const chatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(280, "Message must be 280 characters or fewer"),
});

export const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, "Please enter a question")
    .max(300, "Question must be 300 characters or fewer"),
});

export const simulateSchema = z.object({
  action: z
    .enum(["step", "pause", "resume", "restart_cycle", "trigger_wicket", "status"])
    .optional()
    .default("step"),
});

export const pushSubscriptionSchema = z.object({
  matchId: z.string().min(1).default("demo"),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
});

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const overs = Math.floor(safeBalls / 6);
  const balls = safeBalls % 6;
  return `${overs}.${balls}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calculateRequiredRunRate(
  remainingRuns: number,
  remainingLegalBalls: number
): number {
  if (remainingRuns <= 0) return 0;
  if (remainingLegalBalls <= 0) return 0;
  return Number(((remainingRuns * 6) / remainingLegalBalls).toFixed(2));
}

export function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function scorePredictionBucket(
  predicted: PredictionBucket,
  actualRuns: number
): number {
  const actualBucket = getBucketForRuns(actualRuns);
  if (predicted === actualBucket) return 10;
  const idxPredicted = PREDICTION_BUCKETS.indexOf(predicted);
  const idxActual = PREDICTION_BUCKETS.indexOf(actualBucket);
  if (Math.abs(idxPredicted - idxActual) === 1) return 3;
  return 0;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  totalPoints?: number;
}

export interface BatterRow {
  playerId: string;
  name: string;
  role: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string | null;
  battingPosition: number;
  isStriker: boolean;
  isNonStriker: boolean;
}

export interface BowlerRow {
  playerId: string;
  name: string;
  overs: string;
  legalBalls: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
  isCurrentBowler: boolean;
}

export interface InningsSnapshot {
  id: string;
  inningsNumber: number;
  battingTeamId: string;
  battingTeamName: string;
  battingTeamShort: string;
  battingTeamColor: string;
  bowlingTeamId: string;
  bowlingTeamName: string;
  bowlingTeamShort: string;
  bowlingTeamColor: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  requiredRunRate: number | null;
  targetRuns: number | null;
  remainingRuns: number | null;
  remainingBalls: number;
  extras: number;
  wides: number;
  noBalls: number;
  freeHitPending: boolean;
  partnershipRuns: number;
  partnershipBalls: number;
  isCompleted: boolean;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  batters: BatterRow[];
  bowlers: BowlerRow[];
}

export interface BallPayload {
  id: string;
  matchId: string;
  cycleId: string;
  cycleNumber: number;
  seq: number;
  inningsNumber: number;
  overNumber: number;
  ballInOver: number;
  batterId: string;
  batterName: string;
  nonStrikerId: string;
  nonStrikerName: string;
  bowlerId: string;
  bowlerName: string;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  dismissedPlayerId: string | null;
  isLegal: boolean;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  isFreeHit: boolean;
  outcomeLabel: string;
  scoreRunsAfter: number;
  scoreWicketsAfter: number;
  oversAfter: string;
  createdAt: string;
  commentary?: CommentaryPayload | null;
}

export interface CommentaryPayload {
  id: string;
  matchId: string;
  cycleId: string;
  seq: number;
  text: string;
  source: "ai" | "fallback";
  provider: string;
  model?: string | null;
  createdAt: string;
}

export interface ChatMessagePayload {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userInitials: string;
  text: string;
  moderationStatus: string;
  moderationProvider: string;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  totalPoints: number;
  correctPredictions: number;
  totalPredictions: number;
  accuracy: number;
}

export interface InningsSummaryPayload {
  id: string;
  matchId: string;
  cycleId: string;
  inningsNumber: number;
  highlights: string[];
  summaryText: string;
  source: "ai" | "fallback";
  createdAt: string;
}

export interface MatchSnapshot {
  id: string;
  title: string;
  format: string;
  venue: string;
  status: MatchStatus;
  cycleId: string;
  cycleNumber: number;
  currentInningsNumber: number;
  currentSeq: number;
  isSimulating: boolean;
  resultText: string | null;
  winnerTeamId: string | null;
  innings: InningsSnapshot[];
  recentBalls: BallPayload[];
  inningsSummaries: InningsSummaryPayload[];
  upcomingPredictionOver: {
    innings: number;
    over: number;
    isLocked: boolean;
    secondsRemainingEstimate: number;
  };
}

export type WsEventMessage =
  | {
      type: "ball";
      seq: number;
      matchId: string;
      broadcastedAt?: string;
      ball: BallPayload;
      snapshot?: MatchSnapshot;
    }
  | {
      type: "commentary";
      seq: number;
      matchId: string;
      commentary: CommentaryPayload;
    }
  | {
      type: "chat";
      matchId: string;
      message: ChatMessagePayload;
    }
  | {
      type: "leaderboard";
      matchId: string;
      entries: LeaderboardEntry[];
    }
  | {
      type: "prediction_result";
      matchId: string;
      cycleId: string;
      inningsNumber: number;
      overNumber: number;
      actualOverRuns: number;
      actualBucket: PredictionBucket;
      scoredCount: number;
    }
  | {
      type: "innings_end";
      matchId: string;
      cycleId: string;
      inningsNumber: number;
      summary: InningsSummaryPayload;
    }
  | {
      type: "match_end";
      matchId: string;
      cycleId: string;
      cycleNumber: number;
      resultText: string;
      winnerTeamId: string | null;
    }
  | {
      type: "match_start";
      matchId: string;
      cycleId: string;
      cycleNumber: number;
      snapshot: MatchSnapshot;
    }
  | {
      type: "replay_complete";
      matchId: string;
      since: number;
      replayedCount: number;
      highWaterSeq: number;
    };
