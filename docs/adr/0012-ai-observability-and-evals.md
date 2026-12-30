# The record of what the app does, and quality of AI behaviour

**Context.** What matters most about the AI is how it teaches, and no unit test catches an AI that teaches badly or hands out solutions. It shows only in real use, sometimes weeks later: whether a topic was learned is known at the exam.

**Decision.** The app keeps its own record in its own database:

- **`ai_usage`**: one row per AI call, with model, effort, prompt version, app version, tokens, cost, time and failure ([ADR 0006](0006-ai-cost.md)).
- **`ai_call_contents`**: everything the call was sent and answered. A file's bytes are replaced by size and hash, and the provider's encrypted reasoning is left out.
- **`events`**: what the Student did and what the code decided, through `recordEvent` (`features/tracking`).

Rows that belong to one piece of work, such as the parse of a Material, share its `run_id`. The Student's pages, the developer view and any later analysis read these same rows.

The developer view (`/developer`, `features/developer`) shows them to a person: runs, their calls and events in order, and our cost beside the Gateway's. A parse and a preparation are also explained step by step, with a diagram, and a finished topic can be followed back to its calls. All of that is computed from the record when the page opens, without an AI call, so it also explains old runs. `pnpm -s agent trace` prints the same for an agent. It opens for an account with `profiles.developer`, which is set by hand in the database, and Row Level Security gives a developer their own rows only. The developer may be studying the Course, so everything is covered until clicked except teaching content, course information and their headings. One switch uncovers everything on that device, old exams included. Exercises are covered because nothing marks an old exam yet.

AI quality is judged by reading real runs. The repository has no eval datasets and no LLM judges. Sentry (errors), PostHog (analytics) and Resend (auth emails) are not in place; each comes with the feature that needs it.

**Consequences.**

- Students without the flag cannot read contents and events, because they can hold solutions. Through the API they can add only events of what they do, never of what the code decides.
- Deleting a Material or a Course deletes the contents and events that belong to it; the cost of its calls stays. So does clearing the record of a Course in the developer view. Deleting the account deletes everything.
- Call contents are the largest thing in the database, whose free plan ends at 500 MB.
- Before real users, the privacy notice has to say what is recorded and who reads it.
- Langfuse did this until December 2026. Its free plan kept traces for 30 days, too short for a semester, it saw model calls but nothing the Student did, and nothing in the app read from it.
- Evals with LLM judges were tried twice and removed: a run took up to an hour on the free credit, cheap judges could not be trusted, and nobody acted on the numbers. A prompt change is checked by reading a few outputs before and after.
