# Tutoring blueprint

How tutoring in Project Mastery behaves, from a Student's first minute with a topic to the exam. It describes behavior, not code. Nothing here is built yet.

**Decided by the maintainer:**

- There is no chat history. The AI teaches through one written chapter and improves it when the Student asks.
- After reading, the chapter is hidden and the Student builds a concept graph on their own.
- The Knowledge map stays basically as it is.
- We start over: nothing of the old tutoring has to survive, and its docs, specs and ADRs are not input.

Everything else is a proposal, and every number is a first guess to test.

## In short

Tutoring has one job: change what the Student can do **alone, later, without the AI**. It takes four steps:

| Step             | The Student                                     | The AI                                         | In view         |
| ---------------- | ----------------------------------------------- | ---------------------------------------------- | --------------- |
| **1. Read**      | reads a short chapter and asks about it         | writes the chapter and improves unclear parts  | the chapter     |
| **2. Connect**   | draws from memory how the ideas belong together | stays out of it, then shows gaps and mistakes  | their own graph |
| **3. Solve**     | solves exam-like tasks                          | gives feedback, and as little help as possible | one task        |
| **4. Come back** | solves a new task on a later day, without help  | picks the day and the task                     | one task        |

When step 2 or 3 shows that an idea isn't clear, the Student returns to that passage of the chapter, and the AI improves it.

## 1. Read: the chapter

A chapter covers a few KCs that belong together and takes about 15 minutes. It reads like a good textbook written for this one Student: it skips what they already know and links to the pages of their Materials.

**How it explains an idea:**

1. The problem the idea solves.
2. A concrete case, with a picture only where it shows something words can't.
3. The idea in plain words.
4. Its name and formal definition, each part tied to the case.

The chapter ends with one solved example and a second one whose last steps the Student fills in.

**The Student does something while reading.** Two or three times, the text asks them to predict or calculate something before they read on. The answer is folded away below the question. Without this, a well-written text is easy to read and easy to forget.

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

When the Student feels they understood the chapter, it disappears and they get an empty surface. They place the ideas, connect them and **write on each connection what it means**. "Eigenvector → matrix" says nothing. "Is only stretched by the matrix, not turned" is the understanding.

- **The AI adds nothing while they work.** If they are stuck, it can offer the names of missing ideas, but never the connections.
- **Then it compares.** It says what is right, what is missing and which connection is wrong. The Student fixes the graph; the AI never edits it.
- **On a phone,** they draw it on paper and send a photo.
- **It is offered only when it helps:** when several ideas depend on each other. For a single idea or a pure calculation method, the AI goes straight to the tasks. The Student can always skip it.

The graph shows whether the Student has the big picture. It doesn't show whether they can solve an exam task, so it never replaces step 3.

## 3. Solve: the task page

One task as it could appear in the exam, with chapter and graph out of view. It always says what is given, what to do, what the answer looks like and what may be used. The Student usually works on paper and sends a photo.

**Feedback** says what is right, names the first wrong step and why it is wrong, and lets the Student fix it.

**Help** comes in steps, only as far as needed: where to look, which rule to use, one step shown, the full solution. Questions about what the task means are free.

**The full solution is never refused.** A new task with the same idea follows, and only that one counts.

## 4. Come back: what counts as learned

Every KC has a level. Only what the Student did moves it, never "got it".

| Level         | Reached when the Student               | What comes next                                     |
| ------------- | -------------------------------------- | --------------------------------------------------- |
| **New**       | hasn't solved a task yet               | The chapter, then a task with the definitions given |
| **With help** | solved a task with help                | A new task, without help                            |
| **Alone**     | solved one without help                | A task on a later day                               |
| **Kept**      | solved one without help on a later day | Mixed and real exam tasks, at growing distances     |

- A Student who already knows something proves it with a task and skips its chapter.
- Forgetting is normal: the KC goes back to With help and returns sooner.
- After three failed tasks, the AI changes the approach: another explanation, smaller pieces or a missing Prerequisite.

**A session** starts with a task from an earlier day, continues with one chapter and its tasks, and ends with what the Student can now do alone and when it comes back. A Student who arrives with their own question starts with that.

**Towards the exam,** new chapters give way to returning KCs and mixed tasks, and in the last days to full exam tasks and repairing what fails in them.

## Open questions

1. **How much does one chapter cover?** _Suggested: two to four KCs. A whole Topic can have ten, which is too long before the first task._
2. **Is the whole chapter visible from the start?** _Suggested: yes, with only the answers to its questions folded away._
3. **One graph per chapter, or one that grows over the Course?** _Suggested: one per chapter first, because an empty start is what makes the Student remember._

For later: how facts and proofs differ from methods, and how we make sure that changed passages, graph feedback and tasks are correct.

## Next step

Test it by hand with one chapter the maintainer finds hard. An agent writes the chapter and changes it on request. The maintainer then draws the graph on paper with the chapter closed, solves two tasks, and solves another one a few days later.

It doesn't work if the maintainer:

- only reads, and can't explain the idea afterwards
- loses their place when the chapter changes
- misses an earlier reply
- finds drawing the graph to be busywork
- has to guess what the AI wants

After that, settle the open questions and write the specs for the rebuild.

## What it rests on

Ids point to claims in [docs/research](research/).

- **Hiding the chapter is the part of step 2 with the best evidence.** Recalling from memory beats studying again (LS-6). In [an experiment with 80 students](https://learninglab.psych.purdue.edu/downloads/2014/2014_Blunt_Karpicke_JEDP.pdf), those who worked without the text did better a week later than those who had it in view. Whether they drew a concept map or wrote paragraphs made little difference. That the graph also gives a better overview is our bet.
- **The Student builds the graph** because building one helps more than studying a finished one (STU-12).
- **Questions inside the chapter:** a fluent text with the answer in view feels like knowing it (AM-15).
- **Solved examples first, then less and less help:** LS-15, LS-16, LS-17, TUT-12.
- **Help is recorded and solutions are followed by a new task:** AM-12, LLM-2.
- **Later days and mixed tasks:** LS-8, LS-10.
- **Not tested by any study we know:** a chapter that changes while it is being read. The rules for changes come from the finding that short interruptions make people lose their place (UX-21).
