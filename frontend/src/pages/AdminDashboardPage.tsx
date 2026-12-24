import { useEffect, useState } from "react";
import { Pause, Play, RefreshCw, ShieldAlert, ShieldCheck, StepForward, Zap } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useMatch } from "../context/MatchContext";
import { useToast } from "../context/ToastContext";
import { ApiError, api } from "../services/api";

export function AdminDashboardPage() {
  const { user, loading } = useAuth();
  const { snapshot, reload } = useMatch();
  const { pushToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [wsClients, setWsClients] = useState<number>(0);

  useEffect(() => {
    if (user?.role === "admin") {
      api
        .simulate("demo", "status")
        .then((res) => {
          setIsPaused(Boolean(res.isPaused));
          setWsClients(res.wsClients ?? 0);
        })
        .catch(() => undefined);
    }
  }, [user]);

  const runAction = async (
    action: "step" | "pause" | "resume" | "restart_cycle" | "trigger_wicket"
  ) => {
    setBusy(true);
    try {
      const res = await api.simulate("demo", action);
      if (typeof res.isPaused === "boolean") setIsPaused(res.isPaused);
      pushToast(`Admin action '${action}' executed.`, "success");
      await reload();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "Admin action failed", "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="h-44 rounded-2xl bg-[#111D30] animate-pulse" />;
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-red-500/30 bg-[#111D30] p-6 text-center space-y-3">
        <ShieldAlert className="h-8 w-8 text-[#EF4444] mx-auto" />
        <h1 className="text-lg font-bold text-[#F8FAFC]">Administrator Access Required</h1>
        <p className="text-xs text-[#94A3B8]">
          This route is protected by server-side RBAC. Fan accounts cannot trigger match simulation controls.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-amber-500/30 bg-[#111D30] p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-6 w-6 text-[#FBBF24]" />
          <div>
            <h1 className="text-lg font-bold text-[#F8FAFC]">Protected Admin Control Room</h1>
            <p className="text-xs text-[#94A3B8]">
              Manage always-live demo simulator state, match cycles, and live feeds.
            </p>
          </div>
        </div>
        <div className="text-xs text-[#94A3B8]">
          Simulator: <strong className="text-[#10B981]">{isPaused ? "PAUSED" : "RUNNING"}</strong> • WS Clients:{" "}
          <strong className="text-[#F8FAFC]">{wsClients}</strong>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void runAction("step")}
          className="rounded-2xl border border-slate-700 bg-[#111D30] p-4 text-left hover:border-[#10B981]"
        >
          <StepForward className="h-5 w-5 text-[#10B981] mb-2" />
          <div className="text-sm font-bold">Step 1 Delivery</div>
          <p className="text-xs text-[#94A3B8]">Force an immediate ball commit & broadcast.</p>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void runAction("trigger_wicket")}
          className="rounded-2xl border border-slate-700 bg-[#111D30] p-4 text-left hover:border-[#EF4444]"
        >
          <Zap className="h-5 w-5 text-[#EF4444] mb-2" />
          <div className="text-sm font-bold">Trigger Wicket</div>
          <p className="text-xs text-[#94A3B8]">Simulate wicket delivery & push alert test.</p>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void runAction(isPaused ? "resume" : "pause")}
          className="rounded-2xl border border-slate-700 bg-[#111D30] p-4 text-left hover:border-[#FBBF24]"
        >
          {isPaused ? (
            <Play className="h-5 w-5 text-[#10B981] mb-2" />
          ) : (
            <Pause className="h-5 w-5 text-[#FBBF24] mb-2" />
          )}
          <div className="text-sm font-bold">{isPaused ? "Resume Simulator" : "Pause Simulator"}</div>
          <p className="text-xs text-[#94A3B8]">Toggle automatic 2-second delivery loop.</p>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void runAction("restart_cycle")}
          className="rounded-2xl border border-slate-700 bg-[#111D30] p-4 text-left hover:border-cyan-400"
        >
          <RefreshCw className="h-5 w-5 text-cyan-400 mb-2" />
          <div className="text-sm font-bold">New Match Cycle</div>
          <p className="text-xs text-[#94A3B8]">Start next cycle while preserving seq continuity.</p>
        </button>
      </div>

      {snapshot && (
        <div className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 text-xs text-[#94A3B8] space-y-1">
          <div>Match ID: <strong className="text-[#F8FAFC]">{snapshot.id}</strong></div>
          <div>Current Cycle: <strong className="text-[#F8FAFC]">#{snapshot.cycleNumber}</strong></div>
          <div>Global Sequence High-Water Mark: <strong className="text-[#10B981]">#{snapshot.currentSeq}</strong></div>
        </div>
      )}
    </div>
  );
}
