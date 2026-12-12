# Tutoring blueprint

How tutoring in Project Mastery behaves, from a Student's first minute with a topic to the exam. It describes behavior, not code. Nothing here is built yet.

**Decided by the maintainer:**

- **It works for every subject and every kind of material.** No rule here may fit only one subject.
- **Old exams decide what matters most.** A calculated Priority sets the order of learning, not the order of the Materials.
- There is no chat history. The AI teaches through one written chapter and improves it when the Student asks.
- The chapter is grounded in the uploaded Materials and stays close to them, from light tidying up to a complete rewrite where they are bad.
- It is written for this one Student: their prior knowledge decides how much it covers and in how much detail.
- After reading, the Student can build a concept graph from memory, starting empty each time. It is an extra tool, not the core.
- The Knowledge map stays basically as it is.
- We start over: nothing of the old tutoring has to survive, and its docs, specs and ADRs are not input.

Everything else is a proposal, and every number is a first guess.

## In short

Tutoring has one job: change what the Student can do **alone, later, without the AI**.

| Step                      | The Student                                     | The AI                                         | In view         |
| ------------------------- | ----------------------------------------------- | ---------------------------------------------- | --------------- |
| **1. Read**               | reads a short chapter and asks about it         | writes the chapter and improves unclear parts  | the chapter     |
| **2. Connect** (optional) | draws from memory how the ideas belong together | stays out of it, then shows gaps and mistakes  | their own graph |
| **3. Solve**              | solves exam-like tasks, today and on later days | gives feedback, and as little help as possible | one task        |

When step 2 or 3 shows that an idea isn't clear, the Student returns to that passage of the chapter, and the AI improves it.

## What to learn first: Priority

Not everything in the Materials matters equally for the exam, and old exams are the best sign of what does. So the Student learns by Priority, on purpose not in the order of the Materials.

**Priority is calculated by fixed rules, not judged by the AI.** The same inputs always give the same order, and the app can always say why: "in 4 of 5 old exams, about 12 points each". These things count for a KC:

| What counts         | How                                                                                                                                                                                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Old exams**       | How many of them test it, and for how many points                                                                                                                                                                                                    |
| **Similarity**      | The Student says in the Brief how close the real exam will be to the old ones: almost the same, similar, or only a rough guide. The closer, the more the old exams count. If they don't know, it depends on how much the old exams repeat each other |
| **Other Exercises** | How often they test it. This counts most when there are few or no old exams                                                                                                                                                                          |
| **The Brief**       | What the lecturer stresses or leaves out                                                                                                                                                                                                             |
| **Prerequisites**   | A KC counts at least as much as what needs it, and comes before it. It is learned only as deep as that requires                                                                                                                                      |

**The time left and the Student's goal decide how far down the list they get:**

- **With enough time,** they learn everything that counts, the most important first.
- **When time is tight,** the app suggests working backwards from the old exams. It starts with the kinds of tasks that keep coming back and bring the most points, and the chapter teaches only what such a task needs. The rest is left out, and the app says so.

**So that the bet doesn't go wrong:**

- One or two old exams prove little. A KC they don't test drops only slightly.
- The Student practices a kind of task on new cases, not one old solution by heart.
- If there are enough old exams, one stays unseen for a final test.
- The Student can always move something up or skip it.

## 1. Read: the chapter

The AI turns the Student's Materials into the textbook chapter that fits them best. All the effort should go into the subject, none into the text: no repetition, no decoration, the same terms and notation as the Materials, and every picture next to the words it belongs to.

### From the Materials to the chapter

The AI changes a passage only as much as the Student gains from it. One chapter usually mixes all four:

| The passage in the Materials is                               | The AI                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------ |
| clear                                                         | keeps it, with its pictures                            |
| good but cluttered                                            | cuts and tidies it                                     |
| right but hard for this Student                               | keeps it and adds a note, a missing step or an example |
| bad: bare bullet points, confusing, spread over several files | rewrites or summarizes it                              |

**Staying correct.** Students believe a confident mistake, so closeness to the Materials is the main protection. It is no guarantee, because rewriting can introduce mistakes and the Materials can contain some. Therefore:

- Every passage links to the pages it comes from.
- What the AI adds from its own knowledge, such as an example or a missing explanation, is marked as added.
- If the Materials look wrong or contradict each other, the AI says so at that spot and never corrects them silently.

