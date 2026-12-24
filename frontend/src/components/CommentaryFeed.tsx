import type { BallPayload, CommentaryPayload } from "../types";

export function CommentaryFeed({
  balls,
  commentary,
  limit,
}: {
  balls: BallPayload[];
  commentary: CommentaryPayload[];
  limit?: number;
}) {
  const commBySeq = new Map<number, CommentaryPayload>();
  for (const c of commentary) {
    commBySeq.set(c.seq, c);
  }

  const orderedBalls = [...balls].reverse();
  const visible = limit ? orderedBalls.slice(0, limit) : orderedBalls;

  return (
    <section
      aria-label="Ball-by-ball Commentary"
      className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-[#F8FAFC]">Ball-by-Ball Commentary</h2>
        <span className="text-xs text-[#94A3B8]">{balls.length} recent deliveries</span>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl bg-[#0D1729] p-6 text-center text-xs text-[#94A3B8]">
          Waiting for the next live delivery from the simulator...
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.map((b) => {
            const comm = b.commentary ?? commBySeq.get(b.seq);
            return (
              <article
                key={b.seq}
                className="flex items-start gap-3 rounded-xl bg-[#0D1729] p-3 border border-slate-800/80"
              >
                <div className="shrink-0 text-center">
                  <span
                    className={`inline-flex h-8 min-w-[36px] items-center justify-center rounded-lg px-2 text-xs font-extrabold ${
                      b.isWicket
                        ? "bg-[#EF4444] text-white"
                        : b.isBoundarySix
                        ? "bg-[#FBBF24] text-[#08111F]"
                        : b.isBoundaryFour
                        ? "bg-[#10B981] text-[#08111F]"
                        : "bg-[#182842] text-slate-100"
                    }`}
                  >
                    {b.outcomeLabel}
                  </span>
                  <div className="mt-1 text-[10px] font-medium text-[#94A3B8]">
                    {b.oversAfter}
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#F8FAFC]">
                      {b.bowlerName} to {b.batterName}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {comm && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            comm.source === "ai"
                              ? "bg-[#10B981]/15 text-[#10B981]"
                              : "bg-slate-700/60 text-[#94A3B8]"
                          }`}
                        >
                          {comm.source === "ai" ? "AI" : "Live Feed"}
                        </span>
                      )}
                      <span className="text-[11px] text-[#94A3B8]">
                        {b.scoreRunsAfter}/{b.scoreWicketsAfter} • #{b.seq}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {comm?.text ??
                      `${b.bowlerName} to ${b.batterName}: ${b.outcomeLabel} (${b.totalRuns} run${
                        b.totalRuns === 1 ? "" : "s"
                      }).`}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
