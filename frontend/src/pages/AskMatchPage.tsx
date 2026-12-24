import { AskMatchPanel } from "../components/AskMatchPanel";
import { MatchStateShell } from "../components/MatchStateShell";
import { ScoreboardHeader } from "../components/ScoreboardHeader";

export function AskMatchPage() {
  return (
    <MatchStateShell>
      {({ snapshot, balls }) => (
        <div className="space-y-5">
          <ScoreboardHeader snapshot={snapshot} balls={balls} />
          <AskMatchPanel matchId={snapshot.id} />
        </div>
      )}
    </MatchStateShell>
  );
}
