# Tutoring: technical design

How the [tutoring blueprint](tutoring-blueprint.md) becomes a system: what code decides, what the AI is asked to do, what is stored, and how the parts connect. The blueprint says how tutoring behaves and why, and this document doesn't repeat the reasons.

It is meant to be reviewed as a whole. The specs are written from it afterwards, and exact columns, prompts and screen layouts belong there. Nothing here is built, and the old tutoring was not used as a model. Every number is a first guess.

## The whole system

```mermaid
flowchart TD
  M["Materials"] --> K["Knowledge map<br/>KCs, Prerequisites, Exercises, old exams"]
  K --> P["Plan (code)<br/>Priority and order"]
  B["Brief<br/>exam date, goal, similarity"] --> P
  P --> Q["Quick questions"]
  Q --> W["Write the chapter (AI)<br/>one check, one fix"]
  W --> R["1. Read"]
  R -->|"question"| I["Improve the spot (AI)"]
  I --> R
  R --> C["2. Connect<br/>optional, one graph per Course"]
  R --> S["3. Solve"]
  C --> S
  T["Real Exercises,<br/>else tasks by the AI"] --> S
  S --> F["Feedback (AI)<br/>one verdict per KC"]
  F --> L["Levels and dates (code)"]
  L --> P
  F -.->|"wrong"| I
```

Three rules hold everywhere:

1. **Code decides, the AI writes and judges.** Order, levels, dates and what counts come from fixed rules.
2. **One AI call does one job.** There is no conversation, and no AI that picks its own next step. A chapter is free text. Only where code has to read the answer, such as a verdict, does the AI fill in a form.
3. **Only what was written and what the Student did is stored.** Priority, levels, dates and the next step are calculated from that each time, so they are never out of date.

| Word         | Meaning                                                                              |
| ------------ | ------------------------------------------------------------------------------------ |
| **KC**       | One thing to master, from the Knowledge map                                          |
| **Exercise** | A task printed in the Materials, on an exercise sheet or in an old exam              |
| **Task**     | What the Student solves here: an Exercise as printed, or a new one written by the AI |
| **Verdict**  | How one KC went in one answer: right, slip, with help, wrong or open                 |

## First: what the map and the Brief don't know yet

**The map needs one thing: where a picture is.** Today it only describes pictures in words. The call that reads the pages returns the bounds as well, four numbers for each picture. No image is stored: the app shows that part of the page from the Material's own file, which it already opens for the PDF viewer. The same goes for pictures in Exercises.

- Tried with a small Claude model (Haiku) on eight pages of the sample Courses, slides and handwriting: all 12 boxes were on the right picture, but several cut off a label. With a margin of 3% of the page, all 12 pictures were complete. The app's own model (Muse Ember, 2026-12-13) did the same on 16 pages of slides, exercise sheets and handwriting: all 31 boxes on the right picture, 29 complete with the margin, one picture missed.
- A Material that was read before this change has no bounds. Its pictures are shown as whole pages until it is uploaded again.

**The Brief gets two new questions.** Both can be answered with "don't know":

- How similar will the real exam be to the old ones: almost the same, similar, or only a rough guide?
- Roughly how much of the exam do you need for your goal?

## The plan (code only)

### Priority

Every KC gets a Priority from 1 to 3. It is counted, not judged by the AI, and it ignores exam points: they are often missing or wrong. It counts Exercises and not exams, because one exam is often spread over several files.

| Priority     | When                                                                                                     | The app says             |
| ------------ | -------------------------------------------------------------------------------------------------------- | ------------------------ |
| **3**        | Two or more old-exam Exercises test it, or the lecturer stresses it                                      | "In 4 old exam tasks"    |
| **2**        | One old-exam Exercise tests it, or at least two other Exercises                                          | "In 1 old exam task"     |
| **1**        | Everything else                                                                                          | "In no old exam"         |
| **Left out** | The Brief excludes it. The plan page lists it, and the Student can bring it back by changing the Brief   | "You left this out"      |
| **Raised**   | A KC with a higher Priority needs it. It gets that Priority, and the AI teaches it only as far as needed | "Needed for Eigenvalues" |

