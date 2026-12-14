# Agent test runs on staging

> Amended by [ADR 0037](0037-tutoring-from-chapters-tasks-and-calculated-state.md): a run on staging is a map build or a session (#628), and the session's rating is the Student's own 1 to 5 rating of it.

**Context.** A fix for an observation is checked when the maintainer's next run on staging reaches what the observation describes, and `/analyze` gives it a verdict (#486). Many fixes wait for weeks: the maintainer's runs follow their own studying and leave most targets not reached. Builders cannot check them, since they make no Muse calls and the mock says nothing about tutoring quality ([ADR 0012](0012-ai-observability-and-evals.md)).

**Decision.** An agent uses the staging deployment as its own Student, on Muse, as a shift job (#488). What a maintainer's test run did not reach goes into an **Agent test run** issue; the shift runs `/test-run <issue>` on Sonnet as its own session, last in the shift.

- **Its own account.** `pnpm -s agent login staging` signs in on `STAGING_APP_URL` as `STAGING_AGENT_EMAIL`, never as the maintainer, and passes Vercel's login on previews by sending `VERCEL_PROTECTION_BYPASS` as `x-vercel-protection-bypass` with `x-vercel-set-bypass-cookie=true` on the first request.
- **Example Courses.** Its Materials live in `MASTERY_EXAMPLES_DIR` (default `~/mastery-examples/<course>/`), outside both repos. Each Course is created once in the agent's account and reused; the agent never touches the maintainer's Courses. The leak guards ([ADR 0034](0034-leak-guards-for-real-materials.md)) apply to everything it files.
- **Situations, not scripts.** For each observation the agent plans a situation that reaches it on the example Course closest in kind, answers as a Student would, and ends the session without a Session rating. When replaying the calls that showed the problem is enough, it replays instead. Each run is archived as a case, which `/analyze` judges as the maintainer's, except that it never closes a maintainer's test run.
- **Shared limits.** Its Muse calls share the Gateway's free credit and its 5 requests a minute with the maintainer's sessions; a 429 waits. There is no cap on the number of situations or replays: test runs go last in the shift, so nothing waits behind them.

This amends ADR 0012 and the "no scripted sessions" line of [live-ai.md](../agents/live-ai.md): agent test runs are the one place an agent plays a Student on Muse, and, with `/analyze`'s capped replays, the places an agent replays calls on Muse. Builders still make no Muse calls of their own.

**Consequences.** Fixes get a verdict without waiting for the maintainer to study the right topic, and the maintainer's runs keep their own judgement: the agent's sessions carry no rating, and their quality calls are `/analyze`'s, from the same evidence as for any case. A shift with test runs spends Gateway credit, a few cents per Study session. An agent playing a Student can miss what a real one would do; what it does not reach goes back to the maintainer's test run.
