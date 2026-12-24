# AI Usage Disclosure

This file documents where AI assistance was used during the design, implementation, testing, and documentation of **Krikbuzz Live**:

1. **Architecture & Scaffolding:** Used AI coding assistance to structure the TypeScript monorepo (`shared`, `backend`, `frontend`), Prisma database schema, Express routes, and React/Tailwind UI components.
2. **Cricket Simulation & Grounding Logic:** Co-designed deterministic cricket state transitions (`cricketRules.ts`), over-prediction locking/scoring rules, and grounded backend statistical functions (`askMatch.ts`) with AI assistance, then verified with unit tests.
3. **Runtime AI Features inside the Application:**
   - **Ball-by-ball Commentary (`backend/src/ai/commentary.ts`):** Uses Google Gemini API (`GEMINI_MODEL=gemini-3.6-flash` primary with per-model cooldown fallback to `gemini-3.5-flash-lite` and `gemini-flash-lite-latest`) inside a bounded async 5-ball batch queue (`CommentaryQueue`) with number-validation and honest deterministic fallback (`source: "fallback"`).
   - **Fan Chat Moderation (`backend/src/ai/moderation.ts`):** Combines deterministic multi-language pattern checks with Gemini classification before persistence/broadcast.
   - **Ask the Match (`backend/src/ai/askMatch.ts`):** Computes all match numbers in PostgreSQL/TypeScript first and uses Gemini strictly for natural-language phrasing (`source: "ai"` verified in production).
   - **Innings Summary (`backend/src/ai/inningsSummary.ts`):** Generates 3 verified highlights via Gemini when an innings ends (`source: "ai"` verified in production).
4. **Documentation & Study Materials:** Generated technical architecture diagrams, API docs, and `INTERVIEW_PREPARATION.md` based strictly on the implemented files.
5. **Authorship & Assessment Integrity:** No commits were backdated, no test results were fabricated, and no external submission was performed automatically.
