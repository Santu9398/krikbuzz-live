import { describe, expect, it } from "vitest";
import {
  calculateRequiredRunRate,
  calculateRunRate,
  formatOvers,
} from "@krikbuzz/shared";
import {
  applyDeliveryToState,
  computeMatchResult,
  type GeneratedOutcome,
  type InningsStateInput,
} from "../../src/simulator/cricketRules";

function baseState(overrides: Partial<InningsStateInput> = {}): InningsStateInput {
  return {
    inningsNumber: 1,
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    wides: 0,
    noBalls: 0,
    targetRuns: null,
    freeHitPending: false,
    strikerId: "batter-1",
    nonStrikerId: "batter-2",
    currentBowlerId: "bowler-1",
    partnershipRuns: 0,
    partnershipBalls: 0,
    nextBatterId: "batter-3",
    nextBowlerId: "bowler-2",
    ...overrides,
  };
}

function outcome(overrides: Partial<GeneratedOutcome>): GeneratedOutcome {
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
    ...overrides,
  };
}

describe("Cricket Simulation Engine Rules", () => {
  it("formats overs and run rates including zero denominators safely", () => {
    expect(formatOvers(0)).toBe("0.0");
    expect(formatOvers(6)).toBe("1.0");
    expect(formatOvers(19)).toBe("3.1");
    expect(calculateRunRate(45, 0)).toBe(0);
    expect(calculateRunRate(36, 24)).toBe(9);
    expect(calculateRequiredRunRate(30, 0)).toBe(0);
    expect(calculateRequiredRunRate(0, 12)).toBe(0);
    expect(calculateRequiredRunRate(24, 12)).toBe(12);
  });

  it("does not count wides or no-balls as legal deliveries and sets free hit on no-ball", () => {
    const afterWide = applyDeliveryToState(
      baseState(),
      outcome({
        kind: "WIDE",
        extras: 1,
        extraType: "WIDE",
        isLegal: false,
        outcomeLabel: "WD",
      })
    );
    expect(afterWide.newLegalBalls).toBe(0);
    expect(afterWide.newTotalRuns).toBe(1);
    expect(afterWide.newWides).toBe(1);
    expect(afterWide.oversAfter).toBe("0.0");

    const afterNoBall = applyDeliveryToState(
      baseState(),
      outcome({
        kind: "NO_BALL",
        runsOffBat: 4,
        extras: 1,
        extraType: "NO_BALL",
        isLegal: false,
        isBoundaryFour: true,
        outcomeLabel: "NB+4",
      })
    );
    expect(afterNoBall.newLegalBalls).toBe(0);
    expect(afterNoBall.newTotalRuns).toBe(5);
    expect(afterNoBall.newNoBalls).toBe(1);
    expect(afterNoBall.nextFreeHitPending).toBe(true);
  });

  it("rotates strike on odd runs and again at over completion, switching bowler", () => {
    const afterSingle = applyDeliveryToState(
      baseState({ legalBalls: 2 }),
      outcome({ kind: "SINGLE", runsOffBat: 1, outcomeLabel: "1" })
    );
    expect(afterSingle.nextStrikerId).toBe("batter-2");
    expect(afterSingle.nextNonStrikerId).toBe("batter-1");
    expect(afterSingle.overCompleted).toBe(false);

    // 6th legal ball with a single -> odd run rotates once, over-end rotates back
    const afterOverEndSingle = applyDeliveryToState(
      baseState({ legalBalls: 5 }),
      outcome({ kind: "SINGLE", runsOffBat: 1, outcomeLabel: "1" })
    );
    expect(afterOverEndSingle.overCompleted).toBe(true);
    expect(afterOverEndSingle.oversAfter).toBe("1.0");
    expect(afterOverEndSingle.nextBowlerId).toBe("bowler-2");
    expect(afterOverEndSingle.nextStrikerId).toBe("batter-1");
    expect(afterOverEndSingle.nextNonStrikerId).toBe("batter-2");
  });

  it("brings in next batter on wicket and resets partnership", () => {
    const afterWicket = applyDeliveryToState(
      baseState({ partnershipRuns: 34, partnershipBalls: 20 }),
      outcome({ kind: "WICKET", isWicket: true, wicketType: "Bowled", outcomeLabel: "W" })
    );
    expect(afterWicket.newWickets).toBe(1);
    expect(afterWicket.nextStrikerId).toBe("batter-3");
    expect(afterWicket.newPartnershipRuns).toBe(0);
    expect(afterWicket.newPartnershipBalls).toBe(0);
    expect(afterWicket.inningsCompleted).toBe(false);
  });

  it("completes innings on 10 wickets, 120 legal balls, or successful target chase", () => {
    const allOut = applyDeliveryToState(
      baseState({ wickets: 9 }),
      outcome({ kind: "WICKET", isWicket: true, wicketType: "Caught", outcomeLabel: "W" })
    );
    expect(allOut.inningsCompleted).toBe(true);

    const fullOvers = applyDeliveryToState(
      baseState({ legalBalls: 119 }),
      outcome({ kind: "DOT" })
    );
    expect(fullOvers.inningsCompleted).toBe(true);
    expect(fullOvers.oversAfter).toBe("20.0");

    const chased = applyDeliveryToState(
      baseState({ inningsNumber: 2, totalRuns: 162, targetRuns: 165 }),
      outcome({ kind: "FOUR", runsOffBat: 4, isBoundaryFour: true, outcomeLabel: "4" })
    );
    expect(chased.inningsCompleted).toBe(true);
  });

  it("computes win by wickets, win by runs, and tied match results accurately", () => {
    const chaseWin = computeMatchResult({
      innings1Runs: 160,
      innings1TeamId: "t1",
      innings1TeamName: "Hyderabad Hawks",
      innings2Runs: 161,
      innings2Wickets: 4,
      innings2TeamId: "t2",
      innings2TeamName: "Bengaluru Blazers",
    });
    expect(chaseWin.winnerTeamId).toBe("t2");
    expect(chaseWin.resultText).toContain("6 wickets");

    const defendWin = computeMatchResult({
      innings1Runs: 175,
      innings1TeamId: "t1",
      innings1TeamName: "Hyderabad Hawks",
      innings2Runs: 160,
      innings2Wickets: 8,
      innings2TeamId: "t2",
      innings2TeamName: "Bengaluru Blazers",
    });
    expect(defendWin.winnerTeamId).toBe("t1");
    expect(defendWin.resultText).toContain("15 runs");

    const tie = computeMatchResult({
      innings1Runs: 150,
      innings1TeamId: "t1",
      innings1TeamName: "Hyderabad Hawks",
      innings2Runs: 150,
      innings2Wickets: 9,
      innings2TeamId: "t2",
      innings2TeamName: "Bengaluru Blazers",
    });
    expect(tie.winnerTeamId).toBeNull();
    expect(tie.resultText).toBe("Match Tied");
  });
});
