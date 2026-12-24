export type UserRole = "fan" | "admin";
export type PredictionBucket = "0-5" | "6-10" | "11+";
export type ExtraType = "NONE" | "WIDE" | "NO_BALL";
export type MatchStatus = "LIVE" | "INNINGS_BREAK" | "COMPLETED";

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

export interface PredictionRecord {
  id: string;
  matchId: string;
  cycleId: string;
  cycleNumber?: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  actualOverRuns?: number | null;
  pointsAwarded: number;
  isScored: boolean;
  createdAt: string;
  scoredAt?: string | null;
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
