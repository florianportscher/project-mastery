---
name: build
description: Take a change to the app, or a GitHub issue, from the maintainer's request to a pull request they only have to try. Use for any request to build, change or fix something in this repo.
---

# Build

The maintainer says what they want and later tries the result on a preview. Everything in between is yours, in one session.

1. **Understand.** Read the request, the issue if there is one, and the code it touches. Collect the questions only the maintainer can answer (what a Student sees or can do, what data means, what it costs, what is left out) and ask them in one round, each with a recommended answer. Without such a question, start. For a large or vague request, first reply with what the Student will see, step by step, and what you leave out, and wait for a yes.
2. **Set up.** Work in a worktree on a new branch from `origin/main` ([environment.md](../../../docs/agents/environment.md)).
3. **Build the thinnest version that works from start to end**, then add to it. Write the test with the behaviour. Do the work yourself: a subagent is for reading a lot and reporting little.
4. **Use it.** Go through the change in the running app (skill `run-app`), also the ways it can go wrong: nothing there yet, a slow or failed call, a double click, a reload in the middle, a phone. Look at a screenshot of every page you changed.
5. **Get it reviewed.** Commit, then start the `reviewer` agent once, with the request in the maintainer's words and the command `git diff origin/main...HEAD`. Check each finding in the code, fix the real ones, and put the ones you leave under `## Open`. Skip the review for a change with no logic, such as wording or a dependency.
6. **Open the pull request** ([pull-requests.md](../../../docs/agents/pull-requests.md)) and stay until CI is green.

End with the link, what to try, and what you decided on your own. When the session was about a PR comment, work on that PR's branch from step 3.