**Similarity changes one thing.** If the exam will be almost the same, other Exercises no longer lift a KC to 2, so what no old exam tests comes last. If the old exams are only a rough guide, their Exercises count like all others. "Don't know" means similar.

### Order

The highest Priority comes first, with its missing Prerequisites before it. Among equals, more old-exam Exercises win, then more other Exercises, then the order of the Materials. That is the whole rule, with much time as with little: whoever starts late has learned the most important things when the time is up.

**No times are calculated:** no minutes per KC, no hours per week, no forecast of what still fits. Such numbers would look precise and be wrong, above all when the Student also learns without the app.

### The goal

The Student's estimate from the Brief draws a line in the plan: "Your goal, about 40% of the exam, is roughly here." It lies after that share of the KCs that old exams test and their Prerequisites, or of all KCs if there are no old exams.

- **If the Student doesn't know,** it is 70% to pass, 90% for a good grade and 100% to master everything, and the app says that this is its own guess.
- **It is only a mark.** Nothing is hidden behind it, no other rule uses it, and learning goes on after it. The app shows what was counted, such as "14 of 32 learned", and never says that the Student will pass.

## What an answer counts (code only)

Every KC in an answer gets one verdict. Only what went wrong comes back, not the whole task.

| Verdict       | For example                                                                                                      | Level                                              | What comes back                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| **Right**     |                                                                                                                  | Up, as drawn below                                 | The KC, at its next date                                        |
| **Slip**      | Only a typo, a small calculation error, a minor fact left out                                                    | Up as well. The feedback names it                  | The same as for right                                           |
| **With help** | The idea was there, but it took a hint or a correction after the feedback                                        | New becomes With help, others stay                 | In the next session, one short question about exactly that spot |
| **Wrong**     | A wrong idea, direction or sign, or a needed part of the calculation left out, even after the feedback           | One down, but never below With help. New stays New | In the next session, this KC, after its passage was improved    |
| **Open**      | Something asked for is missing, not reached, or the AI is unsure of its own solution (then every KC of the task) | Stays                                              | Nothing extra                                                   |

The other KCs of the same task keep their own verdicts. When the short question is answered, the KC goes on with the gap it had before.

```mermaid
stateDiagram-v2
  state "With help" as Help
  [*] --> New
  New --> Help: with help
  New --> Alone: right or slip
  Help --> Alone: right or slip
  Alone --> Kept: right or slip on a later day
  Kept --> Kept: right or slip, longer gap
  Kept --> Alone: wrong
  Alone --> Help: wrong
  New --> New: wrong
```

- **When a KC comes back:** Alone on the next day, Kept after 3, 7, 14 and 30 days, but never later than half the time left until the exam.
- **After three wrong in a row,** a weak Prerequisite comes first. If there is none, the AI explains the KC in a different way.

### Solid KCs come back together

Anki asks for every card alone and in the same words each time. Here, what is Alone or Kept is mixed:

- **One task for several KCs.** Code puts up to four KCs that are due and belong together into one task. They share an Exercise, a Topic or a Prerequisite. A KC that would be due in the next three days comes along.
- **From a new angle.** For a task by the AI, the call sees the last two tasks on these KCs and has to ask for something else: apply, explain, compare, find the mistake, work backwards, or a new situation.
- **Everything used counts.** A Prerequisite that was used correctly on the way gets its verdict too, and needs no review of its own.
- **Never a pile.** A session brings at most five such tasks, the highest Priority first. The rest waits.

## A session

One session has one chapter:

