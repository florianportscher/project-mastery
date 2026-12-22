# Tutoring blueprint

How tutoring in Project Mastery behaves, from a Student's first minute with a topic to the exam. It describes behavior, not code. It is built ([#634](https://github.com/florianportscher/project-mastery/pull/634)); [tutoring.md](features/tutoring.md) says where each part lives.

**Decided by the maintainer:**

- It works for every subject and every kind of material. No rule here may fit only one subject.
- Old exams decide what matters most. A calculated Priority sets the order of learning, not the order of the Materials.
- There is no chat history. The AI teaches through one written chapter and improves it when the Student asks.
- The chapter stays close to the uploaded Materials and is written for this one Student.
- The AI is free in how it explains. A chapter has no fixed shape to fill in.
- After reading, the Student can add the new ideas to their one concept graph of the whole Course. It is an extra tool, not the core.
- Real Exercises come before tasks by the AI. Judging is fair, not harsh, and only what went wrong comes back.
- The app calculates no learning times and never promises that the Student will pass.
- The Knowledge map stays basically as it is.
- We start over: nothing of the old tutoring has to survive, and its docs, specs and ADRs are not input.

The details are proposals, and every number is a first guess.

## In short

Tutoring has one job: change what the Student can do **alone, later, without the AI**. Priority picks a few KCs (a KC is one thing to master, from the Knowledge map). Then the Student takes three steps:

| Step                      | The Student                                           | The AI                                         | In view         |
| ------------------------- | ----------------------------------------------------- | ---------------------------------------------- | --------------- |
| **1. Read**               | reads a short chapter and asks about it               | writes the chapter and improves unclear parts  | the chapter     |
| **2. Connect** (optional) | adds the new ideas to their graph of the whole Course | stays out of it, then shows gaps and mistakes  | their own graph |
| **3. Solve**              | solves real and exam-like tasks, today and later      | gives feedback, and as little help as possible | one task        |

When step 3 shows that an idea isn't clear, the Student returns to that passage of the chapter, and the AI improves it.

**A session** has one chapter. It starts with one or two quick questions about what comes next and a few tasks from earlier days, continues with the chapter and its tasks, and ends with what the Student can now do alone and when it comes back. A Student who arrives with their own question starts with that. A Student who already knows what comes next gets tasks instead of a chapter, until something needs one. A session that was stopped goes on at the same place.

## What to learn first: Priority

Old exams are the best sign of what matters in the real one. Priority is calculated from them by fixed rules, not judged by the AI. The same inputs always give the same order, and the app can say why: "in 4 old exam tasks".

Every KC gets a Priority from 1 to 3. Anything finer would only look precise. Exam points don't count, because they are often missing or wrong.

| What counts for a KC | How                                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| **Old exams**        | How many of their tasks test it                                                                    |
| **Similarity**       | The closer the real exam will be to the old ones, the more they count                              |
| **Other Exercises**  | How often they test it. This counts most when there are few or no old exams                        |
| **The Brief**        | What the lecturer stresses or leaves out                                                           |
| **Prerequisites**    | A KC comes before what needs it and counts at least as much, but is learned only as deep as needed |

The Brief asks for the similarity: almost the same, similar, or only a rough guide. If the Student doesn't know, the app takes "similar". If the real exam will be almost the same, KCs that no old exam tests come last.

**The highest Priority always comes first,** with much time as with little. The app doesn't calculate how long something takes or what still fits, because such numbers are unreliable.

**The goal:** the Brief asks roughly how much of the exam the Student needs. In one exam 40% is enough to pass, in another it takes 80%. The app marks in the plan where that goal roughly lies. If the Student doesn't know, it uses 70% to pass, 90% for a good grade and 100% for everything, and says that this is a guess.

## Every subject: what the Student must be able to do

Chapter and tasks depend on what the exam asks the Student to do, not on the subject. Most courses mix several kinds:

| The Student must                   | For example                               | The chapter shows                                     | The tasks                                                |
| ---------------------------------- | ----------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| **apply a method**                 | a balance sheet, an integral, a drug dose | Solved examples                                       | A new case                                               |
| **understand how something works** | inflation, the immune system              | Causes and effects on a concrete case                 | Explain it, or predict what happens if something changes |
| **judge or argue**                 | a legal case, an essay, a source          | The positions, and what makes an answer good          | Their own answer or an outline                           |
| **prove or derive**                | a theorem, a formula                      | How one gets to the idea, including what doesn't work | The key idea first, then the whole proof                 |
| **know by heart**                  | vocabulary, dates, anatomy                | No chapter, at most a short overview                  | Short questions that come back on later days             |

