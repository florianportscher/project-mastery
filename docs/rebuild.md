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

A Course prepares itself once every Material is read, and the Student plans it with the tutor (`features/tutoring`). When Materials come, change or go after that, the topics are updated by themselves and keep what the Student did.

## What the prototype is

A few plain text files per course are the whole memory: the transcribed material, `toc.md` (topics, how they connect, notes on the student), `student.md` (exam, goal, plan), `log.md` (one line per answered task with its next review date) and the chapters. One agent leads the session with five tools: search, read, python, write, check. Code guarantees only what must never depend on a model: each chapter is checked before it is shown, each answer is judged separately, each graded task is logged. Prompts are text files; model and effort are set per step.

Keep that simplicity. The map that was removed had 49 tables and tens of thousands of lines, because the code decided what a model decides better.

## What it has shown

- **One separate check per answer is enough on calculating tasks** (36 of 36 verdicts right), but it rejected right answers where several are defensible, in law and marketing: it held on to the prepared solution. Not solved yet.
- **For chapters only the stronger model's check found serious errors.** The cheap model read the false sentence and saw what ought to be there. About one chapter in four still had a serious error afterwards. A rule that an example suggests but that is false in general passes every check.
- **A list of topics fails by what is retold and what the model has to hold at once.** On a real course of 658 pages the first version in the app made 190 topics and the second 81, still with too many errors. Both retold the course first and made the topics from that text, lost what a lecture prints about its own structure, and let one call sort hundreds of drafts, which came out differently each time. So a call now sees one lecture as it is written and answers with the numbers of its passages, and what stands between the lectures is decided from one line per topic.
- **Repairs and late sentences are where errors enter:** what is rewritten after the check needs a check too.
- **Judge all attempts at a task together,** or a repaired answer can never become right.
- **Feedback gives the solution away unless told how not to:** quote the wrong step, say what is right, leave the repair to the student.
- **Caching carries the cost.** About 85% of the tutor's input came from the cache, because a running conversation is only appended to.

From the maintainer's first session: show a cutout of a figure, not the whole page; keep the chapter in view after a question; more drawings where they help, less text; say why a topic matters and what it connects to.

## Open decisions for the maintainer

1. Whether students may upload their lecturers' slides to an outside provider, and how photos and learning data are protected, before the first real user.

## Decided by the maintainer (29 December 2026)