| The Student                                                             | Meanwhile in the background                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **1.** answers one or two quick questions about what comes next         |                                                                                       |
| **2.** solves up to five tasks from earlier days, short questions first | The chapter is written and checked                                                    |
| **3.** reads the chapter                                                | Its tasks are prepared                                                                |
| **4.** adds the new ideas to their graph, if they like                  |                                                                                       |
| **5.** solves the chapter's tasks                                       |                                                                                       |
| **6.** sees what they can do alone now, and what comes back when        | The next session is prepared: its quick questions and the tasks for what is due first |

**A quick question** is a short multiple-choice question that finds out what the Student already knows about the next KCs and what they build on. For example: "A matrix turns the arrow (1, 0) into (3, 0). What is the eigenvalue?"

- **It uses the task page,** like everything the Student answers: one question in view, with choices in place of the answer field. One choice is always "I don't know".
- **It only shapes the chapter.** There is no help and no feedback, because the chapter explains it right after. Code checks the choice, and no level moves.
- **It can be skipped:** by the Student with a rating of their own ("new to me", "seen it before", "I can do this"), and by the app when earlier results already say enough.

**A session runs on four pages:** the plan, the chapter, the graph and the task page. The plan is the Course's home. The Summary and the Mock exam stand apart.

The quick questions come first because the chapter depends on them. In the first session there are no earlier tasks, so the chapter follows directly and appears while it is being written.

- **Reading counts.** Going on from the chapter to its tasks is stored: Continue then opens the next task, not the chapter.
- **Stopping.** The Student can stop at any time. The session stays open and goes on at the same place. If that is on a later day, the tasks due by then come first. Whoever wants more starts the next session right away.
- **Already knowing the next KCs.** The Student gets a task instead of a chapter, and the session moves on to the KCs after them, with new quick questions. It goes on like this until some KCs need a chapter or the Student stops.
- **Arriving with something of their own.** The Student types a question on the plan page: the reply comes from the Materials and offers a chapter about it. A photo of an exercise becomes a task.
- **Preparing ahead.** What a later step needs is prepared while the Student is busy. If that fails, it is tried again when they get there; only a failure of what they wait for offers Try again.

## 1. Read

### What a chapter is

**A chapter is free text in Markdown, plus the list of KCs it teaches.** Nothing else is prescribed, because good explanations don't come from filling in a form. The AI decides on structure, length, order, examples, comparisons and pictures. The KCs carry everything the app has to keep track of.

```md
Pull a photo sideways. Almost every arrow on it turns, but some only get longer.
Those are the **eigenvectors** of the pull ([Script p. 31](…)).

![The horizontal arrow keeps its direction](picture 2 on p. 31)

Can an arrow also flip?

<details><summary>Answer</summary>Yes, if the eigenvalue is negative.</details>
```

It can use everything the page can show: tables, formulas, code, pictures from the Materials, and diagrams and drawings made by the AI (Mermaid and SVG). The app's text view can already fold answers; diagrams and drawings need a small addition.

The prompt describes the Student, the KCs, the Exercises that test them and what makes a chapter good, as advice. Only four things are fixed:

1. It teaches all its KCs, in the Course language and with the terms and notation of the Materials. It speaks to the Student informally where the language has such a form ("du", "tu").
2. Where something comes from the Materials, a link to the page stands next to it.
3. A fact that the pages don't contain is marked as added (the stored `[added]` shows as a small mark that explains itself on hover or tap), and what looks wrong in the Materials is marked too. Explanations and examples that follow from the pages need no mark.
4. A question stands in the open text, and only its answer is folded away.

### How much goes into it

| What the quick questions and earlier results show | The chapter                                     |
| ------------------------------------------------- | ----------------------------------------------- |
| A direct Prerequisite is missing                  | 1 or 2 KCs, with the missing basics first       |
| Nothing special                                   | 2 to 4 KCs                                      |
| The Student knows part of it                      | Up to 4 KCs, compact                            |
| The Student can do it, or says so                 | None, only a task. If it goes wrong, 2 to 4 KCs |

