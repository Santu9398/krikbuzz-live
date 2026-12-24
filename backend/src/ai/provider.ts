import { env } from "../config/env";
import { logger } from "../utils/logger";

export interface LLMGenerateOptions {
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  purpose?: "commentary" | "ask" | "moderation" | "summary";
}

export interface LLMGenerateResult {
  text: string;
  provider: string;
  model: string;
}

export interface AiRuntimeStats {
  configured: boolean;
  primaryModel: string;
  fallbackModels: string[];
  lastModelUsed: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  counts: {
    commentaryAiBatches: number;
    commentaryAiLines: number;
    commentaryFallbackLines: number;
    askAi: number;
    askFallback: number;
    moderationAi: number;
    moderationRuleOrFallback: number;
    summaryAi: number;
    summaryFallback: number;
    providerErrors: number;
  };
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  isConfigured(): boolean;
  generateText(prompt: string, options?: LLMGenerateOptions): Promise<LLMGenerateResult | null>;
}

const DEFAULT_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
];

class GeminiProvider implements LLMProvider {
  public readonly name = "gemini";
  public readonly model: string;
  private readonly modelCooldownUntil = new Map<string, number>();

  public readonly stats = {
    lastModelUsed: null as string | null,
    lastSuccessAt: null as string | null,
    lastError: null as string | null,
    commentaryAiBatches: 0,
    commentaryAiLines: 0,
    commentaryFallbackLines: 0,
    askAi: 0,
    askFallback: 0,
    moderationAi: 0,
    moderationRuleOrFallback: 0,
    summaryAi: 0,
    summaryFallback: 0,
    providerErrors: 0,
  };

  constructor(model: string) {
    this.model = model;
  }

  isConfigured(): boolean {
    return env.AI_PROVIDER === "gemini" && Boolean(env.GEMINI_API_KEY?.trim());
  }

  getCandidateModels(): string[] {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const m of [this.model, ...DEFAULT_FALLBACK_MODELS]) {
      const trimmed = m.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        list.push(trimmed);
      }
    }
    return list;
  }

  private async callModel(
    modelName: string,
    prompt: string,
    options: LLMGenerateOptions
  ): Promise<{ ok: true; text: string } | { ok: false; status?: number; retryable: boolean; error: string }> {
    const timeoutMs = options.timeoutMs ?? 6500;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

      const body: Record<string, unknown> = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: options.temperature ?? 0.3,
          maxOutputTokens: options.maxOutputTokens ?? 220,
        },
      };

      if (options.systemInstruction) {
        body.systemInstruction = {
          parts: [{ text: options.systemInstruction }],
        };
      }

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        const retryable = response.status === 429 || response.status >= 500 || response.status === 404;
        return {
          ok: false,
          status: response.status,
          retryable,
          error: `HTTP ${response.status}: ${errText.slice(0, 160)}`,
        };
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) {
        return { ok: false, retryable: false, error: "Empty candidate text" };
      }

      return { ok: true, text };
    } catch (err) {
      return {
        ok: false,
        retryable: true,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async generateText(
    prompt: string,
    options: LLMGenerateOptions = {}
  ): Promise<LLMGenerateResult | null> {
    if (!this.isConfigured()) return null;

    const now = Date.now();
    const candidates = this.getCandidateModels();

    for (const modelName of candidates) {
      const cooledUntil = this.modelCooldownUntil.get(modelName) ?? 0;
      if (now < cooledUntil) {
        continue;
      }

      const attempt = await this.callModel(modelName, prompt, options);
      if (attempt.ok) {
        this.stats.lastModelUsed = modelName;
        this.stats.lastSuccessAt = new Date().toISOString();
        return {
          text: attempt.text,
          provider: this.name,
          model: modelName,
        };
      }

      this.stats.providerErrors += 1;
      this.stats.lastError = `${modelName}: ${attempt.error}`;

      // Place failing model in per-model cooldown so subsequent models can serve immediately
      const cooldownMs =
        attempt.status === 404
          ? 3_600_000
          : attempt.status === 429
          ? 60_000
          : attempt.status && attempt.status >= 500
          ? 30_000
          : 15_000;
      this.modelCooldownUntil.set(modelName, Date.now() + cooldownMs);

      logger.warn("Gemini model attempt failed; trying next fallback model", {
        model: modelName,
        status: attempt.status,
        cooldownMs,
        error: attempt.error,
      });

      if (!attempt.retryable) {
        break;
      }
    }

    return null;
  }
}

const defaultGeminiProvider = new GeminiProvider(env.GEMINI_MODEL);
let activeProvider: LLMProvider = defaultGeminiProvider;

export function getLLMProvider(): LLMProvider {
  return activeProvider;
}

export function setLLMProvider(provider: LLMProvider): void {
  activeProvider = provider;
}

export function recordAiMetric(
  key: keyof GeminiProvider["stats"],
  delta = 1
): void {
  if (typeof defaultGeminiProvider.stats[key] === "number") {
    (defaultGeminiProvider.stats[key] as number) += delta;
  }
}

export function getAiRuntimeStats(): AiRuntimeStats {
  return {
    configured: activeProvider.isConfigured(),
    primaryModel: env.GEMINI_MODEL,
    fallbackModels: defaultGeminiProvider
      .getCandidateModels()
      .filter((m) => m !== env.GEMINI_MODEL),
    lastModelUsed: defaultGeminiProvider.stats.lastModelUsed,
    lastSuccessAt: defaultGeminiProvider.stats.lastSuccessAt,
    lastError: defaultGeminiProvider.stats.lastError,
    counts: {
      commentaryAiBatches: defaultGeminiProvider.stats.commentaryAiBatches,
      commentaryAiLines: defaultGeminiProvider.stats.commentaryAiLines,
      commentaryFallbackLines: defaultGeminiProvider.stats.commentaryFallbackLines,
      askAi: defaultGeminiProvider.stats.askAi,
      askFallback: defaultGeminiProvider.stats.askFallback,
      moderationAi: defaultGeminiProvider.stats.moderationAi,
      moderationRuleOrFallback: defaultGeminiProvider.stats.moderationRuleOrFallback,
      summaryAi: defaultGeminiProvider.stats.summaryAi,
      summaryFallback: defaultGeminiProvider.stats.summaryFallback,
      providerErrors: defaultGeminiProvider.stats.providerErrors,
    },
  };
}
