import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { BallPayload, MatchSnapshot } from "../types";

export function ScoreboardHeader({
  snapshot,
  balls,
}: {
  snapshot: MatchSnapshot;
  balls: BallPayload[];
}) {
  const activeInnings =
    snapshot.innings.find((i) => i.inningsNumber === snapshot.currentInningsNumber) ??
    snapshot.innings[snapshot.innings.length - 1];
  const firstInnings = snapshot.innings.find((i) => i.inningsNumber === 1);
  const secondInnings = snapshot.innings.find((i) => i.inningsNumber === 2);

  if (!activeInnings) return null;

  const striker = activeInnings.batters.find((b) => b.isStriker);
  const nonStriker = activeInnings.batters.find((b) => b.isNonStriker);
  const bowler = activeInnings.bowlers.find((b) => b.isCurrentBowler);
  const lastSix = balls.slice(-6);

  // Build over-by-over run chart from recent balls in current innings
  const overMap = new Map<number, number>();
  for (const b of balls.filter(
    (item) => item.cycleId === snapshot.cycleId && item.inningsNumber === activeInnings.inningsNumber
  )) {
    overMap.set(b.overNumber, (overMap.get(b.overNumber) ?? 0) + b.totalRuns);
  }
  const chartData = Array.from(overMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([over, runs]) => ({ over: `Ov ${over}`, runs }));

  return (
    <section
      aria-label="Live Match Scoreboard"
      className="rounded-2xl border border-slate-800/90 bg-[#111D30] p-4 sm:p-6 shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-semibold text-[#EF4444]">
            <span className="h-2 w-2 rounded-full bg-[#EF4444] animate-pulse" />
            LIVE • Cycle #{snapshot.cycleNumber}
          </span>
          <span className="text-xs text-[#94A3B8]">
            {snapshot.format} • Innings {activeInnings.inningsNumber}
          </span>
          {activeInnings.freeHitPending && (
            <span className="rounded-full bg-[#FBBF24]/20 px-2.5 py-0.5 text-xs font-bold text-[#FBBF24]">
              FREE HIT
            </span>
          )}
        </div>
        <p className="text-xs text-[#94A3B8] truncate">{snapshot.venue}</p>
      </div>

      {/* Team Score Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
        <div className="md:col-span-2 space-y-3">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0D1729] p-3.5 border border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-bold text-xs text-[#08111F]"
                style={{ backgroundColor: activeInnings.battingTeamColor }}
              >
                {activeInnings.battingTeamShort}
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-[#F8FAFC] truncate">
                  {activeInnings.battingTeamName}
                </h1>
                <p className="text-xs text-[#94A3B8]">
                  vs {activeInnings.bowlingTeamName}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#F8FAFC]">
                {activeInnings.totalRuns}/{activeInnings.wickets}
              </div>
              <div className="text-xs sm:text-sm text-[#94A3B8]">
                Overs <span className="text-[#F8FAFC] font-semibold">{activeInnings.overs}</span> / 20
              </div>
            </div>
          </div>

          {secondInnings && firstInnings && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#08111F]/70 px-3.5 py-2 text-xs border border-slate-800/80">
              <span className="text-[#94A3B8]">
                1st Innings: <strong className="text-[#F8FAFC]">{firstInnings.battingTeamShort} {firstInnings.totalRuns}/{firstInnings.wickets}</strong> ({firstInnings.overs})
              </span>
              {secondInnings.targetRuns !== null && secondInnings.remainingRuns !== null && (
                <span className="font-semibold text-[#FBBF24]">
                  Need {secondInnings.remainingRuns} off {secondInnings.remainingBalls} balls (Target {secondInnings.targetRuns})
                </span>
              )}
            </div>
          )}

          {/* Rates + Partnership */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-xl bg-[#0D1729] px-3 py-2 border border-slate-800/80">
              <div className="text-[#94A3B8]">Current RR</div>
              <div className="text-sm font-bold text-[#10B981]">{activeInnings.runRate.toFixed(2)}</div>
            </div>
            <div className="rounded-xl bg-[#0D1729] px-3 py-2 border border-slate-800/80">
              <div className="text-[#94A3B8]">Required RR</div>
              <div className="text-sm font-bold text-[#FBBF24]">
                {activeInnings.requiredRunRate !== null ? activeInnings.requiredRunRate.toFixed(2) : "—"}
              </div>
            </div>
            <div className="rounded-xl bg-[#0D1729] px-3 py-2 border border-slate-800/80">
              <div className="text-[#94A3B8]">Partnership</div>
              <div className="text-sm font-bold text-[#F8FAFC]">
                {activeInnings.partnershipRuns} ({activeInnings.partnershipBalls})
              </div>
            </div>
            <div className="rounded-xl bg-[#0D1729] px-3 py-2 border border-slate-800/80">
              <div className="text-[#94A3B8]">Extras</div>
              <div className="text-sm font-bold text-[#F8FAFC]">
                {activeInnings.extras} (W:{activeInnings.wides} NB:{activeInnings.noBalls})
              </div>
            </div>
          </div>
        </div>

        {/* Active Batters, Bowler & Recent Momentum Chart */}
        <div className="space-y-3">
          <div className="rounded-xl bg-[#0D1729] p-3 border border-slate-800 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#10B981] font-semibold">
                * {striker?.name ?? "Striker"}
              </span>
              <span className="font-bold text-[#F8FAFC]">
                {striker ? `${striker.runs} (${striker.ballsFaced})` : "0 (0)"}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#94A3B8]">
              <span>{nonStriker?.name ?? "Non-Striker"}</span>
              <span className="font-medium text-slate-200">
                {nonStriker ? `${nonStriker.runs} (${nonStriker.ballsFaced})` : "0 (0)"}
              </span>
            </div>
            <div className="border-t border-slate-800 pt-2 flex items-center justify-between">
              <span className="text-[#94A3B8]">Bowler: <strong className="text-[#F8FAFC]">{bowler?.name ?? "—"}</strong></span>
              <span className="text-[#FBBF24] font-semibold">
                {bowler ? `${bowler.wickets}-${bowler.runsConceded} (${bowler.overs})` : "0-0 (0.0)"}
              </span>
            </div>
          </div>

          {chartData.length > 0 && (
            <div className="rounded-xl bg-[#0D1729] p-2.5 border border-slate-800">
              <div className="text-[11px] font-medium text-[#94A3B8] mb-1">
                Recent Over Scoring
              </div>
              <div className="h-20 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.slice(-8)}>
                    <XAxis dataKey="over" tick={{ fontSize: 10, fill: "#94A3B8" }} axisLine={false} tickLine={false} />
                    <YAxis hide />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#08111F",
                        borderColor: "#334155",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="runs" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Last 6 Deliveries Strip */}
      <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-[#94A3B8]">Recent Balls:</span>
        {lastSix.length === 0 ? (
          <span className="text-xs text-slate-500">Waiting for first delivery...</span>
        ) : (
          lastSix.map((b) => (
            <span
              key={b.seq}
              title={`Over ${b.oversAfter}: ${b.outcomeLabel} by ${b.batterName}`}
              className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-full px-2 text-xs font-bold ${
                b.isWicket
                  ? "bg-[#EF4444] text-white"
                  : b.isBoundarySix
                  ? "bg-[#FBBF24] text-[#08111F]"
                  : b.isBoundaryFour
                  ? "bg-[#10B981] text-[#08111F]"
                  : b.extraType !== "NONE"
                  ? "bg-amber-500/20 text-[#FBBF24] border border-amber-500/40"
                  : "bg-[#0D1729] text-slate-200 border border-slate-700"
              }`}
            >
              {b.outcomeLabel}
            </span>
          ))
        )}
      </div>
    </section>
  );
}
