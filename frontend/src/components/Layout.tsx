import React, { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  Activity,
  Award,
  Bot,
  ClipboardList,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  Target,
  User,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useMatch } from "../context/MatchContext";
import { BrandLogo } from "./BrandLogo";

const PRIMARY_NAV = [
  { to: "/", label: "Home", icon: Home },
  { to: "/matches/demo", label: "Match Centre", icon: Activity },
  { to: "/scorecard", label: "Scorecard", icon: ClipboardList },
  { to: "/commentary", label: "Commentary", icon: MessageSquare },
  { to: "/predictions", label: "Predict", icon: Target },
  { to: "/leaderboard", label: "Leaderboard", icon: Award },
  { to: "/chat", label: "Fan Chat", icon: MessageSquare },
  { to: "/ask", label: "Ask AI", icon: Bot },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { snapshot, connectionStatus, lastUpdatedAt } = useMatch();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeInnings =
    snapshot?.innings.find((i) => i.inningsNumber === snapshot.currentInningsNumber) ??
    snapshot?.innings[snapshot.innings.length - 1];

  return (
    <div className="min-h-screen bg-[#08111F] text-[#F8FAFC] flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[#10B981] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#08111F]"
      >
        Skip to main content
      </a>

      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#08111F]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-3 py-2.5 sm:px-6">
          <Link to="/" aria-label="Krikbuzz Live Home" className="shrink-0">
            <BrandLogo />
          </Link>

          <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-1">
            {PRIMARY_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-[#10B981]/15 text-[#10B981]"
                      : "text-[#94A3B8] hover:bg-[#111D30] hover:text-[#F8FAFC]"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            {user?.role === "admin" && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors flex items-center gap-1 ${
                    isActive
                      ? "bg-[#FBBF24]/15 text-[#FBBF24]"
                      : "text-[#FBBF24]/80 hover:bg-[#111D30]"
                  }`
                }
              >
                <ShieldCheck className="h-4 w-4" />
                Admin
              </NavLink>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {/* Live / Reconnecting / Offline status pill */}
            <div
              role="status"
              aria-label={`Stream status: ${connectionStatus}`}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                connectionStatus === "live"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-[#10B981]"
                  : connectionStatus === "reconnecting"
                  ? "border-amber-500/30 bg-amber-500/10 text-[#FBBF24]"
                  : "border-red-500/30 bg-red-500/10 text-[#EF4444]"
              }`}
            >
              {connectionStatus === "offline" ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <Wifi className="h-3.5 w-3.5" />
              )}
              <span className="capitalize">{connectionStatus}</span>
            </div>

            {user ? (
              <div className="hidden sm:flex items-center gap-2">
                <Link
                  to="/profile"
                  className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#111D30] px-2.5 py-1.5 text-xs font-medium text-[#F8FAFC] hover:border-[#10B981]/50"
                >
                  <User className="h-3.5 w-3.5 text-[#10B981]" />
                  <span className="max-w-[110px] truncate">{user.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  aria-label="Log out"
                  className="rounded-lg border border-slate-700/80 p-1.5 text-[#94A3B8] hover:border-red-500/40 hover:text-[#EF4444]"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <Link
                  to="/login"
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-[#94A3B8] hover:text-white"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  className="rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#08111F] hover:bg-emerald-400"
                >
                  Sign up
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden rounded-lg border border-slate-700/80 bg-[#111D30] p-2 text-[#F8FAFC]"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Sticky compact mobile scoreboard strip */}
        {activeInnings && (
          <div className="lg:hidden border-t border-slate-800/80 bg-[#0D1729] px-3 py-1.5 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-block h-2 w-2 rounded-full bg-[#10B981] animate-pulse shrink-0" />
              <span className="font-semibold truncate">
                {activeInnings.battingTeamShort} {activeInnings.totalRuns}/{activeInnings.wickets}
              </span>
              <span className="text-[#94A3B8]">({activeInnings.overs})</span>
            </div>
            <div className="text-[#94A3B8] shrink-0">
              CRR <span className="text-[#F8FAFC] font-medium">{activeInnings.runRate.toFixed(2)}</span>
              {activeInnings.targetRuns && (
                <span className="ml-2 text-[#FBBF24]">T:{activeInnings.targetRuns}</span>
              )}
            </div>
          </div>
        )}

        {/* Offline Banner */}
        {connectionStatus === "offline" && (
          <div className="border-t border-amber-500/30 bg-amber-950/50 px-4 py-1.5 text-center text-xs text-amber-200">
            Offline mode active — displaying cached scorecard
            {lastUpdatedAt ? ` (last updated ${new Date(lastUpdatedAt).toLocaleTimeString()})` : ""}.
          </div>
        )}

        {/* Mobile drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-800 bg-[#0D1729] px-4 py-3 space-y-1">
            {PRIMARY_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive ? "bg-[#10B981]/15 text-[#10B981]" : "text-[#94A3B8]"
                  }`
                }
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            ))}
            <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-2">
              {user ? (
                <>
                  <Link
                    to="/profile"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg bg-[#111D30] px-3 py-2 text-xs font-medium"
                  >
                    Profile
                  </Link>
                  <Link
                    to="/history"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg bg-[#111D30] px-3 py-2 text-xs font-medium"
                  >
                    Prediction History
                  </Link>
                  {user.role === "admin" && (
                    <Link
                      to="/admin"
                      onClick={() => setMobileMenuOpen(false)}
                      className="rounded-lg bg-[#FBBF24]/15 text-[#FBBF24] px-3 py-2 text-xs font-medium"
                    >
                      Admin Console
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setMobileMenuOpen(false);
                    }}
                    className="rounded-lg bg-red-500/15 text-[#EF4444] px-3 py-2 text-xs font-medium"
                  >
                    Log out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium"
                  >
                    Log in
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg bg-[#10B981] text-[#08111F] px-3 py-2 text-xs font-semibold"
                  >
                    Sign up
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-24 sm:px-6 lg:pb-8">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-800 bg-[#08111F]/95 backdrop-blur grid grid-cols-5"
      >
        {[
          { to: "/matches/demo", label: "Live", icon: Activity },
          { to: "/scorecard", label: "Score", icon: ClipboardList },
          { to: "/predictions", label: "Predict", icon: Target },
          { to: "/chat", label: "Chat", icon: MessageSquare },
          { to: "/ask", label: "Ask AI", icon: Bot },
        ].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center py-2 text-[11px] font-medium ${
                isActive ? "text-[#10B981]" : "text-[#94A3B8]"
              }`
            }
          >
            <item.icon className="h-4 w-4 mb-0.5" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
