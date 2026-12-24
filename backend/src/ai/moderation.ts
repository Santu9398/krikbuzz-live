import { getLLMProvider, recordAiMetric } from "./provider";

export interface ModerationDecision {
  allowed: boolean;
  reason?: string;
  provider: string;
}

// Conservative multi-language blocklist covering English, Hindi, Telugu & common transliterations
const BLOCKED_PATTERNS: RegExp[] = [
  // English profanity, slurs, threats, harassment
  /\b(fuck|fucking|fucker|shit|bitch|asshole|bastard|dick|cock|pussy|cunt|whore|slut|retard|faggot|nigger|kike|chink)\b/i,
  /\b(kill yourself|kys|kill you|murder you|bomb|rape|die\s+scum|i will hurt you)\b/i,
  // Hindi & Hinglish transliterated abuse
  /\b(madarchod|behenchod|bhosdike|bhosdi|chutiya|chutiye|gandu|gaandu|harami|haramzada|kamina|kamine|randi|lodu|laude|lavde|kutte|kutta|saala|saale|tatti)\b/i,
  // Telugu & Tenglish transliterated abuse
  /\b(lanja|lanjakodaka|lanjakoduku|modda|puku|pooka|boothu|dengu|dengutha|erripuka|errihook|kukka|donga\s*na\s*kodaka|chetha\s*na\s*kodaka|nee\s*amma)\b/i,
  // Spam / scam patterns
  /(https?:\/\/\S+|www\.\S+|t\.me\/\S+|bit\.ly\/\S+)/i,
  /\b(free money|crypto giveaway|click my link|buy followers|whatsapp me)\b/i,
];

function normalizeForModeration(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[@4]/g, "a")
    .replace(/[3]/g, "e")
    .replace(/[1!|]/g, "i")
    .replace(/[0]/g, "o")
    .replace(/[$5]/g, "s")
    .replace(/[7]/g, "t")
    .replace(/([a-z])\1{3,}/gi, "$1$1");
}

function hasExcessiveSpam(text: string): boolean {
  if (/(.)\1{9,}/.test(text)) return true;
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length >= 6) {
    const uniqueRatio = new Set(words).size / words.length;
    if (uniqueRatio < 0.35) return true;
  }
  return false;
}

export async function moderateChatMessage(text: string): Promise<ModerationDecision> {
  const cleaned = text.trim();
  const normalized = normalizeForModeration(cleaned);

  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(cleaned) || pattern.test(normalized)) {
      return {
        allowed: false,
        reason: "Message violates community guidelines (abusive, offensive, or spam content).",
        provider: "rule-filter",
      };
    }
  }

  if (hasExcessiveSpam(cleaned)) {
    return {
      allowed: false,
      reason: "Message flagged as repetitive spam.",
      provider: "rule-filter",
    };
  }

  const provider = getLLMProvider();
  if (provider.isConfigured()) {
    const prompt = `Classify this live cricket fan chat message as SAFE or UNSAFE.
Reject abusive language, harassment, hate speech, threats, spam, or offensive slurs in English, Hindi, Telugu, or transliterated text.
Reply strictly with JSON: {"allowed": true|false, "reason": "short reason"}.
Message: ${JSON.stringify(cleaned)}`;

    const res = await provider.generateText(prompt, {
      temperature: 0,
      maxOutputTokens: 60,
      timeoutMs: 4500,
      purpose: "moderation",
    });

    if (res?.text) {
      const jsonMatch = res.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]) as { allowed?: boolean; reason?: string };
          if (typeof parsed.allowed === "boolean") {
            recordAiMetric("moderationAi", 1);
            return {
              allowed: parsed.allowed,
              reason: parsed.allowed
                ? undefined
                : parsed.reason || "Flagged by AI moderation.",
              provider: `${res.provider}:${res.model}`,
            };
          }
        } catch {
          // fall through to conservative fallback approval since deterministic filter passed
        }
      }
    }
  }

  recordAiMetric("moderationRuleOrFallback", 1);
  return {
    allowed: true,
    provider: "fallback",
  };
}