_Side note: a second check compares each passage with its pages. How it works is technical and comes later._

### How much and how detailed

Two to four KCs that belong together are the baseline. Prior knowledge moves it, because the detail a beginner needs slows down someone who knows more:

| The Student                        | The chapter                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| is new to it and lacks some basics | Fewer KCs in small steps. Refreshes the missing basics first. More solved examples    |
| is new to it, with solid basics    | The baseline: one concrete case per idea, then its definition                         |
| has seen it before                 | More KCs, compact. Only what is missing or often confused, then straight to the tasks |
| can already do it                  | No chapter, only a task that proves it                                                |

The AI judges this from earlier results and the Brief. If they say too little, it starts with one or two quick questions. To save time, the Student can skip them and rate themselves instead, from "new to me" to "I can do this". That is less reliable, but a wrong rating costs little: it only shapes the chapter and never counts as a result, and the first task shows the truth. The Student can also say "shorter" or "more detail" at any time.

### How it is built

**It opens with a rough overview,** readable in under a minute: the question the chapter answers, its parts in order, and what they build on. The Student knows what is coming and where to put it. The overview only names the parts, and the headings repeat those names. How the parts relate in detail is left to the text and to step 2.

**Then it explains each idea.** Where the Materials already do that well, their order stays. Otherwise:

1. The problem the idea solves.
2. A concrete case, such as a calculation, a patient, a court ruling or a historical event, with a picture only where it shows something words can't.
3. The idea in plain words.
4. Its name and exact definition, each part tied to the case.

**The Student does something while reading.** Two or three times, the text asks them to predict, explain or work out something before they read on. The answer is folded away below the question. Without this, a well-written text is easy to read and easy to forget.

**It ends with examples:** one solved, and a second one whose last steps the Student fills in.

### Different kinds of content

The chapter and the tasks depend on what the Student has to be able to do in the exam, not on the subject. Most courses mix several kinds:

| The Student must                   | For example                               | The chapter                                           | The tasks                                                |
| ---------------------------------- | ----------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| **apply a method**                 | a balance sheet, an integral, a drug dose | Solved examples                                       | A new case                                               |
| **understand how something works** | inflation, the immune system              | Causes and effects on a concrete case                 | Explain it, or predict what happens if something changes |
| **judge or argue**                 | a legal case, an essay, a source          | The positions, and what makes a good answer good      | Their own answer or an outline                           |
| **prove or derive**                | a theorem, a formula                      | How one gets to the idea, including what doesn't work | The key idea first, then the whole proof                 |
| **know by heart**                  | vocabulary, dates, anatomy                | None, or a short overview                             | Short questions that come back on later days             |

### Asking the AI

A text field is always there. The Student can also mark a passage first. Then two things happen:

1. **A quick reply** of two or three sentences. It disappears when the Student goes on, and one click brings the last one back.
2. **A better chapter,** if the question shows that the text was unclear or missing something.

| The Student writes                   | Quick reply                  | Change in the chapter                           |
| ------------------------------------ | ---------------------------- | ----------------------------------------------- |
| "Why does only the direction count?" | The reason in two sentences  | That passage is rewritten around a clearer case |
| "Can the eigenvalue be negative?"    | "Yes, then the arrow flips." | One sentence is added                           |
| "Is this in the exam?"               | The answer                   | None                                            |

**Rules for changing the chapter:**

- Only the passage in question changes. Everything else stays word for word, so the Student keeps their place.
- The change is marked, and the old version is one click away.
- A better explanation replaces the old one. The chapter doesn't grow with every question.
- Nothing changes unless the Student asked or a gap showed up in step 2 or 3.

The chapter stays available afterwards, as the Student's own text to look things up in.

## 2. Connect: the concept graph

This step organizes what was read: what belongs to which bigger idea, what is a part of what, and how they relate. It makes complex relations simpler and less abstract. That is all it is for. It doesn't show whether the Student can solve an exam task, so it never replaces step 3.

The chapter disappears, overview included, and the Student gets an empty surface. They place the ideas, group them, connect them and write on a connection what it means: "is only stretched by the matrix, not turned" instead of just a line.

- **It is offered only when it helps:** when several ideas depend on each other. For a single idea or a pure calculation method, the AI goes straight to the tasks. The Student can always skip it.
- **The AI adds nothing while they work.** If they are stuck, it can offer the names of missing ideas, but never the connections.
- **Then it compares.** It says what is right, what is missing and which connection is wrong. The Student fixes the graph; the AI never edits it.
- **On a phone,** they draw it on paper and send a photo.

