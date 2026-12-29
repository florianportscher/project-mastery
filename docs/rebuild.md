# The rebuild

The first knowledge map and tutoring were removed on 27 December 2026. A new version follows from the prototype in the maintainer's `~/tutoring-lab-2` (its `PROPOSAL.md`, `PLAN.md`, `FINDINGS.md` and code). This page says what is here to build on and what is already known. Delete it when the rebuild is done.

The prototype's folder also holds course content, which must not reach this repo, and results the maintainer must not hear about while they are its student. Open only its `.md` files at the top level, except `REPORT-spoilers.md`, and its code. Tell the maintainer nothing about the course.

On 29 December 2026 the maintainer decided to build the prototype into the app and to study their real course there, without another round in the prototype.

## What stays

| Part                                       | State                                                                                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in, Settings, Courses                 | Works.                                                                                                                                                         |
| Materials: upload, sort, delete, open      | Works, with files in private Storage.                                                                                                                          |
| Parsing (`features/ingestion`)             | Works: pages to Markdown chunks in a durable workflow. The prototype reads a document as a whole and writes about ten pages per call; compare before choosing. |
| Events (`features/tracking`)               | What a Student did and the code decided. The new tutoring records everything here: task given, answer, verdict, hint, chapter read, step skipped.              |
| AI calls (`lib/ai`, `features/usage`)      | Every call has a task, a price, a full record, a daily limit and a limit per Course. The new tutoring adds its tasks here.                                     |
| Backup of staging (`tools/staging-backup`) | Step 2 of the order below, built: every day to the maintainer's VM, with a tested restore.                                                                     |

After opening a Course the Student sees its Materials and nothing else yet. Nothing marks a Course as fully parsed: a step that needs all Materials has to define that, and what happens when slides are added later.

## What the prototype is

A few plain text files per course are the whole memory: the transcribed material, `toc.md` (topics, how they connect, notes on the student), `student.md` (exam, goal, plan), `log.md` (one line per answered task with its next review date) and the chapters. One agent leads the session with five tools: search, read, python, write, check. Code guarantees only what must never depend on a model: each chapter is checked before it is shown, each answer is judged separately, each graded task is logged. Prompts are text files; model and effort are set per step.

Keep that simplicity. The map that was removed had 49 tables and tens of thousands of lines, because the code decided what a model decides better.

## What it has shown

- **One separate check per answer is enough on calculating tasks** (36 of 36 verdicts right), but it rejected right answers where several are defensible, in law and marketing: it held on to the prepared solution. Not solved yet.
- **For chapters only the stronger model's check found serious errors.** The cheap model read the false sentence and saw what ought to be there. About one chapter in four still had a serious error afterwards. A rule that an example suggests but that is false in general passes every check.
- **The table of contents is only as good as its input.** With a detailed outline (smallest headings, points per part, stated weights) the same model made no serious error, with a coarse one five. As built it doesn't scale to 800 pages.
- **Repairs and late sentences are where errors enter:** what is rewritten after the check needs a check too.
- **Judge all attempts at a task together,** or a repaired answer can never become right.
- **Feedback gives the solution away unless told how not to:** quote the wrong step, say what is right, leave the repair to the student.
- **Caching carries the cost.** About 85% of the tutor's input came from the cache, because a running conversation is only appended to.

From the maintainer's first session: show a cutout of a figure, not the whole page; keep the chapter in view after a question; more drawings where they help, less text; say why a topic matters and what it connects to.

## Open decisions for the maintainer

1. Files or tables: does the text-file memory move into the database as it is, one row per file, or does the log become a table? A table makes due reviews and later statistics easy.
2. Whether students may upload their lecturers' slides to an outside provider, and how photos and learning data are protected, before the first real user.

## Decided by the maintainer (29 December 2026)

- A Course may cost $5 (`AI_COURSE_LIMIT_USD`).
- The checks by GPT-6.2 Sol get a switch per user. The maintainer studies with them off and accepts the risk; real users get them.
- A developer flag per user opens a view of everything underneath, readable for a human: what went into a model, what came out, what happened before what, what is stored, what it cost. It shows only that user's own data, and covers solutions and the locked old exam until they are uncovered.
- Prompts, models and efforts change often, so switching them must be quick.

## Order

One session and one pull request each, or a few small ones.

1. **Developer view** (`features/developer`). **Built.** Runs, AI calls, events, both costs, and for the own account another prompt, model or effort per task from the next call on (`ai_task_settings`, applied in `meteredStream`). Every new task of the tutoring shows up by itself; its answers are covered as a whole until its own open labels are in `OPEN_LABELS`, a new kind of run needs its name, and the task's defaults go into `task-defaults.ts`.
2. **Daily backup of staging** to the maintainer's machine, never to GitHub: this repo's artifacts are public. It must exist before their real course is uploaded, because staging gets the migrations of open pull requests.
3. **One topic from start to end** on the real course: preparation, briefing, first try, chapter, explaining from memory, tasks with feedback, and a quick "unclear", "wrong" or "too long" with a note. Ugly is fine. The prototype runs a model's Python in Docker, which Vercel cannot do: find the replacement first, and ask if it costs money.
4. **Reviews, practice, the old exam and the calculated plan.** They never ran with real replies in the prototype.
5. New slides added to a course that is in use, a course that doesn't calculate, and one with slides only.

Switching a task to `meta/muse-ember-1.1` needs more than the id: set an effort in every call (it otherwise reasons at its highest), cap the output, and note that the free credit answered 403 for it.

## On the shelf

Working parts that nothing uses now are in the tag [`before-rebuild-2026-12-27`](https://github.com/florianportscher/project-mastery/tree/before-rebuild-2026-12-27); take one from there before you write it again (`git show before-rebuild-2026-12-27:<path>`):

- cutouts of figures from a PDF (`pdf-picture*`) and the pane that opens a cited page (`source-pane`)
- streaming replies with stop, retry and error messages (`features/brief/server/handler.ts`), and the chat components in `components/ai-elements`
- metered calls that return text or objects without streaming, and the 80% notice of the Daily limit (`features/usage`)
- dictation (`features/dictation`)
- days in the Student's time zone (`lib/time-zone*`)
- the sandboxed math runner, and the graph with React Flow and ELK
- the waiting and error states, and the page frame with a footer or a full canvas (`components/`)
- `agent up --standalone`
