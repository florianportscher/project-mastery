# Tutoring blueprint

How tutoring in Project Mastery behaves, from a Student's first minute with a topic to the exam. It describes behavior, not code. Nothing here is built yet.

**Decided by the maintainer:**

- It works for every subject and every kind of material. No rule here may fit only one subject.
- Old exams decide what matters most. A calculated Priority sets the order of learning, not the order of the Materials.
- There is no chat history. The AI teaches through one written chapter and improves it when the Student asks.
- The chapter stays close to the uploaded Materials and is written for this one Student.
- After reading, the Student can build a concept graph from memory. It is an extra tool, not the core.
- The Knowledge map stays basically as it is.
- We start over: nothing of the old tutoring has to survive, and its docs, specs and ADRs are not input.

The details are proposals, and every number is a first guess.

## In short

Tutoring has one job: change what the Student can do **alone, later, without the AI**. Priority picks a few KCs (a KC is one thing to master, from the Knowledge map). Then the Student takes three steps:

| Step                      | The Student                                     | The AI                                         | In view         |
| ------------------------- | ----------------------------------------------- | ---------------------------------------------- | --------------- |
| **1. Read**               | reads a short chapter and asks about it         | writes the chapter and improves unclear parts  | the chapter     |
| **2. Connect** (optional) | draws from memory how the ideas belong together | stays out of it, then shows gaps and mistakes  | their own graph |
| **3. Solve**              | solves exam-like tasks, today and on later days | gives feedback, and as little help as possible | one task        |

When step 2 or 3 shows that an idea isn't clear, the Student returns to that passage of the chapter, and the AI improves it.

**A session** starts with a task from an earlier day, continues with the next chapter and its tasks, and ends with what the Student can now do alone and when it comes back. A Student who arrives with their own question starts with that.

## What to learn first: Priority

Old exams are the best sign of what matters in the real one. Priority is calculated from them by fixed rules, not judged by the AI. The same inputs always give the same order, and the app can say why: "in 4 of 5 old exams, about 12 points each".

| What counts for a KC | How                                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| **Old exams**        | How many of them test it, and for how many points                                                  |
| **Similarity**       | The closer the real exam will be to the old ones, the more they count                              |
| **Other Exercises**  | How often they test it. This counts most when there are few or no old exams                        |
| **The Brief**        | What the lecturer stresses or leaves out                                                           |
| **Prerequisites**    | A KC comes before what needs it and counts at least as much, but is learned only as deep as needed |

The Brief asks for the similarity: almost the same, similar, or only a rough guide. If the Student doesn't know, it depends on how much the old exams repeat each other.

**The time left and the Student's goal decide how far they get:**

- **Enough time:** everything that counts, the most important first.
- **Little time:** the app suggests working backwards from the old exams. It starts with the kinds of tasks that keep coming back and bring the most points, and the chapter teaches only what they need.
- **Last days:** full exam tasks, and repairing what fails in them.

**KCs that no old exam tests:**

- If the real exam will be almost the same as the old ones, they come last. When time is tight, they are left out. The app shows what it leaves out, and the Student can bring it back.
- With only one or two old exams, they drop only slightly, because so few exams prove little.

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

The AI turns the Materials into the textbook chapter that fits this Student best. All the effort should go into the subject, none into the text: no repetition, no decoration, the same terms and notation as the Materials, and every picture next to the words it belongs to.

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

_Side note: a second check compares each passage with its pages. How it works is technical and comes later._

### As long and detailed as this Student needs

Two to four KCs that belong together are the baseline. The detail a beginner needs slows down someone who knows more, so prior knowledge changes it:

| The Student                        | The chapter                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------- |
| is new to it and lacks some basics | Fewer KCs in small steps. Refreshes the missing basics first. More solved examples |
| is new to it, with solid basics    | The baseline                                                                       |
| has seen it before                 | More KCs, compact: only what is missing or often confused                          |
| can already do it                  | No chapter, only a task that proves it                                             |

The AI judges this from earlier results and the Brief, and asks one or two quick questions if they say too little. To save time, the Student can rate themselves instead. That is less reliable, but costs little: a rating only shapes the chapter and never counts as a result. The Student can also ask for "shorter" or "more detail" at any time.

### How it is built

1. **A rough overview,** readable in under a minute: the question the chapter answers, its parts in order and what they build on. It only names the parts, so the Student knows what is coming and where to put it. The headings repeat those names.
2. **The ideas, one after another.** Where the Materials explain an idea well, their order stays. Otherwise: the problem it solves, a concrete case, the idea in plain words, and only then its name and exact definition. A picture appears only where it shows something words can't.
3. **Small questions in between.** Two or three times, the Student predicts, explains or works out something before reading on. The answer is folded away below. Without this, a well-written text is easy to read and easy to forget.
4. **Two examples at the end:** one solved, and one whose last steps the Student fills in.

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

