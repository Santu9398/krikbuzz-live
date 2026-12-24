import React, { useState } from "react";
import { Bot, Mic, MicOff, Send, Sparkles } from "lucide-react";
import { ApiError, api } from "../services/api";
import { useToast } from "../context/ToastContext";

const SUGGESTED_QUESTIONS = [
  "Who is the top scorer?",
  "How many wickets have fallen?",
  "What is the current run rate?",
  "Who is the best bowler?",
  "What happened in the last six deliveries?",
  "What is the current partnership?",
];

interface QAItem {
  id: string;
  question: string;
  answer: string;
  supported: boolean;
  source: "ai" | "fallback";
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function AskMatchPanel({
  matchId,
  compact = false,
}: {
  matchId: string;
  compact?: boolean;
}) {
  const { pushToast } = useToast();
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [items, setItems] = useState<QAItem[]>([]);

  const speechSupported =
    typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

  const submitQuestion = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setAsking(true);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setItems((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: res.answer,
          supported: res.supported,
          source: res.source,
        },
        ...prev,
      ]);
      setQuestion("");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.message : "Unable to answer right now",
        "error"
      );
    } finally {
      setAsking(false);
    }
  };

  const handleVoice = () => {
    if (!speechSupported) {
      pushToast("Voice input is unavailable in this browser — type your question below.", "info");
      return;
    }

    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition; webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
        .webkitSpeechRecognition;

    if (!SpeechRecCtor) return;
    const recognition = new SpeechRecCtor();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      pushToast("Microphone permission or speech capture failed. Use text input instead.", "error");
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  return (
    <section
      aria-label="Ask the Match AI Assistant"
      className="rounded-2xl border border-slate-800 bg-[#111D30] p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[#10B981]" />
          <h2 className="text-sm font-bold text-[#F8FAFC]">Ask the Match</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981]/10 px-2 py-0.5 text-[10px] font-semibold text-[#10B981]">
          <Sparkles className="h-3 w-3" /> Grounded DB Stats
        </span>
      </div>

      {/* Suggested Question Chips */}
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTED_QUESTIONS.slice(0, compact ? 4 : 6).map((sq) => (
          <button
            key={sq}
            type="button"
            disabled={asking}
            onClick={() => void submitQuestion(sq)}
            className="rounded-lg border border-slate-700/80 bg-[#0D1729] px-2.5 py-1 text-[11px] text-[#94A3B8] hover:border-[#10B981]/60 hover:text-[#F8FAFC]"
          >
            {sq}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e: React.FormEvent) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about scores, wickets, run rates..."
          aria-label="Ask a match question"
          className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-[#08111F] px-3 py-2 text-xs text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#10B981] focus:outline-none"
        />
        <button
          type="button"
          onClick={handleVoice}
          aria-label={listening ? "Listening for voice question" : "Ask by voice"}
          title={speechSupported ? "Voice Ask the Match" : "Voice unavailable — type instead"}
          className={`rounded-xl border px-2.5 py-2 ${
            listening
              ? "border-[#EF4444] bg-[#EF4444]/15 text-[#EF4444]"
              : "border-slate-700 bg-[#0D1729] text-[#94A3B8] hover:text-[#F8FAFC]"
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          type="submit"
          disabled={asking || !question.trim()}
          aria-label="Submit match question"
          className="rounded-xl bg-[#10B981] px-3 py-2 text-[#08111F] font-semibold hover:bg-emerald-400 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>

      {asking && (
        <div className="rounded-xl bg-[#0D1729] p-3 text-xs text-[#94A3B8] animate-pulse">
          Querying verified PostgreSQL match statistics...
        </div>
      )}

      <div className={`space-y-2 overflow-y-auto ${compact ? "max-h-52" : "max-h-80"}`}>
        {items.map((item) => (
          <div key={item.id} className="rounded-xl bg-[#0D1729] p-3 border border-slate-800 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#10B981]">{item.question}</span>
              <span className="text-[10px] uppercase tracking-wide text-[#94A3B8]">
                {item.source === "ai" ? "AI Grounded" : "Verified Stats"}
              </span>
            </div>
            <p className="text-slate-100 leading-relaxed">{item.answer}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
