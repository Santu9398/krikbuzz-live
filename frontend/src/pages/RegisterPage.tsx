import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ApiError } from "../services/api";

export function RegisterPage() {
  const { signup } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Name must be at least 2 characters.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const user = await signup(name.trim(), email.trim(), password);
      pushToast(`Account created! Welcome, ${user.name}.`, "success");
      navigate("/matches/demo");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl border border-slate-800 bg-[#111D30] p-6 space-y-5 shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#10B981]">
            <UserPlus className="h-5 w-5" />
            <h1 className="text-xl font-bold text-[#F8FAFC]">Create Fan Account</h1>
          </div>
          <p className="text-xs text-[#94A3B8]">
            Join live over predictions, chat, and leaderboard competitions.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="reg-name" className="block text-xs font-medium text-slate-300">
              Display name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Santhosh"
              className="w-full rounded-xl border border-slate-700 bg-[#08111F] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="reg-email" className="block text-xs font-medium text-slate-300">
              Email address
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
              className="w-full rounded-xl border border-slate-700 bg-[#08111F] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="reg-password" className="block text-xs font-medium text-slate-300">
              Password (min 8 characters)
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              className="w-full rounded-xl border border-slate-700 bg-[#08111F] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#10B981] py-2.5 text-sm font-bold text-[#08111F] hover:bg-emerald-400 disabled:opacity-50"
          >
            {submitting ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <p className="text-center text-xs text-[#94A3B8]">
          Already registered?{" "}
          <Link to="/login" className="font-semibold text-[#10B981] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
