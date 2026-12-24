import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock, Lock, Target } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ApiError, api } from "../services/api";
import type { MatchSnapshot, PredictionBucket, PredictionRecord } from "../types";

const BUCKETS: { value: PredictionBucket; label: string; hint: string }[] = [
  { value: "0-5", label: "0 – 5 Runs", hint: "Tight bowling" },
  { value: "6-10", label: "6 – 10 Runs", hint: "Balanced over" },
  { value: "11+", label: "11+ Runs", hint: "Big hitting" },
];

export function PredictionPanel({ snapshot }: { snapshot: MatchSnapshot }) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);

  const { innings, over, isLocked, secondsRemainingEstimate } =
    snapshot.upcomingPredictionOver;

  useEffect(() => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    api
      .getMyPredictions(snapshot.id)
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => undefined);
  }, [user, snapshot.id, snapshot.cycleId, snapshot.currentSeq]);

  const existingForOver = myPredictions.find(
    (p) =>
      p.cycleId === snapshot.cycleId &&
      p.innings === innings &&
      p.over === over
  );

  const handleSubmit = async () => {
    if (!selectedBucket) return;
    setSubmitting(true);
    try {
      const res = await api.submitPrediction(snapshot.id, {
        innings,
        over,
        bucket: selectedBucket,
      });
      setMyPredictions((prev) => [res.prediction, ...prev]);
      pushToast(`Prediction locked: ${selectedBucket} runs for Innings ${innings} Over ${over}!`, "success");
      setSelectedBucket(null);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "Could not submit prediction";
      pushToast(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Over Run Predictions"
      className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-[#10B981]" />
          <h2 className="text-sm font-bold text-[#F8FAFC]">Predict Next Over</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-[#0D1729] px-2.5 py-0.5 text-xs text-[#94A3B8] border border-slate-700">
          {isLocked ? (
            <>
              <Lock className="h-3 w-3 text-[#EF4444]" /> Locked
            </>
          ) : (
            <>
              <Clock className="h-3 w-3 text-[#FBBF24]" /> ~{secondsRemainingEstimate}s
            </>
          )}
        </span>
      </div>

      <div className="text-xs text-[#94A3B8]">
        Target: <strong className="text-[#F8FAFC]">Innings {innings} • Over {over}</strong>{" "}
        <span className="block text-[11px] mt-0.5">
          Exact = 10 pts • Adjacent = 3 pts • Locks on 1st delivery
        </span>
      </div>

      {!user ? (
        <div className="rounded-xl bg-[#0D1729] p-3 border border-slate-800 text-xs text-[#94A3B8] space-y-2">
          <p>Sign in as a fan to submit over predictions and climb the live leaderboard.</p>
          <Link
            to="/login"
            className="inline-block rounded-lg bg-[#10B981] px-3 py-1.5 font-semibold text-[#08111F]"
          >
            Log in to Predict
          </Link>
        </div>
      ) : existingForOver ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-[#10B981]">
            <CheckCircle2 className="h-4 w-4" />
            Prediction submitted: {existingForOver.bucket} runs
          </div>
          <p className="text-[#94A3B8]">
            {existingForOver.isScored
              ? `Scored: ${existingForOver.actualOverRuns} runs -> +${existingForOver.pointsAwarded} pts`
              : "Awaiting over completion for automatic scoring."}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => {
              const active = selectedBucket === b.value;
              return (
                <button
                  key={b.value}
                  type="button"
                  disabled={isLocked || submitting}
                  onClick={() => setSelectedBucket(b.value)}
                  className={`rounded-xl border p-2.5 text-left transition-all ${
                    active
                      ? "border-[#10B981] bg-[#10B981]/15 text-[#F8FAFC]"
                      : "border-slate-700/80 bg-[#0D1729] text-[#94A3B8] hover:border-slate-500"
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  <div className="text-xs font-bold text-[#F8FAFC]">{b.label}</div>
                  <div className="text-[10px] mt-0.5">{b.hint}</div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!selectedBucket || isLocked || submitting}
            onClick={() => void handleSubmit()}
            className="w-full rounded-xl bg-[#10B981] py-2 text-xs font-bold text-[#08111F] hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isLocked
              ? "Over Started — Predictions Locked"
              : submitting
              ? "Submitting..."
              : "Lock Prediction"}
          </button>
        </>
      )}
    </section>
  );
}
