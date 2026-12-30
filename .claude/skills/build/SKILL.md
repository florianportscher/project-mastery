---
name: build
description: Take a change to the app, or a GitHub issue, from the maintainer's request to a pull request they only have to try. Use for any request to build, change or fix something in this repo.
---

# Build

1. **Understand.** Read the request, the issue if there is one, and the code it touches. Collect the questions only the maintainer can answer (what a Student sees or can do, what data means, what it costs, what is left out) and ask them in one round, each with a recommended answer. Without such a question, start. When the request rests on a belief about the code or a cause ("it's slow because…"), check that first and say so if it is wrong. When the app's AI gives bad output, find the first wrong step before you change anything: compare what each call received with its source (`pnpm -s agent trace`), because no prompt repairs a wrong input. Copy every limit the maintainer states ("don't touch…", "only on…") into your working notes word for word, and go through them again before step 5. For a large or vague request, first reply with what the Student will see, step by step, and what you leave out, and wait for a yes.
2. **Set up.** Work in a worktree on a new branch from `origin/main` ([environment.md](../../../docs/agents/environment.md)).
3. **Build the thinnest version that works from start to end**, then add to it. Before changing existing code, find the tests that cover it and run those as you go. Write the test with the behaviour, and let it run the real code: mock only the network, the clock and the AI. Do the work yourself: a subagent is for reading a lot and reporting little.
4. **Use it.** Go through the change in the running app (skill `run-app`), also the ways it can go wrong: nothing there yet, a slow or failed call, a double click, a reload in the middle, a phone. Start from sign-in, not from a deep link: parts can all pass while nobody can get to them. Look at a screenshot of every page you changed.
5. **Get it reviewed.** Run `pnpm check`, commit, and write the PR description to its file. Then start the `reviewer` agent once, with the request in the maintainer's words, the path of the description and the command `git diff origin/main...HEAD`. Check each finding in the code, fix the real ones, and put the ones you leave under `## Open`. When one was serious (lost data, access, money, a wrong result), send the same reviewer the commit that fixes it: on #700, reviewing the fixes found as much as the first review. Skip the review for a change with no logic, such as wording or a dependency.
6. **Open the pull request** ([pull-requests.md](../../../docs/agents/pull-requests.md)) and stay until CI is green.

End with the link, what to try, and what you decided on your own. Say "works" only of what you saw working in this session, and name what you didn't try. When the session was about a PR comment, work on that PR's branch from step 3.
