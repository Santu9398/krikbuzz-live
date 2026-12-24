import { CommentaryFeed } from "../components/CommentaryFeed";
import { MatchStateShell } from "../components/MatchStateShell";
import { ScoreboardHeader } from "../components/ScoreboardHeader";
import { useMatch } from "../context/MatchContext";

export function CommentaryPage() {
  const { commentary } = useMatch();
  return (
    <MatchStateShell>
      {({ snapshot, balls }) => (
        <div className="space-y-5">
          <ScoreboardHeader snapshot={snapshot} balls={balls} />
          <CommentaryFeed balls={balls} commentary={commentary} />
        </div>
      )}
    </MatchStateShell>
  );
}
