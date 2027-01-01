# Muse Ember 1.1

How `meta/muse-ember-1.1`, the app's only model, behaves. Read it before you write a prompt or plan a real call: it says what to expect, so that a call is spent only on what nobody knows yet. It can't tell you whether _your_ prompt works. That takes one real call ([environment.md](../environment.md#real-model-calls)).

**Adding to it.** Only what surprised you or fills a gap under [Not known](#not-known), never that something worked as expected. One line with what it did, how often (3 of 5), the task or effort, and what to do about it. Correct or replace a line that no longer holds instead of adding a second one, and keep the file under 1,500 words. No course content, and nothing about a real Student. A new model gets a file of its own.

**Sources.** The tutoring lab of 27 and 28 December 2026 (about 1,200 calls with 1.1, judged by stronger models), and this app since then. _(1.0)_ marks what was measured only with the version before. Without a number, read a line as a tendency.

## In one sentence

It handles what stands in front of it correctly and quickly, but doesn't look behind it: it judges the answer and not the thinking, answers the literal question and not the reason for it, and fills gaps instead of naming them.

| Job                                           | Expect                                       |
| --------------------------------------------- | -------------------------------------------- |
| Copying pages with text and formulas          | Very good                                    |
| Finding passages in the material              | Very good                                    |
| Judging an answer with one right solution     | Very good (36 of 36)                         |
| Calculating with Python                       | Reliable                                     |
| Calling tools in the right form               | Reliable (285 of 285)                        |
| Judging where several answers can be defended | Too strict                                   |
| Sorting and merging many things               | Differs from run to run                      |
| Writing for a reader                          | Good with a worked-out plan and a model text |
| Saying why a student is wrong, unless asked   | Weak                                         |
| Helping without giving the solution away      | Weak, unless told exactly what to leave out  |
| Finding errors in its own kind of text        | Poor (2 of 8 serious ones)                   |

## Results that differ from run to run

One call proves little here, so ask three times (`--times 3`).

- **Joining topics:** the same 312 drafts became 72 topics once and 190 another time at `high`, and 214 at `medium`. Given a most number, it kept to it (80 allowed: 80, then 75 and 83 after the join).
- **Where a lecture is cut** (`cut_topics`): the same page with two sections became two topics once and one topic another time. Titles and which question belongs where stayed the same in substance.
- **A wish of the Student** ("split them", "page 4 is a topic of its own") was followed to the letter in the one call made, and the topic it didn't mean came back word for word.
- **What it reasons** varies as much: 17,200 tokens and over 23,400 for the same join. A cap that fits one run can cut off the next.

## Reading and listing

- **Pages:** no error in about 565 formulas at `low`. Brackets, grids and crossing points of plots get lost. Boxes around figures: 31 of 32 found, but they cut labels, so add 3% of the page on each side _(1.0)_.
- **Two jobs in one call cost quality** when it copies: copying and listing contents worked only separately. Ordering lectures went well.
- **What topics build on** (`join_parts`): asked only for the topics, it built 50 of 56 on an overview, against the prompt. Asked for the shared term, it matched equal words with other meanings. Asked what the later topic does with it, none led to that overview (3 of 3), but the introduction of one chapter still got links once, and a link that only a calculation shows was missing once.
- **It confuses two numberings** (2 of 8); none of 6 since the field names one.
- **Solutions in another file** found their question 40 of 40 times when it answered with numbers (`match_solutions`), with "none" as an allowed answer.
- **"Leave nothing out" makes it explain:** 1,300 characters on average with formulas, where one sentence was wanted. Say what a field must not hold, and give a length.
- **Choosing passages** from a list with `open` and `search` takes 3 to 5 rounds and finds nearly all that a stronger model marked. Many similar slides make it take too much.

## Judging and tutoring

- **It holds on to the prepared solution.** Where several results can be defended (law, marketing) it rejected 2 of 4 right answers.
- **Asked whether an exercise is like an exam's, it says yes** (about 60 of 66), because every exam has small questions too. Asked first for the minutes of work (`grade_exercises`), it told quick checks from calculations.
- **It sees more than it says.** Its reasoning found how a mistake had come about, and its verdict said "slip". Ask for the cause in a field of its own.
- **An explanation in spoken words** (`check_explanation`, 3 calls on invented German): it found the one false belief in otherwise right sentences, quoted it and asked back without giving the answer, passed everyday words without a formula, and held no misheard term against the student.
- **It gives the way away:** 8 of 8 replies held the correction; told to quote the wrong step and stop there, 0 of 4. A solution in its input finds its way out, and a ban doesn't hold it back.
- **It answers the words and misses the purpose,** hurries to the next task, and skips steps that stand only in its instructions. What must happen belongs in code.
- **Its notes are smoother than what happened:** 3 of 7 were right and complete.
- **It plans without calculating** whether the time is enough.
- **Told in the prompt to keep topics in depth for an announced kind of question,** it did in 1 of 3 plans, and its summary named it while the same plan cut the topic. With a field for it at the start of the tool (`new_in_exam`), 6 of 6 plans named it and kept what they listed. Which topics it lists differs, because it sees only their titles.

## Writing

- **It writes down what it is given, in that order and those words.** Words of the instructions show up in the text. It also does what an example does and not what the rule beside it says: shown a plan and a chapter with the same sentences, it copied 56% of its plan. Show a pair in which the wording differs.
- **A pair of input and good result, from another subject, beats rules:** 1 to 1.5 grades better to read with fewer rules.
- **Say what to leave out, not how short to be.** Told to be short, it clips sentences. A limit meant for the chapter also shortened the plan, whose keywords the writer then copied.
- **It builds on what comes first and biggest in its input.** With the student's mistake and one example at the start of the chain, 1 of 14 slides was taught. Asked to list first what every passage teaches and where it goes, it covered 13 and named the last as left out.
- **Told not to use the exercise's story, it fell back to "group B" and "event A"** as an example. Asked for people and things one can picture, it took 1,000 e-mails.
- **"The whole topic" made it an examiner:** as listener it then asked for one term after the other. "It is no list" stopped that (2 calls each).
- **It explains again what the student said they know** (1 chapter, a whole section), although every call was told.
- **It hardly draws** if a drawing is only allowed (2 in 16 drafts).
- **From an example it overgeneralises,** and the hardest step gets the least room.
- **Repairs are mostly right** (16 of 16 without a false fact), but it copies the proposed correction word for word.

## Checking

- **It reads what ought to be there,** so it misses false sentences in chapters. Asking it to check its own text changes nothing, and its last look at repairs objected once in 63.
- **A check that may return an empty list returns one** _(1.0)_. Made to work out each claim before the verdict, it found real errors.
- **As a test reader it is useful when it has to do something:** solve a task with the text and quote what helped.

## Calling it

- **Price** per million tokens: $0.07 in, $0.002 cached, $0.35 out. Most of the cost is output, and 45 to 70% of that is reasoning.
- **What a call costs:** a tutor's reply $0.0005, a list of 20 pages $0.002, one draft of a chapter $0.004, the join of a large course $0.009. A chapter from its passages to the reader's report is 8 calls, $0.012 and about 75 s; the check of its facts would add half of that again. A preparation of 658 pages: $0.15 to $0.18.
- **Effort:** `minimal` to `max`, and it can't be switched off _(1.0)_. Without one it uses the highest, so set it in every call. Nobody has compared efforts for the tutor.
- **Reasoning counts against `maxOutputTokens`** and grows with the input. It comes back encrypted, with about 4% of it readable (38 calls), so its text says nothing about its cost; the count is in `usage.outputTokenDetails.reasoningTokens`.
- **Speed:** a tutor's reply 2 s, a chapter 18 s, 14,300 tokens 27 s _(1.0)_.
- **Caching** starts with the second call that has the same beginning _(1.0)_. In long conversations 80 to 90% of the input came from the cache, so never change the beginning.
- **Output schemas are strict:** every property in `required`, so `.nullable()` instead of `.optional()` or `.default()`. The mock checks this (`src/lib/ai/strict-schema.ts`) _(1.0)_.
- **Tool choice** is only `"auto"` _(1.0)_: `"none"` gets a 400, and with `activeTools: []` it still calls the tool.
- **Text before a tool call:** it often stops without the call (5 of 12) _(1.0)_. With the text as a field of the call: none of 29.
- **Provider:** only `meta`, with zero retention and no training on prompts. The free credit answers 403. No rate limit met on bought credit.

## Reported by others

From a few users on programming, not seen here: it announces tool calls without making them (cap the output), says "I verified this" without having done it, and admits less often than 1.0 that it doesn't know (offer "not in the course" as an answer).

## Not known

Answer one of these when a call for your task can do it on the way.

- Does more effort make a better tutor?
- Does asking for the cause of a mistake in a call of its own find it?
- How does it behave after more than 30 requests, and over several sessions?
- Bad scans, handwriting, and PDFs instead of page images.
