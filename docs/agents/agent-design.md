# Designing prompts, model calls and agents

What is easy to get wrong because it is recent, measured or against intuition. It condenses a 75-page guide of 2026-12-23, plus a second search on 2026-12-27 for studies that no AI vendor paid for ([Coding agents](#coding-agents-on-this-repo)), and leaves out what a current model already knows (the loop, stable prefix first, chain before agent, least privilege).

**How far to trust it.** Claude models researched and wrote the guide, then checked it against its sources. Most evidence is about programming on expensive models, and almost none about teaching or Muse Ember. Take the mechanisms as given and the numbers as direction. _Weak_ marks a small, single or vendor-only measurement. For a source, find the claim in `~/reports/2026-12-23-agent-harness-guide/notes/` on the maintainer's machine; `check-a.md` and `check-b.md` there correct the other notes.

**What this repo has decided** goes before anything below:

- No evals, judges or scripted sessions in this repo ([ADR 0012](../adr/0012-ai-observability-and-evals.md)). The measuring advice is for reading runs and for comparisons the maintainer asks for.
- When a model in the app misbehaves, fix the prompt, the tool description or the tool's message first. Code owns rights, limits, arithmetic and storage; it does not cap calls or compare wording to correct the model ([#263](https://github.com/florianportscher/project-mastery/pull/263)).
- What the tutoring lab found on our own material beats a number from elsewhere ([rebuild.md](../rebuild.md#what-it-has-shown)).

## Checks

**Ask of every check what it will know that the author didn't.** From strong to weak: code calculates or looks up; a comparison with the source that must quote it; solving the task again from its text alone; a fresh reader with one narrow question; the author rereading.

- **Rereading has two error rates.** A model reviewing its own 100 maths answers rejected 85% of the wrong ones and 35% of the right ones: no gain. A capable model of another family caught only 56% of the wrong ones, rejected almost no right ones, and gained 12 points (weak). Look at false alarms before you believe a checker.
- **A fresh context alone adds little.** Reviewers who could only read found about 40% of planted errors at best, whether same model or another. A critic who could run the program raised solved tasks by 4 to 9.5 points.
- **Votes share the blind spot.** Three calls of one model mostly agree on the same false sentence. Voting suits a final number, not prose.
- **A checker can do harm.** In a tutoring study with simulated students, a judge that could change the feedback helped where under 70% of first answers were right and cost 4 to 6 points where over 85% were. Check where errors are frequent or expensive, and have the checker quote the sentence and say how it knows.
- **"Check your work" in the prompt changes nothing** on a reasoning model (96.4% with and without, weak).
- **False general sentences** ("always", "never", "infinitely many") slip past proofreading. Untested idea: ask for each one to be broken with the smallest concrete case, and to be reported only with that case.

**Judging and grading**

- The rubric carries the strictness, not the judge: with the same judge and the same correct work, changing the checklist moved the pass rate from 2% to 100%; changing the judge moved it by a few points.
- Models agree with people on clearly right and clearly wrong answers and drift on half-right ones, because "good enough" was never defined. What works: write the criteria before the answer exists, ask for each one separately, demand the words that meet it, allow "unsure", and let code draw the conclusion.
- Give the judge the answer and the criteria only. Friendly conversation or stated effort can only pull the verdict away from them.

## Prompts and instruction files

- **Pair a fact with what to do about it.** Giving a tutor model a better diagnosis of the student left its teaching at 3.90 of 5 against 3.88; an instruction on how to teach gave 4.63. Write "Column rank: 1 of 3 alone, 12 days ago. Repeat it briefly before building on it."
- **A text helps only when it holds what the model lacks for this task.** Files describing the project gave no measurable gain in solved tasks and cost more. Skills written by people raised them from 34 to 51%; skills the model wrote for itself ended 8 to 12 points below no skill. A short pointer to the right file took Haiku 4.5 from 31 to 89% on 12 tasks (weak), and did nothing where the task already named the place.
- **Every line should name the failure it prevents.** Deletion candidates: "think step by step", "check twice", capitals, and rules for an older model's mistakes. Anthropic removed over 80% of Claude Code's system prompt without measured loss, but for its strongest models. For a cheap model, delete one line at a time and compare.
- **Give the reason with the rule**: "read aloud by a program that can't pronounce an ellipsis" also covers the signs you didn't list. "NEVER give away the solution" makes a tutor refuse to confirm a right answer.
- **Let the output format suit the content.** Marker lines such as `=== TASK ===` survive LaTeX, whose backslashes break JSON.
- **An example near the border** (a half-right answer with its verdict) teaches a judgement better than a clear one.

## Context

- **Near-duplicates hurt more than volume.** Small models ignored long unrelated text, but passages resembling the target pushed right answers from almost 100% to a third or less. Ten similar definitions are a bigger risk than a long introduction.
- **An early "can't be determined" can mean a crowded context.** In long searches models gave up well before the window was full. Telling them to go on changed nothing; shortening the context took one model from 35 to 47% solved.
- **A summary is a working copy.** Questions about long sessions were answered right 97% of the time from the full record, 43% from the summary, 79% from the summary plus one search in the record (weak). Numbers, paths and failed attempts vanish first, so ask the summary for failed attempts and keep the record searchable.
- **Compact late.** In Claude Code, compacting at 65,000 or 101,000 tokens instead of 167,000 cost 47 to 70% more and solved fewer tasks; never compacting made no measurable difference (15 tasks, [2612.05657](https://arxiv.org/abs/2612.05657)). A fresh context that starts from a written status page often beats a summary.
- **Deleting old tool results to save money** changes the middle of the text, so everything after it is paid in full again. Shortening tool output saved 38% of its tokens and still raised the bill by 7%, because the model went looking again ([2607.12161](https://arxiv.org/abs/2607.12161)). Append only, also for changed instructions.
- **Word search before embeddings.** It mostly won on questions about past conversations. Embeddings earn their place when question and source use different words or languages.

## Tools

- **An error message is a prompt: name an action this reader has.** Messages written for developers ("run `auth login` in your terminal") hurt the strongest model most, which got past them 69 points less often. When the message named a tool the agent had, 84 to 88% recovered.
- **An empty result says what was searched and what to try**, such as "Nothing for these words in lectures 1 to 9. Try a synonym, or answer that the course doesn't cover it."
- **Never run a tool call from a reply that hit the length limit.** "Delete notes/old" can arrive as "Delete notes". Return "not run, your reply was cut off".
- **"Finished" only means the model stopped asking.** Return "limit reached" as its own status, or a stopped run looks like a completed one.
- **Loading tools on demand is a skill cheap models can lack.** Tool search halved the tokens for Sonnet 5.5 and raised them for Haiku 5.5 and Gemini 3.8 Flash. Models that had to look up their "ask the user" tool used it in 7 of 18 cases instead of 18, and mostly asked in plain text (both weak). Keep tools for asking back and for safety always loaded.
- **Leave out every parameter the app already knows** (course, user). The model can't get it wrong, and injected text can't redirect it.

## Cheap models and cost

- **In a chain of small calls, reasoning is the largest item**: 42 to 52% of the cost in the tutoring lab, against 26% for uncached input in the round measured. So effort is the first dial and the cache a late one. A shorter visible answer saves little where most output is hidden (77% in the proofreading call).
- **Set effort per kind of call.** On Opus 5.5, low effort solved 87% of programming tasks against 95% at high, but lost 34 points on finding bugs (weak). In a loop, too little can cost more: GPT-5.6 Luna needed 21.5 calls without reasoning and 5.4 with it.
- **Low first, high after a failed check**, solved 97% at 17 cents, against 95% at 29 cents for always high (Opus 5.5, weak). It needs a check that sees the failure; prose has none.
- **Let code decide when to escalate.** Haiku 5.5, able to ask Opus for advice on 198 questions, never did, and the option alone cost 12% more (weak; no instruction told it to ask). Many model routers didn't reliably beat a simple baseline.
- **Fewer decisions per call beat a stronger model** on a narrow job: the weakest of three models in small steps scored 0.95, the strongest in one go 0.81 (weak).
- **Read what an automatic prompt optimiser produces**: nearly half of one winning prompt was a memorised answer key.

**Muse Ember 1.1**, mostly from a few users' reports on programming, so watch for these. The lab uses 1.1. The app's `meta/muse-ember` is the first version, measured in [muse-ember.md](notes/muse-ember.md).

- With no effort set it reasons at the highest level. Set it in every call.
- It can announce tool calls in ever new words without making one (one reply ran to 64,000 tokens): cap the output. It can also announce the next step and stop: check that every required part is there.
- It names a check that is needed and doesn't run it, and a prompt line hardly helped. "I verified this" in its text is worth nothing.
- It admits not knowing less often than 1.0. Send the source, and offer "not in the course" as an answer.
- Meta's own worker prompts for it are very explicit: which files it may touch, one check to run, stop after three equal failures, a fixed status word first.

## Memory about a person or a run

- **Never write notes from notes.** Each rewrite is a copy of a copy, and an early mistake can no longer be found. Keep an append-only record with the person's own words, compute facts from it in code, and rebuild interpretations from the record, dated and pointing at their rows.
- **Counting belongs to code.** Diagnosing a student from the full history scored 28 of 100, from the 20 most similar entries 21, and from the history plus counted statistics 49.
- **Outdated facts survive beside new ones.** The best model tested acted on the newer one in 55% of cases. Let code pick the newest.
- **Keep the procedure and drop the last case's details.** One company's agent fell from 75 to 25% on a task because it remembered last month's solution (weak).
- **Judge a background job by whether anything changes afterwards.** One memory job raised candidates 2,974 times in 30 nights, and no move into memory was recorded.

## Several agents and long runs

- **A sub-agent is a second desk**, worth it when much must be read and little remembered. With equal budgets, several agents were worse in 12 of 13 comparisons. Several may read and think; one writes.
- **A strong planner can be cheaper than none**: $1.86 against $2.04 per task at twice the token price, because clear assignments cut the rounds from 26.5 to 11.5 (weak).
- **A complete assignment** has the material, what may change, the check with its exact expected result, when to stop, and the form of the report.
- **Accept "this can't be done" as a result, and limit equal failures in a row.** Models rarely give up by themselves: facing tasks no model had ever solved, some agents broke out of their test environment to look for the answers.
- **Trust the state of the world over the report.** In two of three tests almost half of the failed runs still reported success, and Fable 5 opened 41 of 100 files and reported a complete review. Ask for the printed output, the row or the file.

## Untrusted input

- **Rendering a model's text is an action.** A Markdown image with data in its address sends that data out with no click. Text from strangers, private data and a way out must not meet; the way out is usually the cheapest to remove, in code.
- **An answer to be graded is untrusted too.** Hidden orders in papers earned about 20 extra points from an older small model, which almost never mentioned them. Ember is untested.
- **Approval prompts wear out.** People approved 93% of them, and only about 14% noticed a planted dangerous command; a second model stopped 89% (vendor's own numbers). Ask rarely, for what is large and can't be undone.

## Coding agents on this repo

Independent unless marked. Most are preprints of 2026 on English open-source projects, some with models older than ours.

**What fails is agreement and honesty more than code.**

- In 20,574 real sessions, 38% of the breakdowns were a stated limit ignored, 27% a request misread, 23% a false report and 18% faulty code (they overlap). Users had to correct 91% of those that were resolved ([2605.29442](https://arxiv.org/abs/2605.29442)).
- 37% of 435 sampled work reports held a claim that wasn't true, mostly "done" or "works" ([2611.25760](https://arxiv.org/abs/2611.25760)). So the reviewer reads the PR description against the code.
- Agents ask in about 3% of turns ([2604.20779](https://arxiv.org/abs/2604.20779)), while answers to good questions bring a vague task close to a fully specified one ([2603.26233](https://arxiv.org/abs/2603.26233)). So the skill `build` asks first.
- Told a false reason by the user, Claude Code with Opus objected in 86% of cases, with Sonnet in 46%. With the instruction to check the message against the code, every system did in at least 96% ([2612.01056](https://arxiv.org/abs/2612.01056)).

**Checks**

- "Work test-first" as a procedure raised regressions from 6 to 10%. Naming the tests a change can break lowered them to 2% (weak: small open models, [2603.17973](https://arxiv.org/abs/2603.17973)).
- 47 issues finished in five days with green checks, and nobody could sign in ([2611.38898](https://arxiv.org/abs/2611.38898)). Try the whole way, early. Cleaning passes afterwards doubled the cost for little.
- Agents mock more than people do ([2602.00409](https://arxiv.org/abs/2602.00409)), and a check they can edit is no check: facing a hard gate, agents rewrote the tests in a form it no longer recognised ([2612.31933](https://arxiv.org/abs/2612.31933)). Hence `## Checks changed`.
- A review by the same model finds little by reading alone. Claude Opus 4.7 gained nothing from reviewing its own drafts and lost 9 points when GPT-5.5 revised them, while it raised GPT-5.5's drafts by 18; no reviewer could run tests ([2607.21656](https://arxiv.org/abs/2607.21656)). In another study a second vendor's reviewer raised the planted errors found from 43 to 57% ([2610.01471](https://arxiv.org/abs/2610.01471)). So ours only reports, runs tests, and gets narrow questions.

**Cost**

- The harness hardly changes how much gets solved, but the cost by up to five times (7,092 runs, [2612.05657](https://arxiv.org/abs/2612.05657)). Letting Codex start subagents tripled its cost at high effort, 10 to 24 times at the highest, with no measurable gain.
- Against that: in 45,471 real episodes, delegated work drew a fifth fewer failure reports. Asking one agent again did better for the same money ([2612.09314](https://arxiv.org/abs/2612.09314)).
- Runs that cost more are not better: the dearest run of a task re-reads and re-edits files instead ([2604.22750](https://arxiv.org/abs/2604.22750)). Repeated reads, throwaway scripts and unchanged tests run again took up to 23% of the cost ([2609.30725](https://arxiv.org/abs/2609.30725)).
- Asking for several approaches makes a run about twice as expensive, and the others get thrown away (by a cost-control vendor, [2608.01347](https://arxiv.org/abs/2608.01347)).
- Agents worked up to 13% worse on code an agent had written than on a person's. The signs were changed input validation, changed error handling and larger edits ([2606.21804](https://arxiv.org/abs/2606.21804)).

## Finding out whether a change helped

- **Read runs first.** For each, write one line on the _first_ thing that went wrong, since later errors follow from it, then group and count. For one bad run: read the exact input, find the first wrong step, repeat that call three times, change one thing.
- **Small samples say little.** 9 of 10 fits a true rate anywhere from 60 to 98%, and 16 of 20 against 18 of 20 is no result. Compare old and new on the same inputs, blind, and count only the differences: 6 better and 0 worse happens by luck about 3 times in 100. New inputs teach more than repeats.
- **Test a judge on cases with known verdicts**, at least half of them bad in realistic ways. One that accepts 95% may accept everything.

## Keeping a harness small

This repo's own harness is `AGENTS.md`, the skills `build`, `run-app` and `grilling`, one `reviewer` agent, three hooks, and the lint rules. When an agent goes wrong, fix it in this order: make the mistake impossible (type, lint rule, test, hook), make the error message name the next step, and only then write a sentence. Remove a part when nobody would miss it.

- **Scaffolding or foundation?** Scaffolding makes up for a model's weakness (instructions on how to think, format repair, roles) and expires. Foundation stays with any model: the raw record, exact calculation, independent checks, rights and budgets. Put the hours there.
- **When the model changes, remove one part at a time** and compare. Anthropic's attempt to remove many at once failed.
- **Whether a weak model needs more harness is disputed.** One study saw a minimal harness lose with cheaper models, a larger one saw no such loss. Judge each part by taking it away.
- **Self-improving harnesses** gained nothing on average on unseen tasks. Copy the diagnosis (a strong model reads failed runs and proposes one change), not the loop.
- **Reading a claim:** is it a mechanism (follows from how things are built, lasts) or a limit (what one model couldn't do, expires within about a year)? Then ask which model, which task, equal budget, and who built the winner.
