# Tutoring: technical design

How the [tutoring blueprint](tutoring-blueprint.md) becomes a system: what is stored, what code decides, what the AI is asked to do, and how the parts connect. The blueprint says how tutoring behaves and why, and this document doesn't repeat the reasons.

It is meant to be reviewed as a whole. The specs are written from it afterwards, and exact columns, prompts and screen layouts belong there. Nothing here is built, and the old tutoring was not used as a model.

The two open points of the blueprint are settled as suggested: the whole chapter is visible from the start, with only the answers to its questions folded away. Skills that writing can't show are left out, and the app says so. Every number below is a first guess.

## The whole system

```mermaid
flowchart TD
  M["Materials"] --> K["Knowledge map<br/>KCs, Prerequisites, Exercises, old exams"]
  K --> P["Plan (code)<br/>Priority, order, what fits into the time"]
  B["Brief<br/>date, goal, similarity, hours"] --> P
  P --> W["Write the chapter (AI)<br/>write, check, repair"]
  P --> T["Prepare tasks (AI)<br/>write, check"]
  W --> R["1. Read"]
  R -->|"question"| I["Improve a passage (AI)"]
  I -->|"better passage"| R
  R --> C["2. Connect<br/>optional"]
  R --> S["3. Solve"]
  C --> S
  T --> S
  S --> F["Feedback (AI)<br/>judges each step"]
  F --> E[("Results")]
  E --> L["Levels and dates (code)"]
  L --> P
  C -.->|"gap"| I
  F -.->|"gap"| I
```

Four rules hold everywhere:

1. **Code decides, the AI writes and judges.** Order, levels, dates and what counts come from fixed rules. The AI writes chapters and tasks, and judges answers against criteria that already exist.
2. **One AI call does one job.** It gets a fixed input and fills in a fixed form, which code checks. There is no conversation, and no AI that picks its own next step. So every call can be tested and repeated on its own.
3. **Only two things are stored: what was written and what the Student did.** Priority, levels, dates and the next step are calculated from that each time, so they are never out of date.
4. **The app works ahead.** Chapters and tasks are written and checked before the Student gets to them.

| Word             | Meaning                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------- |
| **KC**           | One thing to master, from the Knowledge map                                                  |
| **Exercise**     | A task printed in the Materials, also in an old exam                                         |
| **Task**         | What the Student solves here: an Exercise, a new case of one, or a new task                  |
| **Kind of task** | Tasks that ask for the same thing with other cases, such as "find the eigenvalues"           |
| **Passage**      | One part of a chapter with its own heading, and the smallest piece the AI rewrites           |
| **Result**       | One KC in one answer: right or wrong, with or without help, and the day. Levels come from it |

## First: what the map and the Brief don't know yet

The Knowledge map stays as it is, but the blueprint needs four things it doesn't hold today:

| Missing                                                                                                  | Needed for                                          | How it gets there                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Points** of an exam task                                                                               | Priority                                            | The call that reads the Exercises copies them. All 25 old-exam Exercises on staging print them. Without points, every task of an exam counts the same                                                                          |
| **What the Student must do:** apply, understand, judge, prove, know by heart, or not possible in writing | The form of chapter and tasks                       | One more field for each Exercise and KC in the existing calls. A KC takes what its Exercises ask most often, old exams first                                                                                                   |
| **Kinds of tasks**                                                                                       | Working backwards from the old exams, and new cases | One new call per map build sorts all Exercises into named kinds                                                                                                                                                                |
| **Pictures**                                                                                             | Keeping a passage "with its pictures"               | The map only describes them in words, in 28% of the teaching text on staging. When a chapter uses one, a call finds its place on the page, and code cuts it out and keeps it. If the place is unclear, the whole page is shown |

Existing Courses need **Update map** once.

The Brief gets two new questions: how similar the real exam will be to the old ones, and how many hours a week the Student has for the course. Without the hours, the app can't tell whether time is tight. "Don't know" counts as 5.

