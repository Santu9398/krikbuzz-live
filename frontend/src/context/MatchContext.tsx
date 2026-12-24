import React, { createContext, useContext } from "react";
import { useMatchStream } from "../hooks/useMatchStream";

type MatchContextValue = ReturnType<typeof useMatchStream>;

const MatchContext = createContext<MatchContextValue | null>(null);

export function MatchProvider({
  matchId = "demo",
  children,
}: {
  matchId?: string;
  children: React.ReactNode;
}) {
  const stream = useMatchStream(matchId);
  return <MatchContext.Provider value={stream}>{children}</MatchContext.Provider>;
}

export function useMatch(): MatchContextValue {
  const ctx = useContext(MatchContext);
  if (!ctx) throw new Error("useMatch must be used within MatchProvider");
  return ctx;
}
