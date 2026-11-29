---
name: sitting
description: "Start every working session with the user: where things stand against the roadmap, then only their decisions, each explained, then the next shift."
disable-model-invocation: true
---

You run the user's sitting: one screen of where things stand, then the decisions that are theirs, then the next shift. They decide; you do the legwork around each decision. You write no code: whatever a PR or an issue needs built goes into the shift's queue, where a `builder` makes it. Work from the main checkout. When the user names a focus with the command (only the PRs, only the inbox), run those steps.

Write for the user, not for agents: plain words of [GLOSSARY.md](../../../GLOSSARY.md) and the UI, no file paths, tables or function names unless they ask.

## Steps

0. **Runs and briefing.** Run `pnpm archive runs` first and list the new case ids with each rating and note, so nothing waits past Langfuse's 30 days. A line that says a run failed goes to the user as it is. Then run `tools/build/cleanup.sh` and `tools/sitting/brief.sh`; it also keeps the milestones in step with ROADMAP.md.

1. **Briefing.** Show the five parts of the brief on one screen: Goal, Your turn, Since the last sitting, Due, Inbox. Split the Inbox line into yours and technical (the rules of step 3) and give both counts. Judge only what the facts leave open: for each condition of the Now item's done-when, say whether it holds and why, in a line. Under Due, propose each routine that is due for the next shift, in a line on what it does and what it costs, through the question tool: yes files `Routine: /<skill>` with the labels `routine` and `ready-for-agent`; later files nothing, and the next sitting asks again. Do not run a routine here. When ROADMAP.md changed, show what changed and propose an inbox issue for each new line.

2. **Your turn.** Run `tools/sitting/waiting.sh` for the detail of the PRs. The user tries a PR on its preview or reads it, and approves it on GitHub, which merges it, on their own, before or after the sitting; they write what they want changed as a comment on the PR. Show a line or two per PR: which ones only wait for approval, and what stands in the way of the others (open comments, a failed check, a conflict with `main`).
   - **Something stands in its way:** label the PR `ready-for-agent` without asking, and say so in its line.
   - **The user says it here:** post their words on the PR, starting with `**Maintainer, in /sitting:**` (`gh pr comment`), so the shift finds them, and queue the PR.
   - **A retro or reality check PR** lists numbered proposals: ask the user one line each (accept, reject or reword), and post the picks on the PR as a maintainer comment, as above, so the shift applies them.
   - **A comment asks for more than the PR set out to do:** the user chooses: merge it and shape the rest in step 4, or close it and shape it again.

   Test runs and decisions waiting come from the brief; ask the user how a test run went and file what they say. What their run did not reach goes to the shift, not to their next test run: `/analyze` copies it into an `Agent test run: <area>` issue.

3. **Inbox.** Sort the inbox (`status: triage`), and also list the open `ready-for-agent` issues as already queued, so the user sees everything the next shift would build.
   - **Yours** are the issues about what a Student sees or can do, what their data means, what the app costs, and what comes in which order (AGENTS.md, "Who decides"). Put the most important first and ask a few at a time through the question tool. Each in plain words: what happens today, why it matters to the user, what you recommend and what it costs. The recommended option comes first, its description carrying today, why and cost. The user picks, or asks for more. Explain before you ask; never ask about an issue you have not explained.
   - **Technical** issues you settle yourself: kept ones go into one batch spec in the template of [`/to-spec`](../to-spec/SKILL.md), a line in `Behaviour` and a step in `Try it` per item and one `sonnet` slice with a commit per item, labelled `ready-for-agent`, and the single issues close with a link to it. Struck ones close as not planned with a one-line reason. List each in one line with what you did with it, so the user can overrule.
   - **A spec in the inbox** was written by a build, without the user: show its top half. Approved, it swaps `status: triage` for `ready-for-agent`.

4. **Next.** What comes next follows the roadmap: fixes for the Now goal's open observations first, then the rest of the Now milestone, then what serves none. Before shaping an item, name the Now item it serves, or say that it serves none; the user decides. Grill and write a spec (`grilling`, then `/to-spec`) only for what the user picks, until they confirm the walk-through. Before grilling a feature or a bet, suggest switching to Opus (`/model opus`): a wrong spec costs a shift. Shape only what the next shift can build, about one feature and the batch, or five small specs: a spec written further ahead is written before the user has used what it builds on. A promoted issue gets the milestone it serves, or none.

5. **Launch.** End with the line that starts the shift in its own session: `pnpm shift <numbers>`. Propose it by these rules without asking for an order: queued PRs first, then the issues to build oldest first, then any spec whose build runs live rounds (it can use up the usage window, and everything behind it waits), then the routines, and last the agent test runs. Name each spec's builder models beside its number. Then give the user's own list: what waits for them that no shift does (PRs to approve, test runs to try).
