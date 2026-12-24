import type { ExtraType } from "@krikbuzz/shared";
import { formatOvers } from "@krikbuzz/shared";

export type DeliveryOutcomeKind =
  | "DOT"
  | "SINGLE"
  | "DOUBLE"
  | "TRIPLE"
  | "FOUR"
  | "SIX"
  | "WICKET"
  | "WIDE"
  | "NO_BALL";

export interface GeneratedOutcome {
  kind: DeliveryOutcomeKind;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  outcomeLabel: string;
}

const WICKET_TYPES = ["Bowled", "Caught", "LBW", "Caught Behind", "Run Out"] as const;

export function pickWeightedOutcome(
  rng: () => number = Math.random,
  isFreeHit = false,
  forceWicket = false
): GeneratedOutcome {
  if (forceWicket && !isFreeHit) {
    const wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)];
    return {
      kind: "WICKET",
      runsOffBat: 0,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: true,
      wicketType,
      isBoundaryFour: false,
      isBoundarySix: false,
      outcomeLabel: "W",
    };
  }

  const roll = rng();
  // Weighted realistic T20 probabilities (sum = 1.0)
  // DOT: 0.30, SINGLE: 0.33, DOUBLE: 0.09, TRIPLE: 0.02, FOUR: 0.12, SIX: 0.05, WICKET: 0.045, WIDE: 0.03, NO_BALL: 0.015
  if (roll < 0.30) {
    return {
      kind: "DOT",
      runsOffBat: 0,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      isBoundaryFour: false,
      isBoundarySix: false,
      outcomeLabel: "0",
    };
  }
  if (roll < 0.63) {
    return {
      kind: "SINGLE",
      runsOffBat: 1,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      isBoundaryFour: false,
      isBoundarySix: false,
      outcomeLabel: "1",
    };
  }
  if (roll < 0.72) {
    return {
      kind: "DOUBLE",
      runsOffBat: 2,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      isBoundaryFour: false,
      isBoundarySix: false,
      outcomeLabel: "2",
    };
  }
  if (roll < 0.74) {
    return {
      kind: "TRIPLE",
      runsOffBat: 3,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      isBoundaryFour: false,
      isBoundarySix: false,
      outcomeLabel: "3",
    };
  }
  if (roll < 0.86) {
    return {
      kind: "FOUR",
      runsOffBat: 4,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      isBoundaryFour: true,
      isBoundarySix: false,
      outcomeLabel: "4",
    };
  }
  if (roll < 0.91) {
    return {
      kind: "SIX",
      runsOffBat: 6,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      isBoundaryFour: false,
      isBoundarySix: true,
      outcomeLabel: "6",
    };
  }
  if (roll < 0.955) {
    if (isFreeHit) {
      // On a free hit, batter cannot be out bowled/caught/LBW — treat as single/dot unless run out
      return {
        kind: "SINGLE",
        runsOffBat: 1,
        extras: 0,
        extraType: "NONE",
        isLegal: true,
        isWicket: false,
        wicketType: null,
        isBoundaryFour: false,
        isBoundarySix: false,
        outcomeLabel: "1",
      };
    }
    const wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)];
    return {
      kind: "WICKET",
      runsOffBat: 0,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: true,
      wicketType,
      isBoundaryFour: false,
      isBoundarySix: false,
      outcomeLabel: "W",
    };
  }
  if (roll < 0.985) {
    return {
      kind: "WIDE",
      runsOffBat: 0,
      extras: 1,
      extraType: "WIDE",
      isLegal: false,
      isWicket: false,
      wicketType: null,
      isBoundaryFour: false,
      isBoundarySix: false,
      outcomeLabel: "WD",
    };
  }

  // NO_BALL with occasional bat runs
  const nbBatRoll = rng();
  const nbBatRuns = nbBatRoll < 0.55 ? 0 : nbBatRoll < 0.85 ? 1 : nbBatRoll < 0.95 ? 4 : 6;
  return {
    kind: "NO_BALL",
    runsOffBat: nbBatRuns,
    extras: 1,
    extraType: "NO_BALL",
    isLegal: false,
    isWicket: false,
    wicketType: null,
    isBoundaryFour: nbBatRuns === 4,
    isBoundarySix: nbBatRuns === 6,
    outcomeLabel: nbBatRuns > 0 ? `NB+${nbBatRuns}` : "NB",
  };
}

export interface InningsStateInput {
  inningsNumber: number;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  wides: number;
  noBalls: number;
  targetRuns: number | null;
  freeHitPending: boolean;
  strikerId: string;
  nonStrikerId: string;
  currentBowlerId: string;
  partnershipRuns: number;
  partnershipBalls: number;
  nextBatterId: string | null;
  nextBowlerId: string | null;
}