## The plan (code only)

### Priority

```text
exam share  = the KC's part of the points in an old exam, averaged over all old exams
other share = half: its part of all other Exercises, half: the same for every KC
trust       = similarity × number of old exams ÷ (number of old exams + 2)

Priority    = trust × exam share + (1 − trust) × other share
```

An Exercise that tests several KCs splits its points evenly between them. So all KCs together make 100%, and a Priority reads as "the part of the exam that probably depends on this KC".

- **Similarity** is 1 (almost the same), 0.7 (similar) or 0.3 (a rough guide). If the Student doesn't know, code measures it: the share of points in kinds of tasks that appear in more than one old exam. With fewer than two old exams, it is 0.7.
- **The Brief:** what the lecturer stresses counts 1.5 times, what they leave out counts 0. Then everything is scaled back to 100%.
- **Prerequisites** rank at least as high as the KC that needs them. They carry the note "only as far as needed for …", which the AI gets when it writes about them.

An example with 40 KCs and five old exams that are "similar", so trust is 0.5:

| KC           | Where it appears                                                                                                  | Priority             | The app says                                          |
| ------------ | ----------------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------- |
| Eigenvalues  | 4 of 5 old exams, each time in a 12-point task with two other KCs (90 points in all), and 3 of 30 other Exercises | 3.7%                 | "In 4 of 5 old exams, in tasks worth about 12 points" |
| Determinants | No old exam, 1 other Exercise, needed for Eigenvalues                                                             | 1.0%, raised to 3.7% | "Needed for Eigenvalues"                              |
| Jordan form  | Nowhere but in the script                                                                                         | 0.6%                 | "In no old exam"                                      |

Today no Course on staging has more than two old exams. Trust is then at most 0.5, so the old exams decide at most half of the Priority.

### Order and amount

The highest Priority comes first, with its missing Prerequisites before it. If two are equal, the order of the Materials decides. The plan ends where the goal is covered: 70% of the exam to pass, 90% for a good grade, 100% to master everything.

Code then compares the time the plan needs with the hours left until the exam. It counts 30 minutes for a KC that is New, 15 for With help, 10 for Alone and 5 for Kept.

| Situation       | When                                    | What comes first                                                                                                       |
| --------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Enough time** | The plan fits, or there is no exam date | The highest Priority                                                                                                   |
| **Little time** | The plan doesn't fit                    | The kind of task that brings the most exam points for the learning time it still needs. A chapter teaches only its KCs |
| **Last days**   | 5 days or fewer                         | Whole exam tasks. Chapters only for what fails in them                                                                 |

The app suggests the situation, and the Student can switch it.

KCs that no old exam tests come last if the real exam will be almost the same and there are at least three old exams. When time is tight, they are left out. The plan page lists everything left out with the reason, and one click brings it back.

## Levels and dates (code only)

```mermaid
stateDiagram-v2
  state "With help" as Help
  [*] --> New
  New --> Help: solved with help
  New --> Alone: solved without help
  Help --> Alone: solved without help
  Alone --> Kept: solved without help on a later day
  Kept --> Kept: solved again, longer gap
  Alone --> Help: failed or needed help
  Kept --> Help: failed or needed help
```

- **Help** means definitions on the page, any help step, or fixing the answer after feedback. Once the full solution was shown, the task no longer counts, and a new one of the same kind follows.
- **When a KC comes back:** Alone on the next day, Kept after 3, 7, 14 and 30 days. The gap is never longer than half the time left until the exam. After a failure, it comes back the next day.
- **Why fixed gaps** and no forgetting model: every return uses another task, the date is easy to explain, and the number of returns matters more than the exact gaps ([LS-8](research/learning-science.md)).
- **After three failures in a row,** a weak Prerequisite named in the feedback comes first. If there is none, the AI rewrites the passage with another explanation, and the next task covers only this KC.

## 1. Read

### What a chapter is

A chapter is a list of passages, stored as one document:

