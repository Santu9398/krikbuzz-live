import { MatchStateShell } from "../components/MatchStateShell";
import { ScoreboardHeader } from "../components/ScoreboardHeader";
import { ScorecardView } from "../components/ScorecardView";

export function ScorecardPage() {
  return (
    <MatchStateShell>
      {({ snapshot, balls }) => (
        <div className="space-y-5">
          <ScoreboardHeader snapshot={snapshot} balls={balls} />
          <ScorecardView snapshot={snapshot} />
        </div>
      )}
    </MatchStateShell>
  );
}
