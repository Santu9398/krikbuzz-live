import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquare, Send, ShieldAlert } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ApiError, api } from "../services/api";
import type { ChatMessagePayload } from "../types";

export function FanChatPanel({
  matchId,
  messages,
  compact = false,
}: {
  matchId: string;
  messages: ChatMessagePayload[];
  compact?: boolean;
}) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);
  const prevLenRef = useRef(messages.length);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (messages.length > prevLenRef.current) {
      if (atBottomRef.current) {
        el.scrollTop = el.scrollHeight;
        setUnreadCount(0);
      } else {
        setUnreadCount((c) => c + (messages.length - prevLenRef.current));
      }
    }
    prevLenRef.current = messages.length;
  }, [messages.length]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 36;
    atBottomRef.current = nearBottom;
    if (nearBottom) setUnreadCount(0);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setInlineError(null);
    setSending(true);
    try {
      await api.postChat(matchId, trimmed);
      setText("");
      atBottomRef.current = true;
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "Failed to send message";
      setInlineError(msg);
      pushToast(msg, "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Moderated Fan Chat"
      className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 flex flex-col"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[#10B981]" />
          <h2 className="text-sm font-bold text-[#F8FAFC]">Live Fan Chat</h2>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => {
              if (listRef.current) {
                listRef.current.scrollTop = listRef.current.scrollHeight;
              }
              setUnreadCount(0);
            }}
            className="rounded-full bg-[#10B981]/20 px-2 py-0.5 text-[11px] font-semibold text-[#10B981]"
          >
            {unreadCount} new
          </button>
        )}
      </div>

      <div
        ref={listRef}
        onScroll={handleScroll}
        className={`overflow-y-auto space-y-2.5 pr-1 ${
          compact ? "h-56" : "h-80 sm:h-96"
        }`}
      >
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center text-xs text-[#94A3B8] px-4">
            No fan messages yet. Cheer for your team while keeping the chat respectful!
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="flex items-start gap-2.5 rounded-xl bg-[#0D1729] p-2.5 border border-slate-800/80">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#10B981]/20 text-[11px] font-bold text-[#10B981]">
                {m.userInitials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                    {m.userName}
                  </span>
                  <span className="text-[10px] text-[#94A3B8] shrink-0">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="text-xs text-slate-200 mt-0.5 break-words">{m.text}</p>
              </div>
            </div>
          ))
        )}
      </div>

      {inlineError && (
        <div
          role="alert"
          className="mt-2 flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-200"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
          <span>{inlineError}</span>
        </div>
      )}

      {user ? (
        <form onSubmit={(e) => void handleSend(e)} className="mt-3 space-y-1.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={280}
              placeholder="Say something nice about the match..."
              aria-label="Fan chat message"
              className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-[#08111F] px-3 py-2 text-xs text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#10B981] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Send chat message"
              className="rounded-xl bg-[#10B981] px-3 py-2 text-[#08111F] font-semibold hover:bg-emerald-400 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center justify-between text-[10px] text-[#94A3B8]">
            <span>AI-moderated • max 5 msgs / 10s</span>
            <span>{text.length}/280</span>
          </div>
        </form>
      ) : (
        <div className="mt-3 rounded-xl bg-[#0D1729] p-2.5 text-xs text-[#94A3B8] flex items-center justify-between">
          <span>Log in to join live fan chat</span>
          <Link to="/login" className="font-semibold text-[#10B981] hover:underline">
            Log in
          </Link>
        </div>
      )}
    </section>
  );
}