```jsonc
{
  "question": "Which vectors does a matrix only stretch?",
  "passages": [
    {
      "id": "p2",
      "kind": "idea", // or question, example, fill-in
      "title": "Eigenvectors",
      "kcs": ["k12"],
      "treatment": "annotated", // or kept, tidied, rewritten
      "paragraphs": [
        {
          "text": "A vector $v \\neq 0$ is an eigenvector if …",
          "sources": ["c4"],
        },
        { "text": "Only the direction counts, because …", "sources": [] },
      ],
      "picture": "f1",
    },
  ],
  "relations": [
    {
      "from": "Eigenvector",
      "to": "Eigenvalue",
      "meaning": "is stretched by this factor",
    },
  ],
}
```

- **Sources belong to paragraphs.** They become the links to the pages. A paragraph without a source is shown as added by the AI.
- **The overview is built by code** from the chapter's question, the headings and the Prerequisites, so its names always match the headings.
- **`relations`** says how the ideas belong together. Only step 2 uses it.
- **Every change saves a new version** of the document. That makes the old text available with one click.

### How much goes into it

| What code knows about the Student                                                       | The chapter                                        |
| --------------------------------------------------------------------------------------- | -------------------------------------------------- |
| A direct Prerequisite is New, and the quick question about it was wrong or not answered | 1 or 2 KCs, with the missing basics first          |
| Nothing special                                                                         | 2 to 4 KCs                                         |
| The quick question about the new KCs was right                                          | Up to 6 KCs, compact                               |
| All its KCs are Alone, or the Student says "I can do this"                              | None: a task without help. If it fails, 2 to 4 KCs |

KCs belong in one chapter when they share a Topic, a kind of task or a Prerequisite. KCs to know by heart get only a short overview.

The quick questions are one or two multiple-choice questions, which code checks. They are asked only when earlier results say too little, and they never count as results. A self-rating can replace them.

### How it is written

1. **Code gathers the input:** the KCs, their text in the Materials, the Exercises that test them, what the Student knows, and their last mistakes with these KCs.
2. **One call writes** the whole chapter in the Course language.
3. **A second call checks it.** It gets every paragraph next to **images of the original pages**, not the transcribed text the first call worked from, so it can also find transcription errors. It says for each paragraph: fits, not on these pages, or wrong.
4. **Code reacts.** Not on these pages: the paragraph is marked as added by the AI. Wrong: it is rewritten once and checked again. Still wrong: the Materials' own text takes its place.
5. **The pictures are cut out.**

If the Student arrives before this is done, they see the overview first, but never an unchecked passage.

_The limit of the check: both calls use the same model, so it can miss the same mistake twice. Staying close to the Materials and linking every page remain the main protection._

### Asking and improving

One call answers the question and, if needed, writes the better passage. The reply comes first in its form, so the Student can read it while the rest is still being written. The new passage goes through the same check and appears some seconds later. If it fails the check, the chapter stays as it was.

- **The quick reply is not checked,** because the Student would have to wait for it. It rests on the chapter and the Materials, and says when it goes beyond them.
- **The call gets** the question, the marked text, the chapter, the closest text in the Materials, the reasons behind the Priority (for "is this in the exam?") and the last question with its reply.
- **Only one passage can change.** Code copies the old version and swaps that passage, so the AI can't touch the others. The changed words are marked.
- **"Shorter" and "more detail"** rewrite the marked passage. If nothing is marked, the chapter is written again in the next smaller or larger form.
- **Gaps from steps 2 and 3** use the same way: they say which passage was not understood and what was wrong, and the passage is improved in the background.

**An own question without a chapter** goes into the same field on the plan page. The reply comes from the Materials and offers a chapter about it. A photo of an exercise becomes a task.

## 2. Connect