- A Course may cost $5 (`AI_COURSE_LIMIT_USD`).
- Every call uses `meta/muse-ember-1.1`, and the app knows no other model (dictation has its own since 31 December 2026). So only code checks a chapter for errors: this model finds few of its own, and only a stronger one found the serious ones in the prototype ([below](#order)).
- The memory of a Course stays plain text, one row per file (`course_files`). Only answered tasks get a table, so that due reviews and statistics are easy.
- No old exam is locked by itself. The tutor asks in the briefing which one is worth most as a rehearsal at the end; the Student can keep one, several or none.
- A developer flag per user opens a view of everything underneath, readable for a human: what went into a model, what came out, what happened before what, what is stored, what it cost. It shows only that user's own data, and covers solutions and the locked old exam until they are uncovered.
- Prompts, models and efforts change often, so switching them must be quick.

## What the preparation has to do

Agreed with the maintainer on 30 December 2026, after the topics of their real course were still not good. **Built.**

It exists for the tutor and makes five things. Everything else is made when a topic is opened, or not at all:

- **the topics** in the order to learn them, each pointing to its passages;
- **the tasks:** one line for each question of the exercises and old exams, with its points and its place;
- **what each topic directly builds on** (added on 31 December 2026), because a foundation that no exam asks for by itself looked unimportant to the plan;
- **what each exercise is worth,** in a few groups (added on 31 December 2026), because most exercises on slides are quick checks, and some are as good as an exam task;
- **the topic of each exam question,** because the plan has to know what the exam asks most. The exercises for a topic the tutor picks from the list itself.

**The first rule: every step needs a good reason.** Each one adds errors and moves away from the original. It also takes time at the start, and costs money for topics that nobody may ever study.

- **Point to the original, don't retell it.** Code can check a pointer (it exists, nothing is left out) but not a retelling, and a pointer is short, while output is about 80% of the cost.
- **A topic keeps its identity.** Its answers, chapter and reviews stay with it, whatever is uploaded later.
- **Nothing goes missing silently.** Every passage belongs to a topic or is visibly set aside. The tutor can search its way around a wrong pointer, but nobody notices a topic that isn't there.
- **A topic fits one session:** one question with two or three ideas, in every kind of material. Code sets no number per lecture or page, only a safety limit by the amount of material. What a chapter leaves out of its topic, it says.
- **What the lecturer prints about the structure comes first:** a plan of the course, an agenda, goals, a table of contents. Many materials print none, so it must work without.
- **The order of the uploads never changes the result.** Code puts the Materials in a fixed order before a model sees them. The order of the course comes from what they say: printed plans and numbers, otherwise what builds on what. A Student may sort by hand but never has to, and then that counts.
- **What is uploaded late is treated like what came first.** The work on one Material depends on no other. Only a small last step looks at all of them, and is done again each time. A finished topic that gets new passages stays finished and is marked "new material"; what is really new becomes a topic of its own.
- **One error can be repaired by itself,** without preparing again.
- **A printed solution belongs to its question,** wherever it stands: right below, at the end of the file or in another file, and whichever was uploaded first. An exam that is kept for the end keeps its solutions with it.
- **Any mix works:** only slides, one long script, a whole course in one file of 1,000 pages, scans, a corrected version of a file, no old exam (the weights are a guess then, and the app says so). No single call grows with the Course without a limit.
- **It starts by itself.** Reading and preparing one Material begin with its upload. When all are read, a countdown of about a minute runs before the last step, with "Start now" and "Wait, more files are coming". A new upload starts it again.

**What the Student sees** (decided on the same day):

- How often a topic is asked is shown only once the plan is confirmed, because the Student first says which old exams and exercise sheets are relevant (31 December 2026). It is a count, "In 3 of 4 old exams · 5 exercises · 2 small ones", and no share of points, which many exams and most sheets don't print. Only the tutor sees points.
- A topic that others directly build on says so below that, also once the plan is confirmed: "Foundation for 5 topics · what builds on it is in 3 of 3 old exams". The first number counts direct links, the second follows them to the end. The calls about a topic are told the same (1 January 2027).
- What the materials announce for the coming exam goes before the old exams in the briefing, because those can't show what is new. The tutor's plan names it first (`new_in_exam`), and code refuses a plan that treats a topic named there briefly or leaves it out (1 January 2027).
- What an exercise is worth depends on the exercise and not on where it stands. The Student sees the groups in the briefing, with their size and what is suggested, and can change what each counts (31 December 2026).
- The topics are grouped by lecture.
- A lecture that a printed plan announces and that isn't uploaded stands in the list as "no material yet", with how often it is asked. No topic is invented from exam questions. Those that fit nowhere get one line: "not covered by your materials".
- When a file with a known name is uploaded, the app asks "New version of this file?", and progress moves over to it.
- The maintainer's course on staging is prepared from scratch once, which deletes its plan, answers and chapters.

**Aims:** under $0.05 for a course of 650 pages, and the topics are there within a minute after the last Material is read. **The test:** the same Materials, all at once or week by week, give nearly the same topics.

### How it works

The answers of the calls are kept in `course_files`, so a call is paid once for the same text and the same prompt, unless a second one starts while the first is on its way. The result is `map.json` (`domain/course-map.ts`).

1. **For each Material, as soon as it is read** (`follow-material.ts`): `find_parts` finds where each lecture, sheet, exam and document of solutions starts, from the first words of every passage. `cut_topics` divides one lecture into topics, `list_tasks` lists the questions of one sheet or exam. Code puts every passage that a call forgot into the topic before it, and cuts a very long part at its headings, so a call that reads the text gets no more than a portion.
2. **For the whole Course, after the countdown** (`prepare-course.ts`): `join_parts` puts the lectures in order and names what is taught twice or announced and which topics build on which (`needs`), each link with what the later topic uses from the earlier one, because without that an overview became the foundation of nearly everything (a course from before gets the new links with its next update), `place_questions` finds the topic of each question, `group_exercises` the group of each exercise, `grade_exercises` what it counts, `match_solutions` the question of each solution. They see one line per topic (with its terms) or question of the Course, and of the pages only the exam, the sheet or the solutions they are about. A question that an answer forgot is asked about again. The Student reads the names of the groups, so `group_exercises` gets nothing of an old exam. Only `grade_exercises` does, whose answer is numbers and weights, and never one that is kept for the end or not relevant. A sheet that prints a kept exam is sent to neither, and is sorted with the first update after it is open. Both get at most 100 exercises at a time, one line each, and `grade_exercises` 60 questions of the old exams. When they give nothing usable, the preparation goes on: a known exercise counts as it did, a new one like its group, or fully, as all did before there were groups, when that isn't measured either. The briefing then says so, and the next update asks again. Then code looks at the passages once more (`checked-map.ts`): which exams are printed twice, so that a kept one is kept whole, and what no question or solution points to, which the developer view shows.
3. **The start:** the run that follows a Material sees that the Student said "Wait", and ends. Files on their way count like files being read (`preparations.progress`), so an upload that fails only starts the countdown again.

### When Materials come, change or go

The stored `map.json` is the truth about every Material in it. An update asks about the parts and topics of new Materials only, then does the step for the whole Course once more. It starts by itself like the first preparation, when the Materials that the topics were made from (`preparations.material_ids`) are not the ones that are there. The topics stay in use meanwhile.

- **Numbers last.** A part, a topic or a document keeps its number for good, and a number that is gone is never given again (`map.last`): sessions, chapters, tasks and the plan point to them.
- **A late file.** `join_parts` sees the known topics beside the new ones. A new one that teaches the same as a known one joins it, and its passages get the time (`added`). They are "new material" until the Student has seen them (`sessions.materials_seen_at`). Two topics that the Student already knows as two are never made one.
- **A deleted file.** Its topics go, except those that the Student began: they stay without passages, with everything that was done, and nothing new is taught from them. The part stays as `gone`, so the same file uploaded again takes its old numbers. An exam or a sheet is known again by a sketch of its text, whatever its title, and by its title only when there is no text to compare: two exams may have the same one.
- **The groups of exercises** (`domain/exercise-groups.ts`) keep their ids, and `plan.json` holds what the Student decided under them (`groupWeights`), because questions are numbered anew each time. A decision holds until the Student changes it, for every exercise of the group except those with nothing to solve. It is about these too when the group had nothing else as the Student decided (`wholeGroups`). So an exercise keeps its group as long as its file is there, and in a new version of the file when code finds the same task by its text. A very short task that is described in other words isn't found, and a file that is deleted and uploaded again is sorted anew. What it counts by itself can change: all are graded again when an old exam is new, because it is another measure, and that is tried again with the next update when it gave no answer for some (`gradeAgain`).
- **A new version** (`materials.replaces_id`, `domain/new-version.ts`). The old file is used until the new one is read. Then parts and topics get the numbers of the old ones with which they share the most text, the page references in chapters and tasks move to the new pages, and the old file is deleted.
- **An exam kept for the end stays closed.** What prints its tasks (`copies`) or its solutions (`solves`) is remembered with the part, and also which files are gone (`deleted`), because a later look can miss it and a deleted text can't be compared. What it `asked` is kept too, so solutions that come only after it was deleted are still matched to it. The Student can let it go in the briefing.
- **Work that ends after an update.** The map records which pages moved (`moves`), and a chapter, a passage or a task that was begun before catches up when it is stored. `store_course_files` writes only when nothing it rests on has changed since it was read.
- **A change by hand** (`changeTopics`). The Student says in their own words what should be different about one lecture's topics. `cut_topics` gets the topics so far and the wish. Only the questions of topics that changed are placed again, and no later update undoes it, unless the file itself is replaced.

Not built: putting the lectures in another order by hand, moving a topic to another lecture, and writing a chapter again for new material.

Known limits:

- What a topic builds on is asked only for the whole Course: a single lecture without a printed plan has none, and topics made by a change by hand get theirs with the next update.
- Not tried with the real model yet: a new version of a file, and an update of a large course.
- A deleted exam that comes back as a new file isn't recognised when it has hardly any text, when a new scan reads very differently, or when it was deleted before the first update that stored sketches. "Replace the old one" works for the first two.
- Solutions that `match_solutions` once connected to a kept exam by mistake stay closed until the Student lets the exam go.
- When the Student calls an old exam not relevant, the exercises that were measured by it are graded anew only with the next new exam.
- A map from before there were exercise groups gets them with its next update or change of topics. Until then every exercise counts fully.
- A renamed Material keeps its old name on the Study page and in page links, because chapters name pages by it.
- When a file is replaced, an earlier wish for the topics of its lecture has to be repeated.
- What builds on what differs a little from run to run: of 3 on the real course, one missed a link that only a calculation shows, and one built two topics on the introduction of a chapter (#727).

### Who decides what a call sees

| Kind of call                    | Context                                                                                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The tutor in a conversation     | Code gives a starting package: the topic's passages and exercises, a short list of what the Course contains, and what is known about the Student. The tutor can search and open everything else. |
| Making a task or a chapter      | The same package and the same freedom.                                                                                                                                                           |
| Checking an answer or the facts | Fixed by code: the task, the answer and the very passages the task or chapter was made from. A check must not depend on a model deciding to look.                                                |

Money doesn't decide this: a round of looking something up takes about 2 seconds and $0.001. The package is there because the model fills a gap more readily than it looks. A search result says which topic a passage belongs to and whether the Student had it.

## Order

One session and one pull request each, or a few small ones. **Next:** the four pull requests [after the second real topic](#next-after-the-second-real-topic), then photos of handwriting (small), then step 4.

1. **Developer view** (`features/developer`). **Built.** Runs, AI calls, events, both costs, and for the own account another prompt, model or effort per task from the next call on (`ai_task_settings`, applied in `meteredStream`). "Clear data" takes a course back to an earlier step (`clear_course_data`): a later step that stores something of its own adds it there. Every new task of the tutoring shows up by itself; its answers are covered as a whole until its own open labels are in `OPEN_LABELS`, a new kind of run needs its name (`RUN_TITLES`), and the task's defaults go into `task-defaults.ts`. The types demand its explanation (`task-texts.ts`); its place in a run's steps goes into that run's story (`parse-story.ts`, `preparation-story.ts`, `topic-story.ts` for a topic, `session-story.ts` for the planning and the questions), and the story's test fails while a call has no step. A new event of the Student needs its words in `DID` (`moments.ts`), or their waiting after it isn't shown. A new heading in a prompt goes into `prompt-headings.ts`: only those may stand outside a cover. A task that is taken out keeps its explanation in `RETIRED` (`topic-texts.ts`), because old runs still show it. Calls that go on from each other are shown as one conversation, which `lib/ai/conversations.ts` works out from the messages that were sent; nothing is stored for it.
2. **Daily backup of staging** (`tools/staging-backup`, [ADR 0035](adr/0035-daily-backup-of-staging.md)). **Built.** A timer copies it to the maintainer's VM every day, never to GitHub, and `restore` puts a backup back.
3. **One topic from start to end** on the real course. Ugly is fine. Four pull requests, then a small one for photos of handwriting:
   1. Preparation and briefing. **Built,** and the preparation built anew ([above](#how-it-works)), also for Materials that come, change or go later. The briefing makes `plan.json`, which the Student confirms. It names the old exams kept for the end, as parts and not as Materials, because one file can hold a whole course: no later step may give their tasks or solutions to a model or show them.
   2. First try and chapter. **Built.** One session per topic (`sessions`, kind `topic`) with one workflow (`learn-topic.ts`) for everything the tutor does there; the page polls. The task is solved by another call before it is given, and the answer is judged by a third, which also writes the feedback without the solution. Where an exercise or its solution sits on a page with a figure, these three calls get the page as a picture, and the figure a task needs is shown under it, never from a page that prints a solution. A right answer finishes the topic. Otherwise the tutor writes a chapter on the whole topic: choose passages, plan and calculate with Python ([ADR 0036](adr/0036-python-in-a-closed-process.md)), write, read as the Student, and write again if the reader got stuck. The Student marks a passage as unclear, wrong or too long, and it is rewritten or defended. Tasks and answers are in `tasks`, chapters in `course_files` under `chapters/`. Not taken from the prototype: matplotlib drawings, looking at the finished drawings as pictures, a second look at an answer.
      - **Changed after the maintainer's first real topic** (31 December 2026). That chapter took 200 seconds, went deep into one of 14 slides, began with an example without saying what the topic is, and read like notes. Now:
        - **The plan covers the whole topic.** It lists every idea of the passages and says which part explains it or that it is left out, which the chapter's last line names with the page. "Briefly" means all ideas in short form. The Student's mistake gets one part and isn't the subject.
        - **The chapter opens with the topic:** what it is about, how it follows from the course, why it matters, which question it answers. The step that looked for a case first (`chapter_case`) is gone; an example now comes where an idea needs one.
        - **The plan speaks in whole sentences and has no word limit,** because the writer keeps its wording. To be changed: [that made the chapter sound artificial](#2-chapters-that-sound-like-a-person-and-questions-to-explain-along).
        - **The passages are chosen while the Student tries the first task,** and again only if the Materials or the plan changed since (`chapters/<topic>-choice.json`).
        - **The check of the facts is off** (`OPTIONAL_TASKS`): it took a third of a chapter's price and time and found one small thing. A developer switches it on under "Models and prompts", also for another model. It is meant to come back with a better model that Courses can afford. Until then a chapter can hold a false sentence that nobody marked.
   3. Asking the tutor anything on a topic's page. **Built,** before the rest (decided on 30 December 2026). One conversation per topic (`sessions`, kind `question`, `answer-question.ts`), beside the work on the topic, so a Student can ask while a chapter is written.
      - **What it is sent** is one text (`questionStart`) with the topic's passages, the chapter, the task and its state. The stored conversation goes on while that text is the same. When it changes, the conversation starts anew with the earlier messages as text, so nothing a tool showed before outlives a task that opens or an exam that is kept. What was said before an exam was kept is left out then, because it may quote the exam.
      - **Decided on 31 December 2026:** any question asked while the task is open, or still being looked for, counts as help, and solving it then doesn't finish the topic (step `helped`). Of the open task the tutor only gives hints, and it isn't sent a solution. For other exercises it gives a hint first and the whole solution when asked again.
      - Its replies have no separate check: it names the page, calculates with Python, or says that something isn't in the material.
      - Not built: what a Student asked has no effect on the chapter yet.
   4. Explaining from memory, and new tasks with feedback. **Built.** After the chapter the topic goes through the steps `explain` and `practise`; all of it are rows in `tasks`, told apart by `kind`.
      - **Explaining** (`check_explanation`): the chapter is out of sight, the tutor asks back at most twice (`MAX_EXPLANATIONS`), and the same turn then finds the new task, while the Student reads what was said.
      - **A new task** (`next_task`) knows the chapter and everything done in the topic. It stays open after a wrong answer: the answer moves to `tasks.earlier`, and all of them are judged together. Giving it up shows the prepared solution, which the database hands out only then (`given_up_solution`).
      - **Decided on 31 December 2026:** explaining can be skipped, and gaps never block the topic, they shape the next task. A corrected answer counts as solved with help, and so does a task during which the chapter was opened. The chapter stays shut while an answer is checked, and a task that is left open keeps these rules. An answer that was only unclear costs nothing.
      - **Dictation** (`features/dictation`) in every text field of more than one line. Browsers record WebM, which the model doesn't read, so the server rewraps it ([notes](agents/notes/dictation.md)).
      - A topic is finished after one task solved without help. Until then a topic that was left after its chapter, or a task solved with help, counts as done when the next topic is chosen (`nextTopic`). Step 4 has to bring these back.
4. **Reviews, practice, the old exam and the calculated plan.** They never ran with real replies in the prototype.
5. A course that doesn't calculate, and one with slides only.

## Next: after the second real topic

The maintainer prepared their course again and studied the same topic on 1 January 2027, then decided what follows with Claude. Number 1 is built. Build the rest in this order, one pull request each. Every point below is decided; where it says "check", the way is open.

What the run showed, against the one of 31 December:

|                      | Before     | Now                                                          |
| -------------------- | ---------- | ------------------------------------------------------------ |
| Wait for the chapter | 3 min 30 s | 1 min 30 s, of which 15 s because the first task was skipped |
| All waiting          | 4 min 22 s | 2 min                                                        |
| Price of the topic   | $0.031     | $0.015                                                       |
| Chapter              | 419 words  | 981 words, although "briefly" asks for 500 to 800            |
| Pages it cites       | 4          | 11, and it names the others as left out                      |

"Far far better than before", said the maintainer, "but it reads somehow artificial". To look at it: `pnpm -s agent trace --staging` lists both topic runs, `trace <run> --staging` tells them and names their calls, and `try <call> --staging` repeats a call with the prompts of the checkout. It is real course material: nothing of it goes into this repo, an issue or a pull request.

### 1. A page link opens its page (built)

The dialog has a height of its own now, so the PDF viewer scrolls and draws only the pages near the cited one; `e2e/page-link.spec.ts` holds it. What is left of the wait is the download: PDF.js loads the whole file before it shows a page, because the answers of Supabase Storage don't let the browser read `Accept-Ranges` (no `Access-Control-Expose-Headers`), so it never asks for a part. That was seen on the local Supabase; on staging only an error answer was looked at, which lacks the header too. With an invented file of 21 MB at 50 Mbit/s the page came after 4.1 seconds instead of 5.1. That belongs to "Fast" in number 4.

### 2. Chapters that sound like a person, and questions to explain along

**The chapter**

- **The writer writes.** 56% of the chapter stood word for word in the plan, because the writer is told to keep the plan's sentences, and the plan squeezes them into blocks. The plan now gives facts, numbers, order, examples and reasons, and the wording is the writer's. Before, a plan in keywords led to a chapter in keywords: so the writer is told that the plan is raw material. Try two or three versions on the recorded input of that run and let the maintainer compare the finished chapters privately, without saying which is which, before the pull request.
- **No highlighted sentences.** The form `>>` goes, from the prompts, their example and the page. The form asked for up to one per part, so each part got one that only repeated the text, and not always rightly. Stored chapters that hold one still have to open: show it as a normal sentence or leave it out.
- **Not every topic is a recipe.** Each chapter ended with numbered steps and a worked example, which made an introduction sound like an exam. The plan now says which kind the topic is. An **overview** introduces a field and has nothing to calculate or derive: a short tour of 400 to 600 words in a lighter tone, which says where each idea comes back later in the course, as far as the material prints it. It has no list of steps and no worked example. Any other topic keeps both, if its exercises ask for a procedure. A topic with an exercise that counts fully is never an overview.
- **Pictures of the material** (`[[show: …]]`) where a page has one that helps. This chapter had none although most of its pages had a figure.
- **Length:** the code forces a second version only above 1,000 words (`mostWords`), so 981 went through. Bring limit and target together.
- **The reader** (`chapter_reader`, 27 s) goes for a topic that is treated briefly and for an overview. For the others its small findings are applied too: it had proposed four sensible cuts, and the code threw them away because none was serious. Trap: its quotes are often half a sentence, so a cut by code can leave a broken one.

**The question of a topic**

- `cut_topics` wrote a question that the pages don't answer, and the plan noticed it (`WHAT THEY LEAVE OPEN`). A topic's question has to be answerable from its own passages and cover what they teach. This counts from the next preparation on. An existing topic keeps its question, so the chapter has to answer the part that can be answered and say what the material leaves open.

**Explaining from memory**

- **Two to four guiding questions** stand above the one text field from the start, below the topic's question, which alone was too coarse to think along. They are there so that the Student doesn't forget a part, and must not make remembering easier: each names a theme, never a term the Student should recall, never how many things there are, never a part of the answer. One field, because explaining how things hang together is the exercise.
- The plan makes them, one for each main part, and they are stored next to the chapter (a file under `chapters/`, so that "Clear data" takes it along). A chapter from before has none and works as today.
- **The listener judges by the same questions.** `check_explanation` called an explanation complete that left out half of the topic, after "it is no list" had been added to stop it from asking for one term after the other. Complete now means: the main idea of each guiding question is there and nothing is false. It still never asks for single terms.
- **An overview is finished by a complete explanation,** also when the tutor had to ask back, without a new task. When the explanation is skipped or not complete at the end, a new task follows as today. The Student can ask for one anyway.

**The new task**

- `next_task` made nearly the chapter's worked example again, with another setting and the same question. "Looks different from the chapter's examples" wasn't enough. It has to differ in what is asked or in the case that is to be recognised, not only in its story. Compare on recorded calls of both runs: the one of 31 December was a good one.

### 3. Answer fields that follow the task

- **Seen:** the task asked for several things about two systems, and there was one empty field. The maintainer typed the labels again to show what belongs where. That costs effort that teaches nothing, and parts get forgotten.
- **Every task,** the first one too, gets a field for each thing it asks for, grouped like the task (two systems with three questions each are two groups of three). A task that asks for one thing keeps one field.
- **The fields must not help with the content.** A label uses only words of the task's text, which code can check: one that doesn't pass falls back to one field. Where splitting would show something the text doesn't say, such as the steps of a calculation or how many reasons there are, it stays one field. An exercise of the material is still copied word for word; its fields only follow its printed parts.
- The call that writes the task (`try_task`, `next_task`) also gives the fields. The checking call gets the answer with its labels and can say for each field whether it is right, so the feedback stands at the field and what was right stays filled in for the next try. Feedback still never gives the solution away.
- Dictation works in each field. Everything is kept on a reload after sending, also for the earlier answers in `tasks.earlier`. Tasks from before have no fields and look as today. Needs a migration for `tasks`.
- Try the prompts on: a task with several parts, a calculation in one piece, "name the advantages of …", and a question with options.

### 4. The material beside the chapter

- **Why:** the Student should be able to compare the chapter with the original at any time. That also softens the effect of a bad chapter, while the check of the facts is off.
- **The right column gets two tabs, "Material" and "Tutor".** Three columns would be too narrow. On a phone the material opens as a sheet over the page.
- **A page link in the chapter** opens that page in the tab, without covering the text. All pages of the topic are marked and can be reached with one click each, also the ones the chapter left out, and the Student can scroll on through the whole file. A topic can have pages in several files.
- **Fast:** the file loads while the Student begins to read, not at the first click.
- **What stays closed:** pages of an exam that is kept for the end (`isOpenPage`) are not shown, also when scrolling past them: a placeholder says why. While the Student explains from memory the material is shut like the chapter. While a task is open it is shut too; opening it counts as help, as with the chapter, and the page that prints the task's solution stays closed.
- The pane from before the rebuild is a start: `git show before-rebuild-2026-12-27:src/features/courses/components/source-pane.tsx`, with `pane-divider.tsx` and `hooks/use-source-pane.ts`.

## On the shelf

Working parts that nothing uses now are in the tag [`before-rebuild-2026-12-27`](https://github.com/florianportscher/project-mastery/tree/before-rebuild-2026-12-27); take one from there before you write it again (`git show before-rebuild-2026-12-27:<path>`):

- the pane that opens a cited page beside the text (`source-pane`); a chapter opens it in a dialog until [the material stands beside it](#4-the-material-beside-the-chapter)
- streaming replies with stop, retry and error messages (`features/brief/server/handler.ts`), and the chat components in `components/ai-elements`
- metered calls that return text or objects without streaming, and the 80% notice of the Daily limit (`features/usage`)
- days in the Student's time zone (`lib/time-zone*`)
- the graph with React Flow and ELK
- the waiting and error states, and the page frame with a footer or a full canvas (`components/`)
- `agent up --standalone`
