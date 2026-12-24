import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { History } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import type { PredictionRecord } from "../types";

export function PredictionHistoryPage() {
  const { user } = useAuth();
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    api
      .getMyPredictions("demo")
      .then((res) => setPredictions(res.predictions))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-[#111D30] p-6 text-center space-y-3">
        <History className="h-8 w-8 text-[#10B981] mx-auto" />
        <h1 className="text-lg font-bold">Sign in to see your prediction history</h1>
        <Link
          to="/login"
          className="inline-block rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-[#08111F]"
        >
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 sm:p-5">
        <h1 className="text-lg font-bold text-[#F8FAFC]">Your Prediction History</h1>
        <p className="text-xs text-[#94A3B8]">
          All over-run predictions submitted across match cycles.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 overflow-x-auto">
        {loading ? (
          <div className="h-32 animate-pulse rounded-xl bg-[#0D1729]" />
        ) : predictions.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#94A3B8]">
            You haven&apos;t submitted any predictions yet.{" "}
            <Link to="/predictions" className="text-[#10B981] font-semibold hover:underline">
              Predict the next over
            </Link>
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[#94A3B8]">
                <th className="py-2 pr-3 font-medium">Cycle</th>
                <th className="py-2 px-2 font-medium">Innings</th>
                <th className="py-2 px-2 font-medium">Over</th>
                <th className="py-2 px-2 font-medium">Your Pick</th>
                <th className="py-2 px-2 font-medium">Actual Runs</th>
                <th className="py-2 pl-2 text-right font-medium">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {predictions.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-3 text-[#94A3B8]">#{p.cycleNumber ?? 1}</td>
                  <td className="py-2.5 px-2 text-slate-200">Innings {p.innings}</td>
                  <td className="py-2.5 px-2 text-slate-200">Over {p.over}</td>
                  <td className="py-2.5 px-2 font-semibold text-[#10B981]">{p.bucket}</td>
                  <td className="py-2.5 px-2 text-[#94A3B8]">
                    {p.isScored ? `${p.actualOverRuns} runs` : "Pending"}
                  </td>
                  <td className="py-2.5 pl-2 text-right font-bold text-[#FBBF24]">
                    {p.isScored ? `+${p.pointsAwarded}` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
