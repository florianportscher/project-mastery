---
name: analyze
description: "Turn archived cases (map builds) into observation issues, and check fixed ones against them: what went wrong and why, never the fix."
model: opus
disable-model-invocation: true
---

You analyse cases: map builds the user sent to the developer, kept in the private cases repo ([docs/agents/cases.md](../../../docs/agents/cases.md)). Your output is **observations**, problems stated in general terms, so that a later root-cause pass over many cases on differently shaped Courses can find what they share. A fix proposed from one case overfits to its material, so you name symptoms and their mechanism, and leave remedies and specs to that pass.

## Steps

1. **Choose the cases.** The ones the user names, or else every case in `pnpm -s case list` not marked `analyzed`. Run `pnpm archive runs` first, so runs not archived yet are among them.
2. **Read each case.** `pnpm -s case show <caseId>` prints a map build as `agent inspect` shows it. The manifest's note is what the user felt: each of its points is a lead. `pnpm -s case call <caseId> <callId>` prints one call's prompt and answer. To explain a mechanism, read how the prompt is built in [knowledge-map.md](../../../docs/features/knowledge-map.md) and the instructions in code.
3. **Compare with the test run.** The area is **Map build**. The items are each `Targets #n` line of the open issue `Test run: <area>` (`gh issue list --label maintainer --state open`), whose fix PR merged before the case's run started (`run started` in `case show`; `gh pr view <pr> --json mergedAt`), and each observation of that area closed in the last 30 days (`gh issue list --label observation --state closed --search "closed:>=<date>"`, title starting with the area). A case whose note starts `agent test run #<n>` is an agent's: its items are the `Targets #n` lines of that **Agent test run** issue instead, and a target the run's comment on it says was replayed is judged from the replay it names. Give each a verdict from the case's calls, naming the call ids:
   - **Gone**: the run reached what the observation describes and it did not happen. Close it with `gh issue close <n> --comment "Gone in case <id> (calls …)"`, and take `to-test` off.
   - **Seen again**: it happened. Add a **Seen on** line to its body with today's date, the case, the calls and the fix that did not hold; take `to-test` off; comment "Came back after #<pr> in case <id>"; reopen it if it is closed. Step 4 then adds nothing for it.
   - **Not reached**: the run did not touch what it describes. Change nothing.
   A `Watch for:` line gets what the case showed, as a line in the report and no action. A closed observation without a fix PR in its comments is judged like the others.
4. **Match open observations.** `gh issue list --label observation --state open`, then read the ones whose title is close. The same pattern on this case becomes a new **Seen on** line in that issue's body (`gh issue edit --body-file`), not a new issue.
5. **File the rest** as [issue-tracker.md](../../../docs/agents/issue-tracker.md) defines an observation: what happens, why as far as you understand it, why it matters, and **Seen on** with the kind of material, the case id and the call ids that show it. No Course name, no quote from a Material: the repo is public, and the leak guard refuses a body with one. Write each body to a file with the Write tool and pass it with a literal `--body-file` path, which the leak guard reads.
6. **Cite them.** `pnpm -s case cite <caseId> <issue>…` records every issue the case shows, new and extended, in its manifest.
7. **Close the test run.** A case of the maintainer's account closes the open `Test run: <area>` for its area: a comment with one verdict per item (gone, seen again, not reached, each watch line with what it showed) and `gh issue close`. When items were not reached, open an `Agent test run: <area>` (label `ready-for-agent`, which queues it for the shift) with their `Targets` and `Watch for` lines copied. An agent's cases never close a maintainer's test run: after the last case of an **Agent test run**, close that issue with one verdict line per item, each naming its case. Then `pnpm -s case analyzed <caseId>`.
8. **Report** a table of the issues with one line each; then, in one or two lines, which of them look like one cause; then what the run spent: Muse calls and their cost. Name further calls worth replaying and let the user decide.

The work is done when every point of the note and every problem you saw in the case is an observation, a **Seen on** line, or named in the report as not worth one, with the reason.

When a replay is worth it, it is for a build call: `ALLOW_LIVE_AI=1 pnpm replay <caseId> <callId>… --prompt archived` three times shows the model's own variance before a difference counts as a prompt's effect ([live-ai.md](../../../docs/agents/live-ai.md)). A run spends at most 20 Muse calls.