- **Offered** when a chapter has at least four ideas and three relations.
- **The surface** uses React Flow, which the app already has for the map: boxes, groups, and arrows that need a text. On a phone, the Student sends a photo of their drawing.
- **"I'm stuck"** lists the chapter's ideas. That needs no AI.
- **The comparison** is one call. It gets the Student's graph, the chapter and its `relations`, and marks each arrow as right, wrong or unclear with a reason, and what is missing. A different but correct way to connect the ideas counts as right.
- **The graph never moves a level.** A wrong arrow only leads back to its passage.

## 3. Solve

### Which task

| Level         | The task                                                        |
| ------------- | --------------------------------------------------------------- |
| **New**       | One with the definitions on the page                            |
| **With help** | A new case, without definitions                                 |
| **Alone**     | A new case on a later day                                       |
| **Kept**      | Real exam tasks, and tasks of different kinds one after another |

Code first looks for an Exercise the Student hasn't seen, then has the AI write a new case of one, and only then a completely new task. Each Exercise is used once as printed. Old-exam Exercises are saved for Kept and the last days; until then, only new cases of them are used.

### What a task holds

- **The statement,** and four short lines: what is given, what to do, what the answer looks like and what may be used.
- **The solution in steps.** Each step names its KC and a criterion: what an answer must show to get it right. For an open task, the steps are the points a good answer makes. So every subject is judged in the same way.
- **The help,** written in advance: where to look, and which rule to use. The third help shows the next step of the solution, the fourth all of it. Help is therefore instant and fits the checked solution.

| The Student must  | What is special                                                                                                                                          |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **apply**         | Code compares the final result where it can                                                                                                              |
| **understand**    | The criteria are the causes and effects to name                                                                                                          |
| **judge**         | The criteria allow several positions. The AI says "unsure" more often, and it gives no grade                                                             |
| **prove**         | Two rounds: the key idea, then the whole proof                                                                                                           |
| **know by heart** | About eight short typed questions on one KC. Code checks exact answers, the AI only the rest. 80% counts as solved, and missed ones come first next time |

### How a task is checked before use

| What                                              | Check                                                                                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Numbers                                           | A small program computes them, not the AI. The app already has the part that runs it                                     |
| The final result                                  | A second call solves the task without seeing the solution. If the results differ, it is written again once, then dropped |
| A task without a final result                     | A second call compares the criteria with the pages                                                                       |
| An Exercise with a printed solution               | The printed solution counts. The AI only splits it into steps                                                            |
| An Exercise without one (46% of those on staging) | Solved by the AI and checked like a new task. The solution is labelled as written by the AI                              |

### Answer and feedback

The Student types, or takes a photo. On a computer, a QR code opens the task on their phone.

1. **The AI writes down what it read,** and the Student sees it next to their photo. That makes misreadings visible.
2. **It judges each step:** right, wrong, not reached or unsure. Another correct way counts, and a follow-on mistake counts only once.
3. **Code compares the final result** where it can. If code and AI disagree, the step is unsure.
4. **The Student sees** what is right, the first wrong step and why it is wrong, but not the solution. They can fix it.
5. **Code turns this into one result per KC:** right if all its steps are right, wrong if one is wrong, and no result if they were not reached or unsure.

A button "That's not right" takes a result out of the count. Questions about what the task means go to the same field as in the chapter; they are free, and the reply points to the help when the question asks for more.

## A session

One function in code answers "what now?". The Student always sees one next step, in this order:

1. what is still open: a chapter being read or a task being solved
2. one task from an earlier day. If more than five are waiting, all of them come before a new chapter
3. the current chapter, the offer to draw the graph, and its tasks, until every KC is Alone. One that failed three times rests until tomorrow and then starts with its new explanation
4. the other tasks from earlier days
5. the next chapter

The quick questions for the next chapter come just before the last task of the current one. That way, the chapter is written while the Student solves.

The Student can stop at any time. The closing page comes from code: what they can now do alone, and when each KC comes back.

**The final test:** with three or more old exams, the newest one is kept back, unless the Student decides otherwise in the Brief. It is left out wherever the AI gets its Materials, so no chapter, task or reply can use it, and Priority doesn't count it. In the last days, the Student takes it with a clock and without help. Feedback comes after handing in.

