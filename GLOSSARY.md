# Project Mastery

An AI tutor that helps university students master their course material and prepare for exams. This glossary fixes the words the product, the code and the agents use for its concepts.

## Language

**Student**:
A person preparing for an exam with Project Mastery. "User" refers only to the sign-in account behind a Student; "real users", in planning, are the Students other than the maintainer.
_Avoid_: User, learner

**Course**:
One course a Student is preparing an exam for, named by the Student. It holds that course's Materials, Chapters, Graph and Sessions; deleting it deletes them too.
_Avoid_: Subject, class, folder

**Material**:
A file a Student uploaded to one Course, such as slides, a script, an exercise sheet or an old exam, under a name the Student can change.
_Avoid_: File, document, upload (as a noun; "upload" is fine as a verb), attachment

**Old exam**:
A past exam the build found in the Materials and the Student confirmed in the Brief: a set of Exercises, named as printed, wherever it is printed (a separate file, one of several in a file, the end of a script). Its Exercises count for Priority, and Mock exams are assembled from it. A rejected one is no old exam, and its Exercises are ordinary.
_Avoid_: Past paper, Altklausur, exam Material

**Brief**:
What a Student told the AI about a Course's exam: its date, their goal and roughly how much of the exam they need for it (the share), how similar the exam will be to the old exams (almost the same, similar or only a rough guide), format, excluded Materials, which found exams are old exams, the exam scope, the Course language and notes, which the AI writes as short paraphrases. They tell it in a short conversation on the Course's Brief page: the AI asks each question once, accepts "don't know" for every one, and never asks again once the Brief is finished; the Student can tell it more any time. After a build, the AI asks once about each old exam the build found, by its printed name.
_Avoid_: Preferences, intake form, onboarding

**Exam scope**:
A Student-confirmed statement that the exam leaves out (`excluded`) or stresses (`emphasized`) one Topic, in the Student's words; it covers the Topics inside it unless one has its own. The AI proposes one only when an admin text of the Materials or the Student says so.
_Avoid_: Topic choice

**Knowledge map**:
What a Course's Materials teach, built from them by the AI: its Knowledge components and Prerequisites, with its Exercises, and a Topic tree grouping the KCs by subject, whatever the layout of the Materials. What the Materials assume without explaining stays as text on the KCs that assume it. An update adds what new Materials teach and drops what deleted ones taught; its KCs and Exercises keep their identity across updates. Old exams teach nothing, but their exercises count.
_Avoid_: Topic map, knowledge graph, syllabus

**Course map**:
The Course's Topics drawn as nested boxes, with the arrows between Topics that their KCs' Prerequisites imply, opened from the sidebar. It shows the Knowledge map at Topic level and, on each KC, its Level.
_Avoid_: Dashboard, overview, home page

**Setup**:
The Course's page with its Materials and Brief tabs, opened from the sidebar. The Materials tab also holds the map's state and Update map.
_Avoid_: Settings, Config

**Knowledge component (KC)**:
One skill or understanding that a Student masters as a whole: a method with its variants and special cases, a concept with its properties, a result with its use. Two things are separate KCs only when a Student could master one and still fail the other. Motivation, previews and illustrating findings are no KCs of their own. It has the chunks of the Materials that teach it. It also lists, as text, what it assumes that no KC means. Every KC sits in one Topic; a KC whose chunks are all gone is retired and keeps its results. The Student never sees the term: screens say "idea" or the KC's name.
_Avoid_: Skill, learning objective, concept, node

**Topic**:
A named node of a Course's Topic tree, built from the Course's KCs, not from the layout of its Materials: one subject a Student learns as a block, usually a few to about ten KCs, joining what different Materials teach about it. The tree has at most two levels; a Topic can hold Topics inside it and KCs of its own, and every KC sits in exactly one Topic. One with KCs of its own has the central question they answer, its anchors (the Prerequisites outside it) and its Reading sections; its page shows them as the subtitle, **Builds on**, **What you'll learn** and **Read**. It keeps its identity across Knowledge map updates while the tree call, or else the new Topic sharing most of its KCs, continues it.
_Avoid_: Big idea, chapter (a Material's own headings do not decide Topics; Chapter is the AI's text), unit, lesson, module

**Reading section**:
A part of a Topic's source pages, about one to three pages in Material order, cut when read from the chunks its KCs cite. The Student reads the pages as they are.
_Avoid_: Passage, excerpt, reading

**Prerequisite**:
A link saying one KC must be learned before another. The Prerequisites of a Knowledge map form no cycle.
_Avoid_: Dependency, requirement

**Exercise**:
One whole task of a Course's Materials, such as "Ex. 7.2": its statement with any stem shared by its subtasks, all its subtasks and every printed solution chunk, wherever they are printed (other pages, another Material). A Knowledge map build analyses it: the KCs it tests, a difficulty, its final answers as printed, each an answer key a code check can use (a mathjs expression with a label); without a printed solution, the AI solves it. Its label, such as "Linear maps · Sheet 2 p. 3" (the heading it follows, its Material and page), is built when read. Its chunks are labelled `exercise` and `solution`, grouped by the build; the subtasks share the Exercise's KCs and final answers. It belongs to at most one old exam.
_Avoid_: Assignment, problem

