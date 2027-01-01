# Glossary

The words the product, the code and the agents use. The rebuild adds its own words here when it introduces them; the old ones for the map and the tutoring are gone with it.

**Student**: a person preparing for an exam with Project Mastery. "User" means only the sign-in account behind a Student; "real users", in planning, are the Students other than the maintainer. _Avoid_: learner.

**Course**: one course a Student prepares an exam for, named by them. It holds that Course's Materials; deleting it deletes them too. _Avoid_: subject, class, folder.

**Material**: a file a Student uploaded to one Course, such as slides, a script, an exercise sheet or an old exam. _Avoid_: file, document, attachment.

**Parse**: reading a Material once, page by page, into chunks. A Material is queued, parsing, parsed or failed.

**Chunk**: a passage of a parsed Material as Markdown, with the pages it came from and a label: heading, content, exercise, solution or admin (information about the course or the exam).

**New version**: a Material that takes the place of an earlier one of the same Course. The earlier one is used until the new one is read, and then deleted. _Avoid_: duplicate, replacement.

**Old exam**: a past exam among the Materials. The best evidence for what the next one asks.

**Part**: a piece of a Material that a lecturer would hand out or teach as one, such as a lecture, a chapter, an exercise sheet, an old exam or its solutions. One Material can hold many. The app says "lecture" for the ones that teach.

**Preparation**: finding the topics of a Course and the questions that test them. It looks at each Material by itself as soon as that is read, and then at all of them together. It starts by itself a minute after the last Material is read, and the Student can start it earlier or stop it. When Materials come, change or go later, it updates the topics, which keep their numbers and what the Student did.

**Topic**: one question a Course answers, small enough to learn in one sitting. It points to its passages in the Materials, and the questions of exercises and old exams that test it point to it. _Avoid_: concept, node, knowledge point.

**Tutor**: the AI in conversation with the Student.

**Briefing**: the conversation in which Student and tutor plan the Course. Only code and docs say it; the app says "planning".

**Foundation**: a topic that later topics directly build on: without it a Student can't follow them or solve their tasks. In the plan it counts as much as what builds on it. _Avoid_: prerequisite, dependency.

**New material**: passages that a later Material added to a topic the Student has begun. The topic shows it until the Student says that they have seen it, and stays finished.

**Plan**: what comes out of the briefing and the Student confirms: exam date, time, goal, which topics are taught in depth, briefly or not at all, which old exams and exercise sheets are not relevant, what each exercise group counts, and which old exams are kept for the end.

**Kept for the end**: of an old exam, that the Student wants it as a rehearsal, so the tutor uses none of its tasks before. _Avoid_: locked, in texts of the app.

**Not relevant**: of an old exam or an exercise sheet, that the Student said it tells nothing about their exam. It counts for no topic, and no task comes from it, but the tutor still answers questions about it. Every other one counts. _Avoid_: ignored, excluded.

**Exercise group**: exercises of the same sort in the sheets and lectures of a Course, such as the quick checks on the slides, named in the words of the Course. The preparation suggests what a group counts and the Student decides: fully (a real task, taken first), a little (a quick check) or not at all. A single exercise can count otherwise than its group. One with nothing to solve, such as collecting ideas, is never given as a task. The tasks of old exams are in no group. _Avoid_: class, category, quality.

**First try**: the task a Student may try before the chapter on a topic. Who solves it without help has finished the topic.

**Explanation**: what a Student says about a topic from memory after its chapter: which question it answers, why the idea works, when one uses it. The tutor asks back at most twice. It can be skipped, and it never finishes or blocks the topic; what is missing shapes the next task.

**New task**: a task after the chapter that looks different from what the Student has seen there. It stays open until they solve it or give it up, and more can follow. Solving one without help finishes the topic. In the code `practise`.

**Help**: with an open task, any question to the tutor, opening the chapter, or having read what was wrong about an earlier answer. A task solved with help doesn't finish the topic.

**Dictation**: speaking into a text field. The words appear as text that the Student can correct, and the recording is never stored.

**Task**: something to solve that the tutor gives, from an exercise of the Materials or new. It is solved by the AI before the Student sees it, and that solution stays hidden while the task is open. _Avoid_: question, exercise (an exercise is printed in a Material).

**Question**: what a Student asks the tutor on a topic's page. Each topic has one conversation for them, apart from the work on its task and chapter. A question of an exam or a sheet is meant only where the text says so.

**Verdict**: what the check says of an answer: correct, wrong or unclear. Unclear counts as not solved.

**Chapter**: the explanation of one topic, written for this Student. _Avoid_: lesson, explanation, article.

**Passage**: a paragraph, question, formula or drawing of a chapter that the Student can mark as unclear, wrong or too long. In the code also a chunk of a Material with an id, for a model to choose from.

**Daily limit**: the most a Student's AI use may cost per day, in US dollars. _Avoid_: quota, budget, credits.

**Course limit**: the most the AI may cost for one Course in all, in US dollars.

**Run**: one piece of work whose AI calls and events belong together, such as the parse of a Material, a preparation, a briefing, the work on one topic or the questions about it. Only developers see the word.

**Developer**: a Student whose account has the developer flag, which opens the developer view of their own data: every run, AI call and event, with whatever could give away a solution covered until they uncover it.

**AI**: what the Student studies with, in texts of the app. "An AI tutor" is fine when describing the product. _Avoid_: assistant, bot.
