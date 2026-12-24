import { Sparkles } from "lucide-react";
import type { MatchSnapshot } from "../types";

export function ScorecardView({ snapshot }: { snapshot: MatchSnapshot }) {
  return (
    <div className="space-y-6">
      {snapshot.inningsSummaries.length > 0 && (
        <section className="rounded-2xl border border-emerald-500/30 bg-[#111D30] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#10B981]">
            <Sparkles className="h-4 w-4" />
            Innings Highlights
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {snapshot.inningsSummaries.map((sum) => (
              <div
                key={sum.id}
                className="rounded-xl bg-[#0D1729] p-3.5 border border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#F8FAFC]">
                    Innings {sum.inningsNumber} Summary
                  </span>
                  <span className="text-[10px] uppercase text-[#94A3B8]">
                    {sum.source === "ai" ? "AI Summary" : "Verified Summary"}
                  </span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-300">
                  {sum.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {snapshot.innings.map((inn) => (
        <section
          key={inn.id}
          className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-bold text-[#F8FAFC]">
                Innings {inn.inningsNumber}: {inn.battingTeamName}
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Extras: {inn.extras} (Wides {inn.wides}, No-balls {inn.noBalls}) • Run Rate{" "}
                {inn.runRate.toFixed(2)}
              </p>
            </div>
            <div className="text-lg font-extrabold text-[#10B981]">
              {inn.totalRuns}/{inn.wickets} ({inn.overs} ov)
            </div>
          </div>

          {/* Batting Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[#94A3B8]">
                  <th className="py-2 pr-3 font-medium">Batter</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 px-2 text-right font-medium">R</th>
                  <th className="py-2 px-2 text-right font-medium">B</th>
                  <th className="py-2 px-2 text-right font-medium">4s</th>
                  <th className="py-2 px-2 text-right font-medium">6s</th>
                  <th className="py-2 pl-2 text-right font-medium">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {inn.batters.map((b) => (
                  <tr key={b.playerId}>
                    <td className="py-2 pr-3 font-semibold text-[#F8FAFC] whitespace-nowrap">
                      {b.name}
                      {b.isStriker && !b.isOut && (
                        <span className="ml-1 text-[#10B981]">*</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-[#94A3B8]">
                      {b.isOut ? (
                        <span className="text-[#EF4444]">{b.dismissalText ?? "Out"}</span>
                      ) : (
                        "not out"
                      )}
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-[#F8FAFC]">{b.runs}</td>
                    <td className="py-2 px-2 text-right text-[#94A3B8]">{b.ballsFaced}</td>
                    <td className="py-2 px-2 text-right text-[#94A3B8]">{b.fours}</td>
                    <td className="py-2 px-2 text-right text-[#94A3B8]">{b.sixes}</td>
                    <td className="py-2 pl-2 text-right text-slate-200">{b.strikeRate.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Bowling Table */}
          <div className="overflow-x-auto pt-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] mb-2">
              {inn.bowlingTeamName} Bowling
            </h3>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[#94A3B8]">
                  <th className="py-2 pr-3 font-medium">Bowler</th>
                  <th className="py-2 px-2 text-right font-medium">O</th>
                  <th className="py-2 px-2 text-right font-medium">R</th>
                  <th className="py-2 px-2 text-right font-medium">W</th>
                  <th className="py-2 px-2 text-right font-medium">WD</th>
                  <th className="py-2 px-2 text-right font-medium">NB</th>
                  <th className="py-2 pl-2 text-right font-medium">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {inn.bowlers.map((bw) => (
                  <tr key={bw.playerId}>
                    <td className="py-2 pr-3 font-semibold text-[#F8FAFC] whitespace-nowrap">
                      {bw.name}
                      {bw.isCurrentBowler && (
                        <span className="ml-1 text-[#FBBF24]">*</span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-200">{bw.overs}</td>
                    <td className="py-2 px-2 text-right text-[#94A3B8]">{bw.runsConceded}</td>
                    <td className="py-2 px-2 text-right font-bold text-[#10B981]">{bw.wickets}</td>
                    <td className="py-2 px-2 text-right text-[#94A3B8]">{bw.wides}</td>
                    <td className="py-2 px-2 text-right text-[#94A3B8]">{bw.noBalls}</td>
                    <td className="py-2 pl-2 text-right text-slate-200">{bw.economy.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
