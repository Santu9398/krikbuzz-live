import { Link } from "react-router-dom";
import { Activity, ArrowRight, Bot, MessageSquare, Target, Trophy } from "lucide-react";
import { AskMatchPanel } from "../components/AskMatchPanel";
import { CommentaryFeed } from "../components/CommentaryFeed";
import { LeaderboardTable } from "../components/LeaderboardTable";
import { MatchStateShell } from "../components/MatchStateShell";
import { PredictionPanel } from "../components/PredictionPanel";
import { ScoreboardHeader } from "../components/ScoreboardHeader";
import { useMatch } from "../context/MatchContext";

export function HomePage() {
  const { commentary, leaderboard, currentUserRank } = useMatch();

  return (
    <MatchStateShell>
      {({ snapshot, balls }) => (
        <div className="space-y-6">
          {/* Hero Banner */}
          <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-[#111D30] via-[#0D1729] to-[#08111F] p-5 sm:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#10B981]/15 px-3 py-1 text-xs font-semibold text-[#10B981]">
                <Activity className="h-3.5 w-3.5" /> Always-Live T20 Match Centre
              </div>
              <h2 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[#F8FAFC]">
                Hyderabad Hawks vs Bengaluru Blazers
              </h2>
              <p className="text-xs sm:text-sm text-[#94A3B8]">
                Real-time WebSocket ball-by-ball streaming, AI-grounded match intelligence, live over predictions, and moderated fan chat.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <Link
                to="/matches/demo"
                className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#08111F] hover:bg-emerald-400"
              >
                Open Match Centre <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/scorecard"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#111D30] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#F8FAFC] hover:border-slate-500"
              >
                Full Scorecard
              </Link>
            </div>
          </div>

          <ScoreboardHeader snapshot={snapshot} balls={balls} />

          {/* Quick feature cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                to: "/predictions",
                icon: Target,
                title: "Over Predictions",
                desc: "Pick 0-5, 6-10, or 11+ runs before the over starts.",
              },
              {
                to: "/leaderboard",
                icon: Trophy,
                title: "Live Leaderboard",
                desc: "Compete for top rank with 10pt exact hits.",
              },
              {
                to: "/chat",
                icon: MessageSquare,
                title: "Moderated Chat",
                desc: "Real-time fan reactions with AI safety.",
              },
              {
                to: "/ask",
                icon: Bot,
                title: "Ask the Match",
                desc: "Database-grounded cricket Q&A + voice.",
              },
            ].map((card) => (
              <Link
                key={card.to}
                to={card.to}
                className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 hover:border-[#10B981]/50 transition-colors space-y-1.5"
              >
                <card.icon className="h-5 w-5 text-[#10B981]" />
                <div className="text-sm font-bold text-[#F8FAFC]">{card.title}</div>
                <p className="text-xs text-[#94A3B8] leading-snug">{card.desc}</p>
              </Link>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-5">
              <CommentaryFeed balls={balls} commentary={commentary} limit={8} />
            </div>
            <div className="space-y-5">
              <PredictionPanel snapshot={snapshot} />
              <AskMatchPanel matchId={snapshot.id} compact />
              <LeaderboardTable entries={leaderboard} currentUserRank={currentUserRank} limit={5} />
            </div>
          </div>
        </div>
      )}
    </MatchStateShell>
  );
}
