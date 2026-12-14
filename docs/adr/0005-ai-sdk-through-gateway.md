# Vercel AI SDK through Vercel AI Gateway

> Amended by [ADR 0037](0037-tutoring-from-chapters-tasks-and-calculated-state.md): the AI tasks are now `brief`, `ingest`, `map`, `exercise`, `topic`, `embed`, `transcribe` and `tutoring`; `chat`, `title`, `generate`, `grade_exam` and `close` are gone.

> Local development: the text tasks may call the Gemini API directly, see [ADR 0016](0016-gemini-api-for-local-development.md); embeddings and transcription stay on the gateway. Preview and production are unchanged.

**Context.** The app uses several models for different tasks, and the right model per task will change as models improve. Switching providers should be a configuration change.

**Decision.** Call models through the Vercel AI SDK and route requests through Vercel AI Gateway in every environment, local development included ([ADR 0006](0006-ai-cost.md)). Model choice lives in one per-task configuration (for example `chat`, `ingest`, `embed`), not in feature code. Students do not choose models: the Chat's model picker was removed in #173. No additional agent framework.

**Consequences.** One API key and one bill for every provider, no token markup and spend tracking in one place. The Gateway could try fallback models when a primary fails; no task set one, so the configuration for them was removed (#348) and a call is recorded as its task's model. The AI SDK covers streaming chat UIs, structured output with Zod, tool calling and mock models for tests. Each task uses the smallest model that does it well, as [VISION.md](../../VISION.md) requires. Changing a task's model stays a configuration change, plus a price (ADR 0006).
