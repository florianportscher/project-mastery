# The rebuild

The first knowledge map and tutoring were removed on 27 December 2026. A new version follows from the prototype in the maintainer's `~/tutoring-lab-2` (its `PROPOSAL.md`, `PLAN.md`, `FINDINGS.md` and code). This page says what is here to build on and what is already known. Delete it when the rebuild is done.

The prototype's folder also holds course content, which must not reach this repo, and results the maintainer must not hear about while they are its student. Open only its `.md` files at the top level, except `REPORT-spoilers.md`, and its code. Tell the maintainer nothing about the course.

On 29 December 2026 the maintainer decided to build the prototype into the app and to study their real course there, without another round in the prototype.

## What stays

| Part                                  | State                                                                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in, Settings, Courses            | Works.                                                                                                                                                         |
| Materials: upload, sort, delete, open | Works, with files in private Storage.                                                                                                                          |
| Parsing (`features/ingestion`)        | Works: pages to Markdown chunks in a durable workflow. The prototype reads a document as a whole and writes about ten pages per call; compare before choosing. |
| Events (`features/tracking`)          | What a Student did and the code decided. The new tutoring records everything here: task given, answer, verdict, hint, chapter read, step skipped.              |
| AI calls (`lib/ai`, `features/usage`) | Every call has a task, a price, a full record, a daily limit and a limit per Course. The new tutoring adds its tasks here.                                     |

A Student prepares a Course by hand once every Material is read, and plans it with the tutor (`features/tutoring`). Materials added after that are named on the page as not included; step 5 takes them in.

## What the prototype is

A few plain text files per course are the whole memory: the transcribed material, `toc.md` (topics, how they connect, notes on the student), `student.md` (exam, goal, plan), `log.md` (one line per answered task with its next review date) and the chapters. One agent leads the session with five tools: search, read, python, write, check. Code guarantees only what must never depend on a model: each chapter is checked before it is shown, each answer is judged separately, each graded task is logged. Prompts are text files; model and effort are set per step.

Keep that simplicity. The map that was removed had 49 tables and tens of thousands of lines, because the code decided what a model decides better.

## What it has shown

- **One separate check per answer is enough on calculating tasks** (36 of 36 verdicts right), but it rejected right answers where several are defensible, in law and marketing: it held on to the prepared solution. Not solved yet.
- **For chapters only the stronger model's check found serious errors.** The cheap model read the false sentence and saw what ought to be there. About one chapter in four still had a serious error afterwards. A rule that an example suggests but that is false in general passes every check.
- **The table of contents is only as good as its input.** With a detailed outline (smallest headings, points per part, stated weights) the same model made no serious error, with a coarse one five. On a real course of 658 pages the first version in the app made 190 topics, gave a topic the points of a whole exam task for one of its questions, and lost what it merged. So a lecture is mapped as a whole with a most number of topics, a merged topic gets a new text, and every single question goes to the one topic it tests. The second version made 83 topics, which were still not good. Two causes are known. The blocks of pages reached the model in random order; that is fixed, and a Course prepared before needs a new preparation. And agenda slides are listed as information, which no later step gets, so the split that a lecture prints is never used; that is open. (`outline` on four invented slides drops the agenda altogether, for $0.0005: a cheap way to try a fix.) The second version also trusted the model with three things that code or the next call can settle: a merge that is too large or that pulls an introduction behind its look back is now undone in code, and the call that makes topics for missing chapters also gets the questions next to them, because those had landed in overview topics.
- **Repairs and late sentences are where errors enter:** what is rewritten after the check needs a check too.
- **Judge all attempts at a task together,** or a repaired answer can never become right.
- **Feedback gives the solution away unless told how not to:** quote the wrong step, say what is right, leave the repair to the student.
- **Caching carries the cost.** About 85% of the tutor's input came from the cache, because a running conversation is only appended to.

From the maintainer's first session: show a cutout of a figure, not the whole page; keep the chapter in view after a question; more drawings where they help, less text; say why a topic matters and what it connects to.

## Open decisions for the maintainer

1. Whether students may upload their lecturers' slides to an outside provider, and how photos and learning data are protected, before the first real user.

## Decided by the maintainer (29 December 2026)

