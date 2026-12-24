import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogIn } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ApiError } from "../services/api";

export function LoginPage() {
  const { login } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email, password);
      pushToast(`Welcome back, ${user.name}!`, "success");
      navigate(user.role === "admin" ? "/admin" : "/matches/demo");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Login failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoFan = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const user = await login("fan@krikbuzz.live", "FanPassword123!");
      pushToast(`Signed in as demo fan (${user.name})`, "success");
      navigate("/matches/demo");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demo login unavailable");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl border border-slate-800 bg-[#111D30] p-6 space-y-5 shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#10B981]">
            <LogIn className="h-5 w-5" />
            <h1 className="text-xl font-bold text-[#F8FAFC]">Sign in to Krikbuzz Live</h1>
          </div>
          <p className="text-xs text-[#94A3B8]">
            Predict overs, join live fan chat, and track your leaderboard rank.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="login-email" className="block text-xs font-medium text-slate-300">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
              className="w-full rounded-xl border border-slate-700 bg-[#08111F] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-xl border border-slate-700 bg-[#08111F] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#10B981] py-2.5 text-sm font-bold text-[#08111F] hover:bg-emerald-400 disabled:opacity-50"
          >
            {submitting ? "Signing in..." : "Log in"}
          </button>
        </form>

        <div className="border-t border-slate-800 pt-4 space-y-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleDemoFan()}
            className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-semibold text-[#10B981] hover:bg-emerald-500/20"
          >
            Quick Demo Fan Sign-In (fan@krikbuzz.live)
          </button>
          <p className="text-center text-xs text-[#94A3B8]">
            New to Krikbuzz Live?{" "}
            <Link to="/register" className="font-semibold text-[#10B981] hover:underline">
              Create a fan account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
