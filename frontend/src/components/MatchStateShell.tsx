import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useMatch } from "../context/MatchContext";
import type { BallPayload, MatchSnapshot } from "../types";

export function MatchStateShell({
  children,
}: {
  children: (data: { snapshot: MatchSnapshot; balls: BallPayload[] }) => React.ReactNode;
}) {
  const { snapshot, balls, loading, error, reload } = useMatch();

  if (loading && !snapshot) {
    return (
      <div aria-busy="true" className="space-y-4 animate-pulse">
        <div className="h-44 rounded-2xl bg-[#111D30] border border-slate-800" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 h-80 rounded-2xl bg-[#111D30] border border-slate-800" />
          <div className="h-80 rounded-2xl bg-[#111D30] border border-slate-800" />
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-[#111D30] p-8 text-center space-y-3">
        <AlertTriangle className="h-8 w-8 text-[#EF4444] mx-auto" />
        <h2 className="text-base font-bold text-[#F8FAFC]">Unable to load live match</h2>
        <p className="text-xs text-[#94A3B8]">
          {error || "The match feed is temporarily unreachable."}
        </p>
        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-[#08111F]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  return <>{children({ snapshot, balls })}</>;
}
