# Observability and quality of AI behaviour

**Context.** What matters most about the AI is how it teaches, and no unit test catches an AI that teaches badly or hands out solutions.

**Decision.** Every real AI call is traced in Langfuse; the mock provider's are not. AI quality is judged by reading real runs: the maintainer studies with the app, and findings are compared with the calls behind them. The repository has no eval datasets and no LLM judges. Sentry (errors), PostHog (analytics) and Resend (auth emails) are not in place; each comes with the feature that needs it.

**Consequences.** Evals with LLM judges were tried twice and removed: on the free credit a run took up to an hour, cheap judges could not be trusted, and nobody acted on the numbers. A prompt change is therefore checked by reading a few outputs before and after. Prompts live in code, where review covers them. Langfuse's free plan keeps traces for 30 days and bills by event, so only model and tool spans are exported.
