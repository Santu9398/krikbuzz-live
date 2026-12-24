import { Award, Crown } from "lucide-react";
import type { LeaderboardEntry } from "../types";

export function LeaderboardTable({
  entries,
  currentUserRank,
  limit,
}: {
  entries: LeaderboardEntry[];
  currentUserRank?: LeaderboardEntry | null;
  limit?: number;
}) {
  const rows = limit ? entries.slice(0, limit) : entries;

  return (
    <section
      aria-label="Prediction Leaderboard"
      className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-[#FBBF24]" />
          <h2 className="text-sm font-bold text-[#F8FAFC]">Live Leaderboard</h2>
        </div>
        {currentUserRank && (
          <span className="rounded-full bg-[#10B981]/15 px-2.5 py-0.5 text-xs font-semibold text-[#10B981]">
            Your Rank: #{currentUserRank.rank}
          </span>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-[#94A3B8] py-4 text-center">
          No leaderboard entries yet. Submit over predictions to earn points!
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[#94A3B8]">
                <th className="py-2 pr-2 font-medium">Rank</th>
                <th className="py-2 pr-2 font-medium">Fan</th>
                <th className="py-2 px-2 text-right font-medium">Pts</th>
                <th className="py-2 px-2 text-right font-medium">Correct</th>
                <th className="py-2 pl-2 text-right font-medium">Acc%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rows.map((entry) => {
                const isTop3 = entry.rank <= 3;
                const isCurrentUser = currentUserRank?.userId === entry.userId;
                return (
                  <tr
                    key={entry.userId}
                    className={
                      isCurrentUser
                        ? "bg-[#10B981]/10"
                        : isTop3
                        ? "bg-[#FBBF24]/[0.04]"
                        : ""
                    }
                  >
                    <td className="py-2.5 pr-2 font-bold">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          entry.rank === 1
                            ? "text-[#FBBF24]"
                            : entry.rank === 2
                            ? "text-slate-200"
                            : entry.rank === 3
                            ? "text-amber-500"
                            : "text-[#94A3B8]"
                        }`}
                      >
                        {entry.rank === 1 && <Crown className="h-3.5 w-3.5" />}
                        #{entry.rank}
                      </span>
                    </td>
                    <td className="py-2.5 pr-2 font-medium text-[#F8FAFC] max-w-[120px] truncate">
                      {entry.username}
                      {isCurrentUser && (
                        <span className="ml-1 text-[10px] text-[#10B981]">(You)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold text-[#10B981]">
                      {entry.totalPoints}
                    </td>
                    <td className="py-2.5 px-2 text-right text-[#94A3B8]">
                      {entry.correctPredictions}/{entry.totalPredictions}
                    </td>
                    <td className="py-2.5 pl-2 text-right text-slate-200">
                      {entry.accuracy.toFixed(0)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