## 1. Read: the chapter

The AI turns the Materials into the textbook chapter that fits this Student best. All the effort should go into the subject, none into the text: no repetition, no decoration, the same terms and notation as the Materials, and every picture next to the words it belongs to. It speaks to the Student informally where the language has such a form, "du" in German.

### Close to the Materials

The AI changes a passage only as much as the Student gains from it:

| The passage is                                                | The AI                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------ |
| clear                                                         | keeps it, with its pictures                            |
| good but cluttered                                            | cuts and tidies it                                     |
| right but hard for this Student                               | keeps it and adds a note, a missing step or an example |
| bad: bare bullet points, confusing, spread over several files | rewrites or summarizes it                              |

Staying close is the main protection against mistakes, but no guarantee: rewriting can add some, and the Materials can contain some. Therefore:

- Every passage links to its pages.
- What the AI adds from its own knowledge is marked.
- If the Materials look wrong or contradict each other, the AI says so at that spot and never corrects them silently.

One check compares the chapter with the pages, and the AI fixes what it finds. The Student can already read meanwhile.

### As long and detailed as this Student needs

Two to four KCs that belong together are the baseline. The detail a beginner needs slows down someone who knows more, so prior knowledge changes it:

| The Student                        | The chapter                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------- |
| is new to it and lacks some basics | Fewer KCs in small steps. Refreshes the missing basics first. More solved examples |
| is new to it, with solid basics    | The baseline                                                                       |
| has seen it before                 | More KCs, compact: only what is missing or often confused                          |
| can already do it                  | No chapter, only a task that proves it                                             |

The AI judges this from earlier results and the Brief, and asks one or two quick multiple-choice questions if they say too little. They appear on the same page as the tasks. To save time, the Student can rate themselves instead. That is less reliable, but costs little: a rating only shapes the chapter and never counts as a result. The Student can also ask for "shorter" or "more detail" at any time.

### What usually helps

This is advice for the AI, not a form. It knows how to explain, and it decides what this content and this Student need. The whole chapter is visible from the start, and only the answers to its questions are folded away.

- **A rough overview** at the start: the question the chapter answers, its parts in order and what they build on.
- **The ideas, one after another.** Where the Materials explain an idea well, their order stays. Otherwise: the problem it solves, a concrete case, the idea in plain words, and only then its name and exact definition. A picture appears where it shows something words can't.
- **Small questions in between,** where the Student predicts, explains or works out something before reading on. Without this, a well-written text is easy to read and easy to forget.
- **Examples at the end:** one solved, and one whose last steps the Student fills in.

### Asking the AI

A text field is always there, and the Student can mark a passage first. Then two things happen:

1. **A quick reply** of two or three sentences. It disappears when the Student goes on, and one click brings the last one back.
2. **A better chapter,** if the question shows that the text was unclear or missing something.

| The Student writes                   | Quick reply                  | Change in the chapter                           |
| ------------------------------------ | ---------------------------- | ----------------------------------------------- |
| "Why does only the direction count?" | The reason in two sentences  | That passage is rewritten around a clearer case |
| "Can the eigenvalue be negative?"    | "Yes, then the arrow flips." | One sentence is added                           |
| "Is this in the exam?"               | The answer                   | None                                            |

**Rules for changing the chapter:**

- It changes only when the Student asks, when the check finds a mistake, or when step 3 shows a gap.
- Only the passage in question changes. Everything else stays word for word, so the Student keeps their place.
- A better explanation replaces the old one, so the chapter doesn't grow with every question.
- The last change is lightly marked, and a back button undoes it. Older versions are not kept.

Chapters stay. Together they form the **Summary**: one page for the whole Course, for looking things up, which says at the top what is still missing.

## 2. Connect: the concept graph

While studying, one easily gets lost in details and forgets how everything belongs together. This quick step keeps the big picture. It doesn't show whether the Student can solve an exam task, so it never replaces step 3.

