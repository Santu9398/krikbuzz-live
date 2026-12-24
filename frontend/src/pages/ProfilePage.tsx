import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, BellOff, Download, History, Shield, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { api } from "../services/api";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function ProfilePage() {
  const { user, loading } = useAuth();
  const { pushToast } = useToast();
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);

    if ("serviceWorker" in navigator && "PushManager" in window) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setPushSubscribed(Boolean(sub)))
        .catch(() => undefined);
    }

    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleTogglePush = async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      pushToast("Push notifications are not supported in this browser.", "info");
      return;
    }

    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await api.unsubscribePush(existing.endpoint);
        await existing.unsubscribe();
        setPushSubscribed(false);
        pushToast("Wicket push notifications disabled.", "info");
      } else {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          pushToast("Notification permission was not granted.", "error");
          return;
        }
        const { publicKey } = await api.getVapidKey();
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
        });
        await api.subscribePush("demo", sub.toJSON());
        setPushSubscribed(true);
        pushToast("Wicket push alerts enabled!", "success");
      }
    } catch {
      pushToast("Unable to update push notification preference.", "error");
    } finally {
      setPushBusy(false);
    }
  };

  if (loading) {
    return <div className="h-44 rounded-2xl bg-[#111D30] animate-pulse" />;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-[#111D30] p-6 text-center space-y-3">
        <User className="h-8 w-8 text-[#10B981] mx-auto" />
        <h1 className="text-lg font-bold">Sign in to view your profile</h1>
        <p className="text-xs text-[#94A3B8]">
          Track your points, prediction accuracy, and wicket push alert settings.
        </p>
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
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="rounded-2xl border border-slate-800 bg-[#111D30] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10B981]/20 text-base font-extrabold text-[#10B981]">
              {user.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#F8FAFC]">{user.name}</h1>
              <p className="text-xs text-[#94A3B8]">{user.email}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-[#0D1729] px-3 py-1 text-xs font-semibold uppercase text-[#10B981]">
            <Shield className="h-3.5 w-3.5" /> {user.role}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <div className="rounded-xl bg-[#0D1729] p-4 border border-slate-800">
            <div className="text-xs text-[#94A3B8]">Total Leaderboard Points</div>
            <div className="text-2xl font-extrabold text-[#FBBF24] mt-1">
              {user.totalPoints ?? 0}
            </div>
          </div>
          <Link
            to="/history"
            className="rounded-xl bg-[#0D1729] p-4 border border-slate-800 hover:border-[#10B981]/50 flex items-center justify-between"
          >
            <div>
              <div className="text-xs text-[#94A3B8]">Prediction History</div>
              <div className="text-sm font-bold text-[#F8FAFC] mt-1">View all predictions</div>
            </div>
            <History className="h-5 w-5 text-[#10B981]" />
          </Link>
        </div>
      </div>

      {/* Wicket Push Notifications & PWA */}
      <div className="rounded-2xl border border-slate-800 bg-[#111D30] p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#F8FAFC]">Notifications & Offline App</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0D1729] p-3.5 border border-slate-800">
          <div>
            <div className="text-xs font-semibold text-[#F8FAFC]">Wicket Push Alerts</div>
            <p className="text-[11px] text-[#94A3B8]">
              Receive instant Web Push notifications whenever a wicket falls.
            </p>
          </div>
          <button
            type="button"
            disabled={pushBusy}
            onClick={() => void handleTogglePush()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
              pushSubscribed
                ? "bg-red-500/15 text-[#EF4444] border border-red-500/30"
                : "bg-[#10B981] text-[#08111F]"
            }`}
          >
            {pushSubscribed ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            {pushSubscribed ? "Unsubscribe" : "Enable Alerts"}
          </button>
        </div>

        {installPrompt && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0D1729] p-3.5 border border-slate-800">
            <div>
              <div className="text-xs font-semibold text-[#F8FAFC]">Install Krikbuzz Live PWA</div>
              <p className="text-[11px] text-[#94A3B8]">
                Access cached live scorecards offline on desktop and mobile.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void installPrompt.prompt()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FBBF24] px-3.5 py-2 text-xs font-bold text-[#08111F]"
            >
              <Download className="h-3.5 w-3.5" /> Install App
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
