import { LeaderboardTable } from "../components/LeaderboardTable";
import { MatchStateShell } from "../components/MatchStateShell";
import { PredictionPanel } from "../components/PredictionPanel";
import { ScoreboardHeader } from "../components/ScoreboardHeader";
import { useMatch } from "../context/MatchContext";

export function PredictionsPage() {
  const { leaderboard, currentUserRank } = useMatch();
  return (
    <MatchStateShell>
      {({ snapshot, balls }) => (
        <div className="space-y-5">
          <ScoreboardHeader snapshot={snapshot} balls={balls} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <PredictionPanel snapshot={snapshot} />
            <LeaderboardTable entries={leaderboard} currentUserRank={currentUserRank} limit={10} />
          </div>
        </div>
      )}
    </MatchStateShell>
  );
}