A chapter starts with the first KC in the plan and adds those that share a Topic, an Exercise or a Prerequisite with it.

### How it is written

1. **One call writes the chapter.** It gets the KCs, their text in the Materials, the Exercises that test them, and what the Student knows and got wrong so far. The Student can read it from the first sentence on. A small line says that it is still being checked.
2. **A second call only looks for mistakes.** It compares the finished chapter with images of the original pages, so it can also find what was misread from them. It lists every claim that could be wrong (a calculation, a direction such as "larger" or "later", a consequence, a page, a number that changed on the way), works each one out itself and only then decides. Code adds what is broken in the form: an open fold, a formula that doesn't render, a link or picture that doesn't exist.
3. **The writer fixes these spots,** which are then marked as changed. If the list is empty, this step is skipped.

That is all: no second check and no further round. The check uses the same model as the writer, so it will miss some mistakes: in the trial it found five, all real, and missed at least one and a few cents of rounding. The links to the pages remain the Student's own way to check.

### Asking and improving

One call answers the question and, if the text was unclear or missing something, returns the better text for that spot. Both arrive within a few seconds.

- **The rest stays as it is.** Code numbers the paragraphs for the call, the AI says which ones it replaces, and code swaps only those.
- **Only the last change is kept.** Its new or rewritten sentences are lightly marked, and a back button undoes it. With the next change, the old marks disappear. Nothing older is stored.
- **A changed spot isn't checked again.** It is short, and the call has the pages' text in front of it.
- **"Shorter" and "more detail"** rewrite the marked part. If nothing is marked, the whole chapter is written again, with its check.
- **After a wrong answer,** the same call improves the spot in the background, with the mistake as the question.
- **Changes never overlap.** If a fix and a question come at the same time, one waits for the other.

### All chapters together: the Summary

Chapters are kept, and each KC is taught in only one. If it has to be explained again, that chapter is improved.

A page called **Summary** shows all of them as one text, in the order of the Topics and with a table of contents, for looking things up. At the top it says what is missing: "No chapter yet about: Jordan form, …". It needs no AI call and stores nothing new.

## 2. Connect

**There is one graph for the whole Course, and it grows with every chapter.** Its purpose is the big picture: what belongs to what, when all the details pile up. It takes a few minutes and can always be skipped.

1. **The new ideas lie next to the graph** as loose boxes, one for each KC of the chapter. What was skipped last time is still there.
2. **The Student docks them:** puts them into groups, draws arrows to the old ones and writes on each arrow what it means. The chapter is out of view.
3. **One call compares the new part** with the map (Topics and Prerequisites) and the chapter. Often there are several good solutions, so an arrow is wrong only if it contradicts them, and another grouping is fine. It names at most two important connections that are missing.
4. **The Student changes it or leaves it.** The AI never edits the graph, and the graph never changes a level.

It uses React Flow, which the app already has for the map. A large graph needs a large screen, so on a phone it can only be viewed, and the new ideas wait.

## 3. Solve

### Which task

1. **A real Exercise** that the Student hasn't solved here and whose KCs were all taught. Exercise sheets and old exams count the same. If several fit, the one with the most due KCs wins, then the one with the highest Priority.
2. **A new task by the AI,** if there is none, with a real Exercise as its model.

A chapter's tasks are at most four, each for one KC or two that belong together (a shared Exercise, Topic or Prerequisite). A KC that fits in none, or that no task really tested, comes back with the tasks from earlier days from the day after its chapter was read. What needed help comes back as one short question about exactly that spot: the mistake, or the step that was hinted.

Materials that the Brief excludes and old exams that it keeps unseen are never used. For what has to be known by heart, a task is a handful of short questions. If a KC can't be tested in writing at all, the app says so and leaves it out.

### What a task holds