There is one graph for the whole Course, and it grows. The chapter disappears, and its new ideas lie next to the graph. The Student adds them where they belong, groups them, connects them with the old ones and writes on each connection what it means: "is only stretched by the matrix, not turned" instead of just a line.

- **Always optional.** What was skipped waits for the next time.
- **The AI adds nothing while they work.**
- **Then it compares** the new part with the Knowledge map and the chapter: which connection is wrong, and which important one is missing. Often several solutions are right. The Student fixes the graph; the AI never edits it.
- **On a phone,** the graph can only be viewed.

## 3. Solve: tasks, today and later

The Student solves tasks from memory, with chapter and graph out of view. The ideas come back on later days, because only that shows whether they stuck.

**The task** is a real Exercise whenever there is one that fits, from an exercise sheet or an old exam. Otherwise the AI writes one that looks like them. Skills that writing can't show, such as speaking a language or working in a lab, are left out, and the app says so.

**On later days,** what is already solid comes back mixed: one task for several KCs, from a new angle each time. That saves time, and nobody learns a solution by heart.

**The answer** is given as in the exam, usually on paper with a photo, or typed.

**Feedback** says what is right, names the first wrong step and why it is wrong, and lets the Student fix it. An open answer, such as an essay, is compared with criteria the AI set before the task from the Materials and old exams. The AI says where it is unsure.

**It judges like a fair examiner.** A typo, a small calculation error or a forgotten side fact is named, but the idea still counts as right. In doubt, the milder judgement wins.

**Help** comes when the Student asks, and only as far as needed: a hint, a more concrete one, one step shown. The full solution is never refused, but a new task follows for what it gave away. A text field answers side questions, such as a forgotten definition, for free.

**The Mock exam** is a separate part of the app: an old exam the Student hasn't seen, with a timer, a serious interface and no help.

### What counts as learned

Every KC has a level. Only what the Student did moves it, never "got it".

| Level         | The Student                            | What comes next                         |
| ------------- | -------------------------------------- | --------------------------------------- |
| **New**       | hasn't solved a task yet               | The chapter, then tasks until one works |
| **With help** | solved a task with help                | A short question about what needed help |
| **Alone**     | solved one without help                | A task on a later day                   |
| **Kept**      | solved one without help on a later day | Mixed tasks, at growing distances       |

- **Only what went wrong comes back,** not the whole task with everything in it.
- Forgetting is normal: the KC goes back one level and returns sooner.
- After three failed tasks, the AI changes the approach: another explanation, smaller pieces or a missing Prerequisite.

How it is built is in the [technical design](tutoring-technical-design.md).

## What it rests on

Ids point to claims in the [research reports](https://github.com/florianportscher/project-mastery/tree/1cd7a951/docs/research), which were removed from the repo and stay in its history.

- **Old exams:** practice helps most when it asks for the same kind of thinking as the exam, but someone who only drills old tasks can miss what a new exam asks differently (STU-8, LS-34).
- **Staying close to the Materials:** in one small study, learners adopted about 65% of the false statements an AI gave them (LLM-11). AI tutors that worked had course material or solutions to check against (LLM-1, LLM-15).
- **Detail that fits prior knowledge:** across 60 experiments, beginners learned more with a lot of guidance (_d_ = 0.51), and those who knew more learned more with little (_d_ = −0.43) (LS-16).
- **The overview** helps a little: in [a review of 135 studies](https://files.eric.ed.gov/fulltext/ED171803.pdf), the average effect was 0.21 on learning and 0.26 on retention.
- **The graph** made organizing and chunking clearly easier when the maintainer studied for real exams. Building one helps more than studying a finished one (STU-12). It has to come from memory: in [an experiment with 80 students](https://learninglab.psych.purdue.edu/downloads/2014/2014_Blunt_Karpicke_JEDP.pdf), those who worked without the text did better a week later, whether they drew a map or wrote paragraphs.
- **Criteria for open answers:** with them, AI marks short answers about as consistently as people do. Essays are harder (LLM-16).
- **The rest:** text without extra load (UX-1, UX-3, UX-7), questions while reading (AM-15), solved examples and fading help (LS-15, LS-17, TUT-12), solutions followed by a new task (AM-12, LLM-2), later days and mixed tasks (LS-8, LS-10).
- **Not tested by any study we know:** a chapter that changes while it is being read. The rules for changes come from the finding that short interruptions make people lose their place (UX-21).