- It changes only when the Student asks, or when step 2 or 3 shows a gap.
- Only the passage in question changes. Everything else stays word for word, so the Student keeps their place.
- A better explanation replaces the old one, so the chapter doesn't grow with every question.
- The change is marked, and the old version is one click away.

The chapter stays available afterwards, for looking things up.

## 2. Connect: the concept graph

This step organizes what was read: what belongs to which bigger idea, and how the ideas relate. That makes complex relations simpler and less abstract. It doesn't show whether the Student can solve an exam task, so it never replaces step 3.

The chapter disappears and the Student gets an empty surface, for every chapter anew. They place the ideas, group them, connect them and write on each connection what it means: "is only stretched by the matrix, not turned" instead of just a line.

- **Only when it helps:** the AI offers it when several ideas depend on each other, and the Student can always skip it.
- **The AI adds nothing while they work.** If they are stuck, it can name missing ideas, but never the connections.
- **Then it compares:** what is right, what is missing, which connection is wrong. The Student fixes the graph; the AI never edits it.
- **On a phone,** they draw it on paper and send a photo.

## 3. Solve: tasks, today and later

The Student solves tasks from memory, with chapter and graph out of view. The same kind of task comes back on later days, because only that shows whether it stuck.

**The task** looks like one from the exam. It says what is given, what to do, what the answer looks like and what may be used. When a kind of task comes back, it uses a new case, so that nobody learns a solution by heart. If there are enough old exams, one stays unseen for a final test.

**The answer** is given as in the exam, usually on paper with a photo, or typed.

**Feedback** says what is right, names the first wrong step and why it is wrong, and lets the Student fix it. An open answer, such as an essay, is compared with criteria the AI set before the task from the Materials and old exams. The AI says where it is unsure.

**Help** comes in steps, only as far as needed: where to look, which rule to use, one step shown, the full solution. The full solution is never refused, but a new task with the same idea follows, and only that one counts. Questions about what the task means are free.

### What counts as learned

Every KC has a level. Only what the Student did moves it, never "got it".

| Level         | The Student                            | What comes next                                     |
| ------------- | -------------------------------------- | --------------------------------------------------- |
| **New**       | hasn't solved a task yet               | The chapter, then a task with the definitions given |
| **With help** | solved a task with help                | A new task, without help                            |
| **Alone**     | solved one without help                | A task on a later day                               |
| **Kept**      | solved one without help on a later day | Mixed and real exam tasks, at growing distances     |

- Forgetting is normal: the KC goes back to With help and returns sooner.
- After three failed tasks, the AI changes the approach: another explanation, smaller pieces or a missing Prerequisite.

## Still open

- **Is the whole chapter visible from the start?** _Suggested: yes, with only the answers to its questions folded away._
- **Skills that writing can't show,** such as speaking a language or working in a lab. _Suggested: leave them out and say so._

Next, the specs for the rebuild are written from this document. The first real test is studying with the result.

## What it rests on

Ids point to claims in [docs/research](research/).

- **Old exams:** practice helps most when it asks for the same kind of thinking as the exam, but someone who only drills old tasks can miss what a new exam asks differently (STU-8, LS-34).
- **Staying close to the Materials:** in one small study, learners adopted about 65% of the false statements an AI gave them (LLM-11). AI tutors that worked had course material or solutions to check against (LLM-1, LLM-15).
- **Detail that fits prior knowledge:** across 60 experiments, beginners learned more with a lot of guidance (_d_ = 0.51), and those who knew more learned more with little (_d_ = −0.43) (LS-16).
- **The overview** helps a little: in [a review of 135 studies](https://files.eric.ed.gov/fulltext/ED171803.pdf), the average effect was 0.21 on learning and 0.26 on retention.
- **The graph** made organizing and chunking clearly easier when the maintainer studied for real exams. Building one helps more than studying a finished one (STU-12). It has to come from memory: in [an experiment with 80 students](https://learninglab.psych.purdue.edu/downloads/2014/2014_Blunt_Karpicke_JEDP.pdf), those who worked without the text did better a week later, whether they drew a map or wrote paragraphs.
- **Criteria for open answers:** with them, AI marks short answers about as consistently as people do. Essays are harder (LLM-16).
- **The rest:** text without extra load (UX-1, UX-3, UX-7), questions while reading (AM-15), solved examples and fading help (LS-15, LS-17, TUT-12), solutions followed by a new task (AM-12, LLM-2), later days and mixed tasks (LS-8, LS-10).
- **Not tested by any study we know:** a chapter that changes while it is being read. The rules for changes come from the finding that short interruptions make people lose their place (UX-21).
