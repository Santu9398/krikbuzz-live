import { FanChatPanel } from "../components/FanChatPanel";
import { MatchStateShell } from "../components/MatchStateShell";
import { ScoreboardHeader } from "../components/ScoreboardHeader";
import { useMatch } from "../context/MatchContext";

export function ChatPage() {
  const { chatMessages } = useMatch();
  return (
    <MatchStateShell>
      {({ snapshot, balls }) => (
        <div className="space-y-5">
          <ScoreboardHeader snapshot={snapshot} balls={balls} />
          <FanChatPanel matchId={snapshot.id} messages={chatMessages} />
        </div>
      )}
    </MatchStateShell>
  );
}