## What is stored

```mermaid
erDiagram
  CHAPTER }o--o{ KC : teaches
  CHAPTER ||--|{ CHAPTER_VERSION : "changes into"
  CHAPTER ||--o{ CHAPTER_QUESTION : "asked in"
  CHAPTER ||--o{ GRAPH : "drawn for"
  TASK_KIND ||--o{ EXERCISE : groups
  TASK_KIND ||--o{ TASK : "is of"
  EXERCISE |o--o{ TASK : "used for"
  TASK }o--o{ KC : tests
  TASK ||--o{ ANSWER : has
  EXAM_RUN |o--o{ ANSWER : contains
  ANSWER ||--o{ RESULT : gives
  KC ||--o{ RESULT : "known from"
```

| Table               | Holds                                                                              |
| ------------------- | ---------------------------------------------------------------------------------- |
| `chapters`          | Its KCs, its size and whether it is being written, ready or done                   |
| `chapter_versions`  | The whole document, what changed and why. Never overwritten                        |
| `chapter_questions` | The question, the marked text and the reply. Only the last one can be opened again |
| `graphs`            | The Student's graph and the comparison                                             |
| `task_kinds`        | The name of the kind and what it asks the Student to do                            |
| `tasks`             | Statement, steps with criteria, help, final result and where it comes from         |
| `answers`           | Text or photos, the help used and the feedback                                     |
| `results`           | KC, right or wrong, help, day, and the mistake in one line. Only added to          |
| `exam_runs`         | Start and end of a final test                                                      |
| `pictures`          | Page, place and the cut-out image                                                  |
| `plan_choices`      | What the Student brought back or left out                                          |

New fields go into `exercises` (points, what to do, kind), `kcs` (what to do) and `briefs` (similarity, hours, situation). As everywhere in the app, a Student can read only their own rows.

## The AI calls

| Call              | When                                       | Returns                                       | Student waits          | Cost in cents |
| ----------------- | ------------------------------------------ | --------------------------------------------- | ---------------------- | ------------- |
| `kinds`           | Map build                                  | The kinds of tasks                            | no                     | 0.3           |
| `quick-questions` | Before a chapter, if needed                | One or two multiple-choice questions          | no                     | 0.1           |
| `chapter`         | Ahead of reading                           | The chapter                                   | only for the first one | 0.6           |
| `check`           | After each writing call                    | A verdict per paragraph or criterion          | as above               | 0.4           |
| `improve`         | Failed check, gap or three failures        | One new passage                               | no                     | 0.2           |
| `pictures`        | When a chapter uses a new picture          | Its place on the page                         | no                     | 0.1           |
| `ask`             | The Student asks                           | The reply, and a better passage if needed     | yes                    | 0.2           |
| `graph`           | The Student is done drawing                | A verdict per arrow, and what is missing      | yes                    | 0.2           |
| `tasks`           | While the Student reads, or for later days | Up to four tasks at once, so that they differ | no                     | 0.5           |
| `solve`           | After `tasks`                              | Its own results for them                      | no                     | 0.3           |
| `feedback`        | The Student hands in an answer             | What it read, and a verdict per step          | yes                    | 0.2           |

**Cost:** a chapter with its tasks, feedback and some questions costs about 6 cents, and a Course with 60 KCs about $2, later days included. This is estimated from today's model prices and the size of similar calls on staging.

**Speed is the tighter limit.** The free credit allows 5 calls a minute for everyone together. A chapter needs two to six, its tasks about four. So background work takes at most 3 a minute and leaves the rest for questions and feedback. A chapter is then ready after one or two minutes, its tasks while the Student reads. That is enough for one Student at a time, not for several. Real Students need paid credits, as the [roadmap](../ROADMAP.md) already plans.

**The model** can be set for each call. `chapter` and `feedback` are where a better one would help most.