- **The statement.** An Exercise appears as printed, with its pictures, but without the description of a picture that is shown and without page leftovers such as "Nebenrechnung". A task the AI writes addresses the Student as the chapters do, gives everything needed to solve it and never refers to a sketch that isn't there.
- **The solution in steps.** Each step names its KC, the task's own label of the part it solves (a), b) or 1., 2.; none for a task without parts) and what an answer must show to get it right for this task. Every part, every required result and every drawing the task asks for has a step, and the worked solution uses the same labels. For an open task, these are the points a good answer makes, and several positions can be right. So every subject is judged in the same way.

The steps come from the printed solution if there is one. Otherwise the AI writes the solution, and a second call solves the task without seeing it. If the program fails or the results differ, both are done once more, and the second try sees its failed program with the error. If that fails too, one last round drafts the job without a program and without final answers, so a calculation can never stop a task. A new task then has no numbers: it explains, sets up, compares or finds the mistake. The Student's own exercise and a Mock exam Exercise stay as printed, get steps and a solution with the AI's own numbers, and are marked unsure (the technical reason is kept for the inspector, no page shows it). An Exercise of a session waits instead, and its KCs get the new task without numbers. Only a failed AI call, the Daily limit or a failed last round shows **Try again**. Open tasks skip the comparison, because several answers can be right. Numbers are computed by a small program, which the app already has. Code fills them in as a textbook of the Course language writes them (a decimal comma in German, "30°", "6 kN·m"); the stored final answers stay in mathjs form. A new task is always solved a second time, even without final answers: that call also names what the statement lacks, a sketch included, and any gap is a disagreement. A word of a draft that is not in the Course's text but equals one of its words without the non-ASCII letters ("Krper" for "Körper") makes the draft damaged: it is retried with the word named.

### Help

Nothing is written in advance, so the help fits what the Student has done so far. One call answers all of it:

- **"Give me a hint"** says a little more each time: where to look, which rule, the next step.
- **A text field** for side questions, such as a forgotten definition or what the task means. They are free, unless the reply gives away a step. The AI says which step, and only its KC then counts as with help.
- **"Show the solution"** is never refused. What was solved before still counts, and for the rest a new task follows.

### Answer and feedback

The Student types, or takes a photo. On a computer, a QR code opens the task on their phone, where they have to be signed in.

1. **The AI writes down what it read.** The Student sees it next to their photo and can correct it, and then the answer is judged again.
2. **It lists the flaws of each step,** each as small, wrong or missing, before it writes the reason, and code compares the final result where it can.
3. **The Student sees** what is right, the first mistake and why it is one, but not the solution. They can correct it once, and then the solution can be opened.
4. **Code judges each step from its flaws and turns the steps into one verdict per KC.** No flaw is right, only small ones a slip, any wrong one wrong, otherwise a missing one open. When code finds every final result right, a wrong step becomes a slip; an open one stays open.

**It judges like a fair examiner:**

- The idea counts, not the wording.
- Only what the task asked for can be missing, and something asked for that is missing is never small.
- Another correct way is right, and a follow-on mistake is no flaw.
- In doubt between small and wrong, it takes small.

The button "That's not right" takes a verdict out of the count.

## The Mock exam: a part of its own

A Mock exam tests under real conditions, so it has nothing to do with sessions. It has its own page, a timer, a plain and serious interface and no help. Feedback comes after handing in, and only then do the verdicts count.

It uses old exams that stay unseen until then, which the Brief already asks about today. No chapter, task or reply uses them before. Only Priority counts them, because that gives nothing away. If there are none, it takes old exam tasks the Student has seen, and says so. It shows which tasks went right, but no grade and no points, which are often missing or wrong. From here it only needs the tasks, the feedback call and the verdicts, and one table of its own.

**The result** starts with how many tasks went right and the time used (from `started_at` to `handed_in_at`). A task is Right only if every step is; with slips it reads "Right, with a slip"; otherwise Partly right, Wrong or Not reached. Each task opens to the Student's answer, the feedback ordered by the task's parts and the worked solution, which the server sends only once the run is handed in. Where the AI is unsure of its own solution, the page says it doesn't count in the plan, without the technical reason. The Mock exam page lists the handed-in runs by date; nothing new is stored.

