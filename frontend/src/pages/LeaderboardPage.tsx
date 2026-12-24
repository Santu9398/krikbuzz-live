import { LeaderboardTable } from "../components/LeaderboardTable";
import { MatchStateShell } from "../components/MatchStateShell";
import { useMatch } from "../context/MatchContext";

export function LeaderboardPage() {
  const { leaderboard, currentUserRank } = useMatch();
  return (
    <MatchStateShell>
      {() => (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 sm:p-5">
            <h1 className="text-lg font-bold text-[#F8FAFC]">Prediction Leaderboard</h1>
            <p className="text-xs text-[#94A3B8]">
              10 points for exact over-run bucket • 3 points for adjacent bucket • Updates automatically every over.
            </p>
          </div>
          <LeaderboardTable entries={leaderboard} currentUserRank={currentUserRank} />
        </div>
      )}
    </MatchStateShell>
  );
}