export interface AppliedDeliveryResult {
  overNumber: number;
  newLegalBalls: number;
  oversAfter: string;
  totalDeliveryRuns: number;
  newTotalRuns: number;
  newWickets: number;
  newExtras: number;
  newWides: number;
  newNoBalls: number;
  nextStrikerId: string;
  nextNonStrikerId: string;
  nextBowlerId: string;
  nextFreeHitPending: boolean;
  newPartnershipRuns: number;
  newPartnershipBalls: number;
  overCompleted: boolean;
  completedOverNumber: number | null;
  inningsCompleted: boolean;
  completedOvers: number;
}

export function applyDeliveryToState(
  state: InningsStateInput,
  outcome: GeneratedOutcome
): AppliedDeliveryResult {
  const overNumber = Math.floor(state.legalBalls / 6) + 1;
  const totalDeliveryRuns = outcome.runsOffBat + outcome.extras;
  const newTotalRuns = state.totalRuns + totalDeliveryRuns;
  const newWickets = state.wickets + (outcome.isWicket ? 1 : 0);
  const newLegalBalls = state.legalBalls + (outcome.isLegal ? 1 : 0);
  const newExtras = state.extras + outcome.extras;
  const newWides = state.wides + (outcome.extraType === "WIDE" ? 1 : 0);
  const newNoBalls = state.noBalls + (outcome.extraType === "NO_BALL" ? 1 : 0);
  const oversAfter = formatOvers(newLegalBalls);

  const overCompleted = outcome.isLegal && newLegalBalls % 6 === 0;
  const completedOverNumber = overCompleted ? overNumber : null;
  const completedOvers = Math.floor(newLegalBalls / 6);

  const chasedTarget =
    state.inningsNumber === 2 &&
    state.targetRuns !== null &&
    newTotalRuns >= state.targetRuns;
  const inningsCompleted = chasedTarget || newWickets >= 10 || newLegalBalls >= 120;

  let nextStrikerId = state.strikerId;
  let nextNonStrikerId = state.nonStrikerId;
  let newPartnershipRuns = state.partnershipRuns + totalDeliveryRuns;
  let newPartnershipBalls = state.partnershipBalls + (outcome.isLegal ? 1 : 0);

  if (outcome.isWicket) {
    newPartnershipRuns = 0;
    newPartnershipBalls = 0;
    if (!inningsCompleted && state.nextBatterId) {
      nextStrikerId = state.nextBatterId;
    }
  } else if (outcome.runsOffBat % 2 === 1) {
    // Rotate strike on odd runs off the bat
    [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
  }

  // Rotate strike at end of over
  if (overCompleted && !inningsCompleted) {
    [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
  }

  const nextBowlerId =
    overCompleted && !inningsCompleted && state.nextBowlerId
      ? state.nextBowlerId
      : state.currentBowlerId;

  const nextFreeHitPending =
    outcome.extraType === "NO_BALL"
      ? true
      : outcome.isLegal
      ? false
      : state.freeHitPending;

  return {
    overNumber,
    newLegalBalls,
    oversAfter,
    totalDeliveryRuns,
    newTotalRuns,
    newWickets,
    newExtras,
    newWides,
    newNoBalls,
    nextStrikerId,
    nextNonStrikerId,
    nextBowlerId,
    nextFreeHitPending,
    newPartnershipRuns,
    newPartnershipBalls,
    overCompleted,
    completedOverNumber,
    inningsCompleted,
    completedOvers,
  };
}

export function computeMatchResult(params: {
  innings1Runs: number;
  innings1TeamId: string;
  innings1TeamName: string;
  innings2Runs: number;
  innings2Wickets: number;
  innings2TeamId: string;
  innings2TeamName: string;
}): { winnerTeamId: string | null; resultText: string } {
  const target = params.innings1Runs + 1;
  if (params.innings2Runs >= target) {
    const wicketsLeft = Math.max(1, 10 - params.innings2Wickets);
    return {
      winnerTeamId: params.innings2TeamId,
      resultText: `${params.innings2TeamName} won by ${wicketsLeft} wicket${
        wicketsLeft === 1 ? "" : "s"
      }`,
    };
  }
  if (params.innings2Runs === params.innings1Runs) {
    return {
      winnerTeamId: null,
      resultText: "Match Tied",
    };
  }
  const margin = params.innings1Runs - params.innings2Runs;
  return {
    winnerTeamId: params.innings1TeamId,
    resultText: `${params.innings1TeamName} won by ${margin} run${margin === 1 ? "" : "s"}`,
  };
}