## 3. Solve: tasks, today and later

After the chapter, the Student solves tasks from memory. The same kind of task comes back on later days, because only that shows whether it stuck.

### The task page

One task as it could appear in the exam, with chapter and graph out of view. It always says what is given, what to do, what the answer looks like and what may be used. The Student works as in the exam, usually on paper with a photo, or by typing.

**Feedback** says what is right, names the first wrong step and why it is wrong, and lets the Student fix it.

**Open answers,** such as an essay, have no single correct result. The AI compares them with criteria it set before the task, taken from the Materials and old exams, and says where it is unsure.

**Help** comes in steps, only as far as needed: where to look, which rule to use, one step shown, the full solution. Questions about what the task means are free.

**The full solution is never refused.** A new task with the same idea follows, and only that one counts.

### What counts as learned

Every KC has a level. Only what the Student did moves it, never "got it".

| Level         | Reached when the Student               | What comes next                                     |
| ------------- | -------------------------------------- | --------------------------------------------------- |
| **New**       | hasn't solved a task yet               | The chapter, then a task with the definitions given |
| **With help** | solved a task with help                | A new task, without help                            |
| **Alone**     | solved one without help                | A task on a later day                               |
| **Kept**      | solved one without help on a later day | Mixed and real exam tasks, at growing distances     |

- Forgetting is normal: the KC goes back to With help and returns sooner.
- After three failed tasks, the AI changes the approach: another explanation, smaller pieces or a missing Prerequisite.

## A session, and the weeks before the exam

**A session** starts with a task from an earlier day, continues with the chapter that has the highest Priority and its tasks, and ends with what the Student can now do alone and when it comes back. A Student who arrives with their own question starts with that.

**Towards the exam,** new chapters give way to returning KCs and mixed tasks, and in the last days to full exam tasks and repairing what fails in them.

## Still open

- **Is the whole chapter visible from the start?** _Suggested: yes, with only the answers to its questions folded away._
- **KCs that no old exam tests,** when the old exams are almost the same as the real one. _Suggested: they come last when there is time, and are left out when it is tight._
- **Skills that writing can't show,** such as speaking a language or working in a lab. _Suggested: leave them out and say so._

Once these are settled, the specs for the rebuild follow. The first real test is studying with the result.

## What it rests on

Ids point to claims in [docs/research](research/).

- **Detail that fits prior knowledge** has strong evidence. Across 60 experiments, beginners learned more with a lot of guidance (_d_ = 0.51), and those who knew more learned more with little (_d_ = −0.43) (LS-16).
- **Staying close to the Materials and checking:** in one small study, learners adopted about 65% of the false statements an AI gave them, with high confidence (LLM-11). The AI tutors that worked had vetted content to check against (LLM-1, LLM-15).
- **Criteria for open answers:** with them, AI marks short answers about as consistently as people do. Essays are harder (LLM-16).
- **Old exams:** practice helps most when it asks for the same kind of thinking as the exam (STU-8, LS-34). But someone who only drills old tasks can miss what a new exam asks differently (STU-8).
- **Text without extra load:** UX-1, UX-3, UX-7.
- **The overview at the start** helps a little: in [a review of 135 studies](https://files.eric.ed.gov/fulltext/ED171803.pdf), organizers given in advance had an average effect of 0.21 on learning and 0.26 on retention. So it stays short.
- **Questions inside the chapter:** a fluent text with the answer in view feels like knowing it (AM-15).
- **The graph** made organizing and chunking clearly easier when the maintainer studied for real exams with textbook chapters. Building one also helps more than studying a finished one (STU-12). It has to come from memory: in [an experiment with 80 students](https://learninglab.psych.purdue.edu/downloads/2014/2014_Blunt_Karpicke_JEDP.pdf), those who worked without the text did better a week later than those who had it in view, whether they drew a map or wrote paragraphs.
- **Solved examples first, then less and less help:** LS-15, LS-17, TUT-12.
- **Help is recorded and solutions are followed by a new task:** AM-12, LLM-2.
- **Later days and mixed tasks:** LS-8, LS-10.
- **Not tested by any study we know:** a chapter that changes while it is being read. The rules for changes come from the finding that short interruptions make people lose their place (UX-21).
