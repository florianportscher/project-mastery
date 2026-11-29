---
name: analyze
description: "Turn archived cases (a Chat or a map build) into observation issues, and check fixed ones against them: what went wrong, why and in which layer, never the fix."
model: opus
disable-model-invocation: true
---

You analyse cases: Chats and map builds the user sent to the developer, kept in the private cases repo ([docs/agents/cases.md](../../../docs/agents/cases.md)). Your output is **observations**, problems stated in general terms, so that a later root-cause pass over many cases on differently shaped Courses can find what they share. A fix proposed from one case overfits to its material, so you name symptoms, their mechanism and, for a Chat, the **layer** that caused them, and leave remedies and specs to that pass.

## Steps

1. **Choose the cases.** The ones the user names, or else every case in `pnpm -s case list` not marked `analyzed`. Run `pnpm archive runs` first, so runs not archived yet are among them.
2. **Read each case.** `pnpm -s case show <caseId>` prints a Chat's transcript with each reply's call ids and each Question's parts and grades, or a map build as `agent inspect` shows it. The manifest's note is what the user felt: each of its points is a lead. `pnpm -s case call <caseId> <callId>` prints one call's prompt and answer. To explain a mechanism, read how the prompt is built in [tutoring.md](../../../docs/features/tutoring.md) or [knowledge-map.md](../../../docs/features/knowledge-map.md) and the instructions in code. Judge a Chat against [good-tutoring.md](../../../docs/features/good-tutoring.md): its principles are the standard, and its signals are leads beyond the note. A Chat then goes through the four stages below before step 3.
3. **Compare with the test run.** The area is the case's kind: a Chat is **Tutoring**, a map build is **Map build**. The items are each `Targets #n` line of the open issue `Test run: <area>` (`gh issue list --label maintainer --state open`), whose fix PR merged before the case's run started (`run started` in `case show`; `gh pr view <pr> --json mergedAt`), and each observation of that area closed in the last 30 days (`gh issue list --label observation --state closed --search "closed:>=<date>"`, title starting with the area). A case whose note starts `agent test run #<n>` is an agent's: its items are the `Targets #n` lines of that **Agent test run** issue instead, and a target the run's comment on it says was replayed is judged from the replay it names. Give each a verdict from the case's calls, naming the call ids:
   - **Gone**: the run reached what the observation describes and it did not happen. Close it with `gh issue close <n> --comment "Gone in case <id> (calls …)"`, and take `to-test` off.
   - **Seen again**: it happened. Add a **Seen on** line to its body with today's date, the case, the calls and the fix that did not hold; take `to-test` off; comment "Came back after #<pr> in case <id>"; reopen it if it is closed. Step 4 then adds nothing for it.
   - **Not reached**: the run did not touch what it describes. Change nothing.
   A `Watch for:` line gets what the case showed, as a line in the report and no action. A closed observation without a fix PR in its comments is judged like the others.
4. **Match open observations.** `gh issue list --label observation --state open`, then read the ones whose title is close. The same pattern on this case becomes a new **Seen on** line in that issue's body (`gh issue edit --body-file`), not a new issue.
5. **File the rest** as [issue-tracker.md](../../../docs/agents/issue-tracker.md) defines an observation: what happens, for a Tutoring observation the good-tutoring principle it breaks (`GT-` id) and its **Layer** line, why as far as you understand it, why it matters, and **Seen on** with the kind of material, the case id and the call ids that show it. No Course name, no quote from a Material: the repo is public, and the leak guard refuses a body with one. Write each body to a file with the Write tool and pass it with a literal `--body-file` path, which the leak guard reads.
6. **Cite them.** `pnpm -s case cite <caseId> <issue>…` records every issue the case shows, new and extended, in its manifest.
7. **Close the test run.** A case of the maintainer's account closes the open `Test run: <area>` for its area: a comment with one verdict per item (gone, seen again, not reached, each watch line with what it showed) and `gh issue close`. When items were not reached, open an `Agent test run: <area>` (label `ready-for-agent`, which queues it for the shift) with their `Targets` and `Watch for` lines copied. An agent's cases never close a maintainer's test run: after the last case of an **Agent test run**, close that issue with one verdict line per item, each naming its case. Then `pnpm -s case analyzed <caseId>`.
8. **Report** a table of the issues with one line each and, for a Tutoring one, its layer; then, in one or two lines, which of them look like one cause; then what the run spent: Muse calls and their cost, the ceiling's model or agent. Name further calls worth replaying and let the user decide.

The work is done when every point of the note and every problem you saw in the case is an observation, a **Seen on** line, or named in the report as not worth one, with the reason.

## A Chat's four stages

The **layers** are Model, Context, Prompt, Tools, Map, Flow and Unclear. A tool regression, an off-source answer and a gap in the Chat's flow look alike in a transcript; the stages tell them apart by **evidence**, a check whose result changes with one layer.

1. **Scan.** `pnpm -s case scan <caseId> <earlier chat cases>…` puts the case's numbers beside earlier cases'. A count that moved between app commits (Questions made after a tool step, refused calls, replies that ended on text) points at a regression; the call ids below the table are the turns to flag.
2. **Blind answer.** Write `pnpm -s case cards <caseId>` to a file under `/tmp/` and start a `blind-student` agent on it. Compare its blocks with the tutor's grades in `case show`: a part it marks "not in the sources" points at the map or an off-source Question, "unclear" at how the part was written, and an answer the tutor graded the other way at the grading.
3. **Replays** of the flagged turns, each a `chat-reply` call, in this order, stopping at the first that removes the problem:
   1. The same call three times: `ALLOW_LIVE_AI=1 pnpm replay <caseId> <callId> <callId> <callId> --prompt archived`. A problem in one of three is the model's variance.
   2. A strong model on the same input. When the user named a Gateway model for the run, `--model <id>` on that replay; otherwise save `pnpm -s case call <caseId> <callId> --request` to a file under `/tmp/` and start a `ceiling-tutor` agent on it, at most four per run.
   3. One change at a time to a copy of that request file, sent with `ALLOW_LIVE_AI=1 pnpm replay <caseId> <callId> --request <file> --label <what changed>`: the history cut to the last turns, the instructions, the map data in the tutor context, a tool's schema or description.

   The run spends at most 20 Muse calls ([live-ai.md](../../../docs/agents/live-ai.md)), only on flagged turns: count every call `replay` prints.

4. **Layer line.** Each Tutoring observation names its layer and the evidence: a problem that comes and goes across the three runs, or that the ceiling avoids with nothing else changed, is Model; a cut history is Context; changed instructions are Prompt; changed map data, or slides that do not hold the answer, are Map; a changed tool or a refused call is Tools; a problem no model call can fix, such as what the app offered the Student at that point, is Flow. Unclear when no variant removed the problem or nothing was replayed. A layer seen on one case is a lead, not a cause: the root-cause pass confirms it across cases.