**Priority**:
How much a KC matters for this Student's exam, from 1 to 3, counted when read by fixed rules and never judged by the AI: how many old-exam Exercises test it (more when the Brief says the exam will be almost the same as the old ones), how many other Exercises test it, what the Brief's exam scope stresses or leaves out, and the KCs that need it as a Prerequisite (it counts at least as much as they do, and is learned only as far as needed). Exam points don't count. A KC the Brief leaves out has no Priority and stays out, even when another KC needs it. It always comes with its reason, such as "In 4 old exam tasks" or "Needed for Eigenvalues".
_Avoid_: Weight, importance, relevance

**Plan**:
The Course's home, "Plan" in the sidebar: what to learn, in order, under Priority 3, 2 and 1, each KC with its reason. At its top stand how many KCs are learned and the days until the exam; the Student's goal is marked as a line in the list ("Your goal, about 40% of the exam, is roughly here"), and says when its number is only the app's guess; what the Brief leaves out stands at the end, with a link to the Brief. It is calculated on every read from the Knowledge map, the Brief and the Student's results, shows no times and forecasts, and the Student cannot move or skip an entry (the Brief says what is left out or stressed).
_Avoid_: Ranking, schedule, agenda, dashboard

**Session**:
One sitting of study with one Chapter: one or two quick questions about what comes next, up to five Tasks from earlier days, the Chapter, its Tasks, and a close that says what the Student can now do alone and when it comes back. The Student can stop at any time and continues at the same place. A Student who arrives with their own question or a photo of an exercise starts with that. A Mock exam is no Session.
_Avoid_: Chat, lesson, sitting

**Chapter**:
The text the AI writes for one Session, for this one Student, close to the Materials: free Markdown with the list of KCs it teaches, in the Course language and with the terms of the Materials. It has no fixed shape, links the pages it rests on, and marks what the Materials do not say. The Student asks about a passage and the AI improves that passage; each KC is taught in only one Chapter, and a KC explained again improves its Chapter. Only the last change is kept, so it can be undone.
_Avoid_: Lesson, article, Topic (a Topic is part of the Knowledge map)

**Summary**:
The Course's page that shows all its Chapters as one text, in the order of the Topics and with a table of contents, for looking things up. It says at the top which KCs have no Chapter yet. It needs no AI call and stores nothing of its own.
_Avoid_: Notes, handout, script

**Graph**:
The one concept graph of a Course, which grows with every Chapter: the Student docks the new ideas into groups, draws arrows to older ones and writes on each arrow what it means. The AI never edits it; one call compares it with the Knowledge map and the Chapter and names what contradicts them and at most two missing connections. It never changes a Level, and the Student can skip it.
_Avoid_: Concept map, mind map, Knowledge map (that is built from the Materials)

**Task**:
What a Student solves: an Exercise as printed, or a new one the AI writes with an Exercise as its model. It has its statement and its solution in steps, each step naming its KC and what an answer must show. A quick question is a Task with choices. The Student types or sends a photo, can ask for a hint, and gets feedback that names their first mistake without showing the solution.
_Avoid_: Question, problem, quiz, assignment

**Verdict**:
How one KC went in one answer to a Task: right, slip (a typo or small error that costs at most a small deduction), with help, wrong or open (not reached, or the AI is unsure). Code turns the judgements of the steps into one Verdict per KC; the AI judges like a fair examiner and takes the milder Verdict when unsure. Only what went wrong comes back.
_Avoid_: Grade, score, result (a result is the stored row of a Verdict)

**Level**:
Where a KC stands for a Student, calculated from their Verdicts and never stored: New, With help, Alone (solved alone once) or Kept (solved alone again on a later day). Alone comes back on the next day, Kept after 3, 7, 14 and 30 days, never later than half the time left until the exam. "Learned" means Alone or Kept.
_Avoid_: Mastery, state, status, recall band

**Mock exam**:
A timed exam under real conditions, on its own page with a timer and no help, built from an old exam that stayed unseen until then (else from old exam tasks the Student has seen, and it says so). It is no Session. After handing in, the AI gives feedback per Task and only then do the Verdicts count; it shows which Tasks went right, with no grade and no points.
_Avoid_: Practice exam, test, simulation

**Reserved exam**:
An old exam the Student chose in the Brief to keep unseen for a Mock exam. Until a submitted Mock exam has used it, no Chapter, Task or reply uses its Exercises or their chunks; only Priority counts them, because that gives nothing away. Afterwards it counts as an ordinary old exam.
_Avoid_: Held-back exam, hidden exam, final exam

**AI**:
The tutoring intelligence a Student studies with: it writes the Chapter, improves it, writes Tasks and gives feedback. It never has a conversation, and no call of it chooses its own next step: code decides.
_Avoid_: Tutor (as the name of the AI; "an AI tutor" is fine in descriptive copy for the product), assistant, bot

**Dictation**:
Speaking a message instead of typing it, in the Brief. A microphone button records up to 2 minutes, the recording is turned into text and inserted at the cursor of the message box (at the end in a box never clicked, replacing selected text); the Student checks and edits it, and sends it like a typed message. The recording is not stored.
_Avoid_: Voice input, speech input, voice message

**Source pane**:
The pane beside a page that shows a Material's own pages, at a Reading section or a citation. A link to a page in a Chapter opens the cited page in it.
_Avoid_: Viewer, reader, side panel

**Daily limit**:
The most a Student's AI use may cost per day, measured in US dollars.
_Avoid_: Quota, budget, allowance, credits
