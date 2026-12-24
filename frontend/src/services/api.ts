import type {
  AuthUser,
  BallPayload,
  ChatMessagePayload,
  CommentaryPayload,
  LeaderboardEntry,
  MatchSnapshot,
  PredictionBucket,
  PredictionRecord,
} from "../types";

const TOKEN_KEY = "krikbuzz:token";

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const message =
      typeof data.error === "string"
        ? data.error
        : `Request failed with status ${res.status}`;
    const code = typeof data.code === "string" ? data.code : undefined;
    throw new ApiError(res.status, message, code);
  }

  return data as T;
}

export const api = {
  health: () =>
    request<{
      status: string;
      database: string;
      redis: string;
      wsClients: number;
      timestamp: string;
    }>("/api/health"),

  signup: (payload: { name: string; email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  me: () =>
    request<{
      user: AuthUser & {
        createdAt: string;
        _count: { predictions: number; chatMessages: number };
      };
    }>("/api/auth/me"),

  listMatches: () => request<{ matches: MatchSnapshot[] }>("/api/matches"),

  getMatch: (matchId = "demo") =>
    request<{ match: MatchSnapshot }>(`/api/matches/${encodeURIComponent(matchId)}`),

  getBalls: (matchId = "demo", since = 0) =>
    request<{ balls: BallPayload[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`
    ),

  getCommentary: (matchId = "demo") =>
    request<{ commentary: CommentaryPayload[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/commentary`
    ),

  submitPrediction: (
    matchId: string,
    payload: { innings: number; over: number; bucket: PredictionBucket }
  ) =>
    request<{ prediction: PredictionRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  getMyPredictions: (matchId = "demo") =>
    request<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`
    ),

  getLeaderboard: (matchId = "demo") =>
    request<{
      leaderboard: LeaderboardEntry[];
      currentUserRank: LeaderboardEntry | null;
    }>(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),

  getChat: (matchId = "demo") =>
    request<{ messages: ChatMessagePayload[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`
    ),

  postChat: (matchId: string, text: string) =>
    request<{ message: ChatMessagePayload }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      {
        method: "POST",
        body: JSON.stringify({ text }),
      }
    ),

  askMatch: (matchId: string, question: string) =>
    request<{
      answer: string;
      supported: boolean;
      intent: string;
      source: "ai" | "fallback";
    }>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: "POST",
      body: JSON.stringify({ question }),
    }),

  simulate: (
    matchId: string,
    action: "step" | "pause" | "resume" | "restart_cycle" | "trigger_wicket" | "status"
  ) =>
    request<{ status: string; isPaused?: boolean; wsClients?: number; match?: MatchSnapshot }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      {
        method: "POST",
        body: JSON.stringify({ action }),
      }
    ),

  getVapidKey: () => request<{ publicKey: string }>("/api/push/vapid-key"),

  subscribePush: (matchId: string, subscription: PushSubscriptionJSON) =>
    request<{ subscribed: boolean }>("/api/push/subscribe", {
      method: "POST",
      body: JSON.stringify({ matchId, subscription }),
    }),

  unsubscribePush: (endpoint: string) =>
    request<{ subscribed: boolean }>("/api/push/unsubscribe", {
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    }),
};
