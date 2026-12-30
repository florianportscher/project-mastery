# Vercel AI SDK through Vercel AI Gateway

**Context.** The right model will change as models improve. Switching should be a small change.

**Decision.** Call models through the Vercel AI SDK and route every request through Vercel AI Gateway, local development included. `src/lib/ai/models.ts` names one task per kind of AI work and the one model that does them all, Muse Ember 1.1 (the maintainer's decision of 29 December 2026); feature code asks for the task, never for a model id. Students do not choose models; a developer can choose another effort and prompt, and any model that has a price, per task for the calls of their own account (`ai_task_settings`), to try a change without a release. `meteredStream` applies it, so it holds for every task. Every call asks for zero data retention (`zeroDataRetention` in `aiTask`), so the Gateway refuses it when no provider of the model promises that. No additional agent framework.

**Consequences.** One API key and one bill for every provider, without a markup, and what is tested locally is what runs in production. Changing the model is one line plus a price ([ADR 0006](0006-ai-cost.md)). There are no fallback models: a call is recorded with the model it asked for, and an outage of the provider stops that task. The mock provider (`AI_PROVIDER=mock`) answers every task without a key, for tests, CI and agents, and is refused on Vercel.

Until December 2026 local development called the Gemini API directly for its free quota. It meant a second provider, a second key and different behaviour than production, so it was removed.