## What is stored

```mermaid
erDiagram
  COURSE ||--o{ CHAPTER : has
  COURSE ||--o| GRAPH : has
  COURSE ||--o{ SESSION : has
  SESSION |o--o| CHAPTER : "is about"
  CHAPTER ||--|{ KC : teaches
  TASK }o--|{ KC : tests
  EXERCISE |o--o{ TASK : "used for"
  TASK ||--o{ ANSWER : has
  ANSWER ||--o{ RESULT : gives
  KC ||--o{ RESULT : "known from"
```

| Table       | Holds                                                                                                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessions`  | Its chapter if it has one and when it was read, the day it started, whether it is finished, and the Student's rating from 1 to 5 if they gave one. Where the Student stands in it is calculated |
| `chapters`  | Its KCs, the text, the text before the last change, the last question with its reply, and how far it is                                                                                         |
| `graphs`    | One for each Course: boxes, groups, arrows and the last comparison                                                                                                                              |
| `tasks`     | The statement or the Exercise it uses, the steps and the final result. A quick question is a row here too, with its choices                                                                     |
| `answers`   | The text, or what the AI read from the photo, the help used and the feedback                                                                                                                    |
| `results`   | KC, verdict, day, and what went wrong in one line. Only added to                                                                                                                                |
| `exam_runs` | A Mock exam: which old exam, how many minutes, when it started and was handed in                                                                                                                |

New fields: the bounds of pictures in what the parse stores, and similarity and the share for the goal in `briefs`.

**Almost everything is text,** a few kilobytes for a chapter. The only images are photos of answers. They are deleted when the session is finished, or after 7 days if it is not, and what the AI read from them stays. As everywhere in the app, a Student can read only their own rows.

## The AI calls

| Call              | When                                                              | Returns                                                                 | Student waits                      | Cost in cents |
| ----------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------- | ------------- |
| `quick-questions` | After a session for the next, or at the start                     | One or two multiple-choice questions                                    | no                                 | 0.1           |
| `chapter`         | After the quick questions                                         | The chapter as free text                                                | only if there are no earlier tasks | 0.7           |
| `check`           | After `chapter`                                                   | A list of mistakes                                                      | no                                 | 0.6           |
| `fix`             | If `check` found something                                        | The corrected spots                                                     | no                                 | 0.3           |
| `ask`             | The Student asks, or a KC was wrong                               | The reply, and better text if needed                                    | a few seconds                      | 0.2           |
| `graph`           | The Student is done with the graph                                | What contradicts, and what is missing                                   | a few seconds                      | 0.2           |
| `tasks`           | While the Student reads, and after a session                      | Up to four tasks, or the steps of real Exercises                        | no                                 | 0.5           |
| `solve`           | For solutions that aren't printed                                 | Its own results                                                         | no                                 | 0.3           |
| `own-start`       | The Student types an own question or sends a photo of an exercise | The reply and the KCs it is about, or the exercise as text with its KCs | a few seconds                      | 0.2           |
| `help`            | A hint or a side question in a task                               | The reply, and which step it gave away                                  | a few seconds                      | 0.1           |
| `feedback`        | The Student hands in an answer                                    | What it read, and a judgement for each step                             | a few seconds                      | 0.2           |

**Cost:** about 7 to 8 cents for a full session, 4 to 5 for the chapter with everything around it and 3 for five earlier tasks. A Course with 60 KCs costs about $2, later days included. The chapter with its check and fix is measured (1.0 and 1.8 cents for two chapters), the rest is estimated from today's model prices and the size of similar calls.

**Speed:** a chapter took 16 and 27 seconds in the trial, with the first words after roughly 10 to 20, because the model thinks before it writes. The tighter limit is the free credit, with 5 calls a minute for everyone together. Background work takes at most 3 of them and leaves the rest for questions and feedback. That is enough for one Student at a time. Real Students need paid credits, as the [roadmap](../ROADMAP.md) already plans.

**The model** is Muse Ember for every call: the best one the free credit gives access to at a reasonable price. Another one needs paid credits, which is to be avoided, so the design has to work with this model. Weak results are fixed by better prompts, better input or smaller calls.

## When something goes wrong

| Problem                          | What happens                                                                                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A call fails or the limit is hit | Background work tries again by itself. A question or an answer shows "Try again"                                                                                                      |
| The check or the fix fails       | The chapter stays readable and says that it wasn't checked                                                                                                                            |
| The Daily limit is reached       | Nothing new is written. Everything prepared still works, and an answer already handed in still gets its feedback                                                                      |
| A photo can't be read            | The app says so and asks for another one. No verdict                                                                                                                                  |
| The map changes while studying   | Chapters and graph stay. A KC normally keeps its id, and its results with it. If a similar KC replaces it, the new one takes over its results, its chapter and its place in the graph |
| A Material is deleted            | Chapters stay readable, but their links and pictures from it disappear                                                                                                                |

## In the code

| Part       | Does                                                           | Uses               |
| ---------- | -------------------------------------------------------------- | ------------------ |
| `plan`     | Results, levels, dates, Priority and order. No AI calls        | the map, the Brief |
| `chapters` | Writing, checking, asking, improving, the Summary, the graph   | `plan`             |
| `tasks`    | The task page: quick questions, tasks, help, answers, feedback | `plan`, `chapters` |
| `session`  | The next step, the plan page and the closing page. No AI calls | all of the above   |

`plan` and `session` can be covered completely by ordinary tests. Writing and checking run as background jobs, like the map build. `ask`, `help`, `graph` and `feedback` run directly.

- **Stays:** Materials, the map and its page, the Brief, the Daily limit, the PDF viewer, search, and the parts that compute and compare numbers.
- **Goes first:** the features `chat`, `study` and `priorities`, the spaced repetition library, and the old tutoring documents. New ADRs replace 0018, 0027 and 0028, and 0021 gets the second solving call. The glossary gets the words from the table above.
- **Must be adapted:** the map page (levels instead of recall bands), the Brief page, and the agent tools that read Chats, such as the case archive, `/analyze` and the test runs.

## Build order

Everything is built in one go, on one branch, and arrives as one PR, because half a tutoring system can't be tested in a useful way. One parent issue holds the order, and each row is a spec of its own.

| Spec | What is built                                                                                                            |
| ---- | ------------------------------------------------------------------------------------------------------------------------ |
| 1    | The old tutoring goes, with its documents. Then the bounds of pictures, the two Brief questions, Priority, the plan page |
| 2    | The task page with quick questions only, the chapter with check and fix, asking and improving, the Summary               |
| 3    | Tasks, help, answers and feedback, levels and dates                                                                      |
| 4    | The session from start to end, and starting with an own question or a photo of an exercise                               |
| 5    | The graph                                                                                                                |
| 6    | The Mock exam                                                                                                            |

- **The old tutoring goes first,** so that no builder mixes old and new, and nothing is built to keep it running. `main` keeps it until the PR is merged.
- **Its tables are dropped one release later,** in a small PR of their own, because the released app still reads them until then. Its Chats and results go with them.

**Two things were tried before the build,** with the app's own model on 2026-12-13. Reading handwriting was already tested by the maintainer and works. The tested prompts and all numbers are in [the note on the trials](agents/notes/tutoring-trials.md).

| Question                                           | Result                                                                                                                              |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Does the app's model find the bounds of a picture? | Yes, with the margin of 3%                                                                                                          |
| Are its chapters good enough to learn from?        | Yes for now, says the maintainer, with a little too much text. It took longer thinking and a prompt that shows one good explanation |
