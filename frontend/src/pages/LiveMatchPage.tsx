import { useState } from "react";
import { AskMatchPanel } from "../components/AskMatchPanel";
import { CommentaryFeed } from "../components/CommentaryFeed";
import { FanChatPanel } from "../components/FanChatPanel";
import { LeaderboardTable } from "../components/LeaderboardTable";
import { MatchStateShell } from "../components/MatchStateShell";
import { PredictionPanel } from "../components/PredictionPanel";
import { ScoreboardHeader } from "../components/ScoreboardHeader";
import { ScorecardView } from "../components/ScorecardView";
import { useMatch } from "../context/MatchContext";

export function LiveMatchPage() {
  const { commentary, chatMessages, leaderboard, currentUserRank } = useMatch();
  const [activeTab, setActiveTab] = useState<"commentary" | "scorecard">("commentary");

  return (
    <MatchStateShell>
      {({ snapshot, balls }) => (
        <div className="space-y-5">
          <ScoreboardHeader snapshot={snapshot} balls={balls} />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {/* Main Left Column */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("commentary")}
                  className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                    activeTab === "commentary"
                      ? "bg-[#10B981] text-[#08111F]"
                      : "bg-[#111D30] text-[#94A3B8] border border-slate-800 hover:text-white"
                  }`}
                >
                  Ball-by-Ball Commentary
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("scorecard")}
                  className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                    activeTab === "scorecard"
                      ? "bg-[#10B981] text-[#08111F]"
                      : "bg-[#111D30] text-[#94A3B8] border border-slate-800 hover:text-white"
                  }`}
                >
                  Detailed Scorecard
                </button>
              </div>

              {activeTab === "commentary" ? (
                <CommentaryFeed balls={balls} commentary={commentary} />
              ) : (
                <ScorecardView snapshot={snapshot} />
              )}
            </div>

            {/* Interactive Right Sidebar */}
            <aside className="space-y-5">
              <PredictionPanel snapshot={snapshot} />
              <AskMatchPanel matchId={snapshot.id} compact />
              <FanChatPanel matchId={snapshot.id} messages={chatMessages} compact />
              <LeaderboardTable entries={leaderboard} currentUserRank={currentUserRank} limit={5} />
            </aside>
          </div>
        </div>
      )}
    </MatchStateShell>
  );
}