- A Course may cost $5 (`AI_COURSE_LIMIT_USD`).
- Every call uses `meta/muse-ember-1.1`, and the app knows no other model. So chapters are checked by the same model that wrote them, although only a stronger one found their serious errors in the prototype.
- The memory of a Course stays plain text, one row per file (`course_files`). Only answered tasks get a table, so that due reviews and statistics are easy.
- No old exam is locked by itself. The tutor asks in the briefing which one is worth most as a rehearsal at the end; the Student can keep one, several or none.
- A developer flag per user opens a view of everything underneath, readable for a human: what went into a model, what came out, what happened before what, what is stored, what it cost. It shows only that user's own data, and covers solutions and the locked old exam until they are uncovered.
- Prompts, models and efforts change often, so switching them must be quick.

## Order

One session and one pull request each, or a few small ones.

1. **Developer view** (`features/developer`). **Built.** Runs, AI calls, events, both costs, and for the own account another prompt, model or effort per task from the next call on (`ai_task_settings`, applied in `meteredStream`). "Clear data" takes a course back to an earlier step (`clear_course_data`): a later step that stores something of its own adds it there. Every new task of the tutoring shows up by itself; its answers are covered as a whole until its own open labels are in `OPEN_LABELS`, a new kind of run needs its name (`RUN_TITLES`), and the task's defaults go into `task-defaults.ts`. The types demand its explanation (`task-texts.ts`); its place in a run's steps goes into that run's story (`preparation-story.ts`, `parse-story.ts`), and the story's test fails while a call has no step. Sessions and topics have no story yet, only the explanation of each call.
2. **Daily backup of staging** (`tools/staging-backup`, [ADR 0035](adr/0035-daily-backup-of-staging.md)). **Built.** A timer copies it to the maintainer's VM every day, never to GitHub, and `restore` puts a backup back.
3. **One topic from start to end** on the real course. Ugly is fine. Three pull requests, then a small one for photos of handwriting:
   1. Preparation and briefing. **Built.** A press on "Prepare" makes `outline.json` (what the Materials hold) and `toc.md` (the topics); the briefing makes `plan.json`, which the Student confirms. A topic without a lecture section is known only from tasks, mostly because its lecture is still to come. The answers about the Materials are kept, so preparing again after a new one asks only for the new pages. `plan.json` names the Materials kept for the end: no later step may give their tasks to a model or show them.
   2. First try and chapter. **Built.** One session per topic (`sessions`, kind `topic`) with one workflow (`learn-topic.ts`) for everything the tutor does there; the page polls. The task is solved by another call before it is given, and the answer is judged by a third, which also writes the feedback without the solution. Where an exercise or its solution sits on a page with a figure, these three calls get the page as a picture, and the figure a task needs is shown under it, never from a page that prints a solution. A right answer finishes the topic. Otherwise the chapter is written from what went wrong: choose passages, find a case, plan and calculate with Python ([ADR 0036](adr/0036-python-in-a-closed-process.md)), write, read as the Student, write again, check the facts, correct, check again; what stays in doubt is marked. The Student marks a passage as unclear, wrong or too long, and it is rewritten or defended. Tasks and answers are in `tasks`, chapters in `course_files` under `chapters/`. Not taken from the prototype: matplotlib drawings, looking at the finished drawings as pictures, a second look at an answer.
   3. Explaining from memory, and new tasks with feedback. A topic is finished after one task solved without help. Until then a chapter that was read counts as done when the next topic is chosen (`nextTopic`).
4. **Reviews, practice, the old exam and the calculated plan.** They never ran with real replies in the prototype.
5. New slides added to a course that is in use, a course that doesn't calculate, and one with slides only.

## On the shelf

Working parts that nothing uses now are in the tag [`before-rebuild-2026-12-27`](https://github.com/florianportscher/project-mastery/tree/before-rebuild-2026-12-27); take one from there before you write it again (`git show before-rebuild-2026-12-27:<path>`):

- the pane that opens a cited page beside the text (`source-pane`); a chapter opens it in a dialog
- streaming replies with stop, retry and error messages (`features/brief/server/handler.ts`), and the chat components in `components/ai-elements`
- metered calls that return text or objects without streaming, and the 80% notice of the Daily limit (`features/usage`)
- dictation (`features/dictation`)
- days in the Student's time zone (`lib/time-zone*`)
- the graph with React Flow and ELK
- the waiting and error states, and the page frame with a footer or a full canvas (`components/`)
- `agent up --standalone`