## When something goes wrong

| Problem                          | What happens                                                                                                                      |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A call fails or the limit is hit | Background work tries again by itself. Meanwhile the Student gets a task that is ready. A question or an answer shows "Try again" |
| The Daily limit is reached       | Nothing new is written. Everything prepared still works, and an answer already handed in still gets its feedback                  |
| A photo can't be read            | The app says so and asks for another one. No result                                                                               |
| The map changes while studying   | The chapter stays. Results stay valid, because KCs keep their ids                                                                 |
| A Material is deleted            | Chapters stay readable, but their links to it disappear                                                                           |

## In the code

| Part       | Does                                              | Uses                  |
| ---------- | ------------------------------------------------- | --------------------- |
| `learning` | Results, levels and dates                         | the map               |
| `plan`     | Priority, order, situation, what is left out      | `learning`, the Brief |
| `chapters` | Writing, checking, asking, improving, the graph   | `plan`                |
| `tasks`    | Tasks, help, answers, feedback, the final test    | `plan`, `chapters`    |
| `session`  | The next step, the plan page and the closing page | all of the above      |

`learning`, `plan` and `session` contain no AI calls, so ordinary tests can cover them completely. Writing and checking run as background jobs, like the map build. Only `ask`, `graph` and `feedback` run directly.

- **Stays:** Materials, the map and its page, the Brief, the Daily limit, the PDF viewer, search, and the parts that compute and compare numbers.
- **Goes:** the features `chat`, `study` and `priorities` with their tables, the spaced repetition library, and the old tutoring documents. New ADRs replace 0018, 0027 and 0028, and 0021 gets the second solving call. The glossary gets the words from the table above.
- **Must be adapted:** the map page (levels instead of recall bands), the Brief page, and the agent tools that read Chats, such as the case archive, `/analyze` and the test runs.

## Build order

Each step becomes one or two specs. The old tutoring stays usable until the last one.

| Step | What is built                                                      | What you can do then                                    |
| ---- | ------------------------------------------------------------------ | ------------------------------------------------------- |
| 1    | The new map and Brief fields, Priority and the plan page           | Check if the order and the reasons fit your real course |
| 2    | The chapter with check and pictures                                | Read real chapters. The biggest risk is decided here    |
| 3    | Asking and improving                                               | Ask about a chapter and see it change                   |
| 4    | Tasks, help, feedback, levels, dates and the next step             | Study for real, over several days                       |
| 5    | The concept graph                                                  | Draw after reading                                      |
| 6    | The final test and the last days                                   | Prepare for a real exam                                 |
| 7    | The old tutoring is removed, documents and agent tools are adapted | Use only the new one                                    |

## Try before the specs

The method is settled, but four things depend on what today's model can do. Trying them on a real Course costs less than 10 cents:

| Question                                          | If not                                                    |
| ------------------------------------------------- | --------------------------------------------------------- |
| Are its chapters good enough to learn from?       | A better model for `chapter`, probably with paid credits  |
| Can it read your handwriting and judge the steps? | A better model for `feedback`, or typing the final result |
| Can it find a picture's place on a page?          | Show the whole page                                       |
| Does the reply arrive before the new passage?     | Two calls instead of one                                  |

## Your decisions

1. **Try these four things first?** _Suggested: yes. The first two could change the design._
2. **May the Brief ask for hours per week?** _Suggested: yes. Otherwise "time is tight" is only a guess._
3. **Is the plan's end right:** 70% of the exam to pass, 90% for a good grade, 100% for everything? _Suggested: start with it and adjust after the first real course._
4. **Three things the blueprint doesn't mention:** the QR code for photos, the button "That's not right", and turning a photo of an exercise into a task. _Suggested: all three._
5. **The last step deletes the old Chats and learning results for good.** _Suggested: yes, but only after you have studied with the new tutoring._
6. **Does the build order fit?** _Suggested: yes. The chapter comes early because it carries the biggest risk._
