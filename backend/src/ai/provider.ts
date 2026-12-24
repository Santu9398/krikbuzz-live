import { env } from "../config/env";
import { logger } from "../utils/logger";

export interface LLMGenerateOptions {
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface LLMGenerateResult {
  text: string;
  provider: string;
  model: string;
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  isConfigured(): boolean;
  generateText(prompt: string, options?: LLMGenerateOptions): Promise<LLMGenerateResult | null>;
}

class GeminiProvider implements LLMProvider {
  public readonly name = "gemini";
  public readonly model: string;
  private cooldownUntil = 0;

  constructor(model: string) {
    this.model = model;
  }

  isConfigured(): boolean {
    return env.AI_PROVIDER === "gemini" && Boolean(env.GEMINI_API_KEY?.trim());
  }

  async generateText(
    prompt: string,
    options: LLMGenerateOptions = {}
  ): Promise<LLMGenerateResult | null> {
    if (!this.isConfigured()) return null;
    if (Date.now() < this.cooldownUntil) {
      return null;
    }

    const timeoutMs = options.timeoutMs ?? 4500;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        this.model
      )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

      const body: Record<string, unknown> = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: options.temperature ?? 0.3,
          maxOutputTokens: options.maxOutputTokens ?? 160,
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

      if (response.status === 429 || response.status >= 500) {
        // Back off for 30s on quota/upstream throttling so live feed stays unaffected
        this.cooldownUntil = Date.now() + 30_000;
        logger.warn("Gemini API rate-limited or unavailable; entering 30s cooldown", {
          status: response.status,
        });
        return null;
      }

      if (!response.ok) {
        logger.warn("Gemini API non-OK response", { status: response.status });
        return null;
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) return null;

      return {
        text,
        provider: this.name,
        model: this.model,
      };
    } catch (err) {
      logger.warn("Gemini API request failed or timed out", {
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

let activeProvider: LLMProvider = new GeminiProvider(env.GEMINI_MODEL);

export function getLLMProvider(): LLMProvider {
  return activeProvider;
}

export function setLLMProvider(provider: LLMProvider): void {
  activeProvider = provider;
}
