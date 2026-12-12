# Project Mastery

An AI tutor that helps university students master their course material and prepare for exams. This glossary fixes the words the product, the code and the agents use for its concepts.

## Language

**Student**:
A person preparing for an exam with Project Mastery. "User" refers only to the sign-in account behind a Student.
_Avoid_: User, learner

**Course**:
One course a Student is preparing an exam for, named by the Student. It holds that course's Chats and Materials; deleting it deletes them too.
_Avoid_: Subject, class, folder

**Material**:
A file a Student uploaded to one Course, such as slides, a script, an exercise sheet or an old exam, under a name the Student can change.
_Avoid_: File, document, upload (as a noun; "upload" is fine as a verb), attachment

**Old exam**:
A past exam the build found in the Materials and the Student confirmed in the Brief: a set of Exercises, named as printed, wherever it is printed (a separate file, one of several in a file, the end of a script). Its Exercises count for Priority, and Mock exams are assembled from it. A rejected one is no old exam, and its Exercises are ordinary.
_Avoid_: Past paper, Altklausur, exam Material

**Brief**:
What a Student told the AI about a Course's exam: its date, their goal, format, excluded Materials, which found exams are old exams, the exam scope, the Course language (that of the Knowledge map and the Chats) and notes, which the AI writes as short paraphrases and the tutor reads as hints. They tell it in a short conversation on the Course's Brief page, which isn't a Chat: the AI asks each question once, accepts "don't know", and ends by sending the Student to the Course map; they can come back with new information any time. After a build, the AI asks once about each old exam the build found, by its printed name.
_Avoid_: Preferences, intake form, onboarding

**Exam scope**:
A Student-confirmed statement that the exam leaves out (`excluded`) or stresses (`emphasized`) one Topic, in the Student's words; it covers the Topics inside it unless one has its own. The AI proposes one only when an admin text of the Materials or the Student says so.
_Avoid_: Topic choice (a pin or skip is about the study plan, not the exam)

**Knowledge map**:
What a Course's Materials teach, built from them by the AI: its Knowledge components and Prerequisites, with its Exercises, and a Topic tree grouping the KCs by subject, whatever the layout of the Materials. What the Materials assume without explaining stays as text on the KCs that assume it. An update adds what new Materials teach and drops what deleted ones taught; its KCs and Exercises keep their identity across updates. Old exams teach nothing, but their exercises count.
_Avoid_: Topic map, concept map, knowledge graph, syllabus

**Course map**:
The Course's home, "Home" in the sidebar: its Topics drawn as nested boxes, with the arrows between Topics that their KCs' Prerequisites imply. It shows the Knowledge map at Topic level.
_Avoid_: Dashboard, overview, home page

**Setup**:
The Course's page with its Materials and Brief tabs, opened from the sidebar. The Materials tab also holds the map's state and Update map.
_Avoid_: Settings, Config

**Knowledge component (KC)**:
One skill or understanding that a Student masters as a whole: a method with its variants and special cases, a concept with its properties, a result with its use. Two things are separate KCs only when a Student could master one and still fail the other. Motivation, previews and illustrating findings are no KCs of their own. It has the chunks of the Materials that teach it. It also lists, as text, what it assumes that no KC means. Every KC sits in one Topic; a KC whose chunks are all gone is retired and keeps its Attempts.
_Avoid_: Skill, learning objective, concept, node

**Topic**:
A named node of a Course's Topic tree, built from the Course's KCs, not from the layout of its Materials: one subject a Student learns as a block, usually a few to about ten KCs, joining what different Materials teach about it. The tree has at most two levels; a Topic can hold Topics inside it and KCs of its own, and every KC sits in exactly one Topic. One with KCs of its own has the central question they answer, its anchors (the Prerequisites outside it) and its Reading sections; its page shows them as the subtitle, **Builds on**, **What you'll learn** and **Read**, with a **Study this Topic** button. It keeps its identity across Knowledge map updates while the tree call, or else the new Topic sharing most of its KCs, continues it.
_Avoid_: Big idea, chapter (a Material's own headings do not decide Topics), unit, lesson, module

**Reading section**:
A part of a Topic's source pages, about one to three pages in Material order, cut when read from the chunks its KCs cite. The Student reads the pages as they are.
_Avoid_: Passage, excerpt, reading

**Prerequisite**:
A link saying one KC must be learned before another. The Prerequisites of a Knowledge map form no cycle.
_Avoid_: Dependency, requirement

**Exercise**:
One whole task of a Course's Materials, such as "Ex. 7.2": its statement with any stem shared by its subtasks, all its subtasks and every printed solution chunk, wherever they are printed (other pages, another Material). A Knowledge map build analyses it: the KCs it tests, a difficulty, its final answers as printed, each an answer key a code check can use (a mathjs expression with a label); without a printed solution, the AI solves it with the Student. Its label, such as "Linear maps · Sheet 2 p. 3" (the heading it follows, its Material and page), is built when read. Its chunks are labelled `exercise` and `solution`, grouped by the build; the subtasks share the Exercise's KCs and final answers. It belongs to at most one old exam.
_Avoid_: Task, assignment

**Problem**:
An exam-style task a Student solves: an Exercise from the Materials, also from an old exam, a variant of one, or one generated for the KCs it tests.
_Avoid_: Task, exercise (only for those from the Materials)

**Priority**:
How much a KC matters for this Student's exam, computed when read from how many old-exam Exercises and Exercises test it, the Materials the Brief excludes and the exam scope of its Topic or the nearest Topic above it. A KC is at least as high as any KC that builds on it, directly or not, unless the Student excluded it. Without old exams, Exercises or exam scopes every KC is equal, so course order decides.
_Avoid_: Weight, importance, relevance

**Attempt**:
The evidence for one KC from one Question, in a Chat or a Mock exam: whether the Student got it right and how much help they needed. The log of attempts is the only stored learning state. A KC's first local day with an Attempt teaches it; on each later day its first Attempt is a Review.
_Avoid_: Answer, result, score

**Review**:
A due KC's first Attempt of a later local day, which schedules its next one further out when the Student remembers it. Due Reviews come first in the Ranking.
_Avoid_: Revision, repetition, quiz

**Recall band**:
What the Student sees of a KC, from its recall at the end of the current local day: _new_ (not taught), _strong_ (at or above the goal's retention), _fading_ (0.7 or more) or _weak_ (below 0.7).
_Avoid_: KC state, mastery level, status

**Ranking**:
The one ordered list of what is worth doing next in a Course, derived on every read from the map, Priority, the replayed recall and the plan: due Reviews, the plan's Topics with untaught KCs, refreshes of taught KCs, then the Topics that are _if time allows_; in the final stretch (the exam day and the 7 days before it) everything by value per effort. A Topic never comes before an untaught Topic it builds on.
_Avoid_: Plan order, queue, schedule

**Readiness**:
How much of a Course's exam weight a Student is likely to recall on the exam day: the Priority-weighted recall of its KCs on that day, with 0 for an untaught KC, per Topic and per Course. It is never a grade. Not shown to the Student; developers see it.
_Avoid_: Score, grade, prediction

**Progress**:
How much of the study plan a Student has learned (what they answered fully without help at least once), with the days to the exam, such as "28% of your plan learned · 30 days left". It falls only when the plan or the map changes. Shown on the Course home; a Topic shows its own as "3 of 8 learned".
_Avoid_: Mastery, completion

**If time allows**:
A Topic the Student's goal leaves out of the study plan, which the Student studies only after the plan's Topics. A pin puts it in the plan.
_Avoid_: Optional, left out, out of scope

**Topic choice**:
A Student's _pin_ or _skip_ of a Topic, one at a time, set in the plan menu on the Topic's page: **In my plan** (pinned), **Normal** (no choice) or **Skip**. A pinned Topic is always in the study plan and comes first in its order; a skipped Topic never is. A skip's optional reason goes into the Brief's notes.
_Avoid_: Favourite, hide, exclude (an excluded Material is something else)

**Today card**:
The head of the Ranking, on the Course map and in a new Chat: the due Reviews, then the next Topic, or the first 5 items in the final stretch. The Student picks the session's length there: 15, 30 or 45 minutes, or Open, preselected with their last choice in the Course. Its primary button, Start (with the length, "Start · 30 min"), opens a new Chat of that length that sends "Let's start." as the Student; smaller buttons follow when they apply: Just review ("Let's review.", Reviews due) and Exam problems ("Exam problems please.", once a KC is taught). A Topic's page has the same length control and **Study this Topic**, which opens a new Chat that sends "Let's study <Topic name>." as the Student.
_Avoid_: Dashboard, daily plan, agenda

**AI**:
The tutoring intelligence a Student studies with: it explains, asks and gives feedback.
_Avoid_: Tutor (as the name of the AI; "an AI tutor" is fine in descriptive copy for the product), assistant, bot. The code's "tutor context", `TutorTools` and the like name what the AI is given to tutor with, not the AI.

**Chat**:
One ongoing conversation between a Student and the AI within one Course, kept until the Student deletes it or its Course. It is where the AI tutors the Student from the Course's Knowledge map: it gets the facts of their study and a proposal of what to do next, teaches freely, and follows the Student when they want something else.
_Avoid_: Conversation, thread

**Dictation**:
Speaking a message instead of typing it, in a Chat or the Brief. A microphone button records up to 2 minutes, the recording is turned into text and inserted at the cursor of the message box (at the end in a box never clicked, replacing selected text); the Student checks and edits it, and sends it like a typed message. The recording is not stored.
_Avoid_: Voice input, speech input, voice message

**Source pane**:
The pane beside a Chat that shows a Material's own pages, at a Reading section or a citation. A citation in the Chat opens the cited page in it.
_Avoid_: Viewer, reader, side panel

**Study session**:
One sitting of study with a start and an end: a Chat, or a Mock exam. Every Chat is one kind of session, ended by the Student, a Session rating or 2 idle hours, and then closed by one model call that writes its notes. A Chat's session has a length the Student chose on the Today card, or none (Open), and a shape the AI follows: an opening with a goal and a plan, teaching one idea at a time with a small task each, a task combining them once a few stand, and a short final check of at most four parts with a recap. It serves two purposes, Encoding and Consolidation.
_Avoid_: Lesson, sitting, session alone when a Chat is meant

**Encoding**:
The Student building a new idea into what they already know: the AI's explanation, docked onto their prior knowledge, and the Student's first, light use of the idea right after it. A purpose within a Study session, never a mode or a stage of one. The Student never sees the word.
_Avoid_: Teaching phase, explain mode, input

**Consolidation**:
Keeping what was understood and being able to use it: recalling and applying it later in the session and on later days, at growing gaps, without help and in the exam's form. Questions, Problems, Reviews and the final check serve it. A purpose within a Study session, never a mode or a stage of one. The Student never sees the word.
_Avoid_: Practice phase, drill, memorisation

**Session rating**:
The Student's verdict on a Study session at its close: 1 to 5, with an optional short note.
_Avoid_: Feedback, score, review (a Review asks about a due KC)

**Question**:
One graded ask the AI puts to a Student in a Study session, such as a recall question or a Problem, with the KCs it tests. It shows inline in the Chat as a case with its Parts. What the Student submits, or a photo they send, is its answer. Grading its answer gives Attempts.
_Avoid_: Quiz, prompt, task

**Part**:
One piece of a Question with its own answer field (short, long, or a choice with a "Why?" field), its own KC and its own verdict: Right, Partly right, Not right or Not answered, with a one-line note. Each Part has an expected answer of one to three points, which the AI writes before it asks and the Student sees once the Part is graded. A Part not right or not answered comes back later, after another task, on a new case.
_Avoid_: Sub-question, item

**Mock exam**:
A timed Study session without help, assembled from old exams or from Problems in the exam's style, and graded afterwards per Problem.
_Avoid_: Practice exam, test, simulation

**Reserved exam**:
An old exam the Student chose in the Brief to keep unseen for a final Mock exam. A Student can reserve several (shown as "Reserved exams"); in the final stretch each becomes a Mock exam of its own, taken one after another in the Brief's order of the old exams. Until a submitted Mock exam has used it, the AI, Problem generation and the other Mock exams leave its Exercises and their chunks out; afterwards it counts as an ordinary old exam.
_Avoid_: Held-back exam, hidden exam, final exam

**Memory**:
What the AI noted about a Student in one Course to tutor them better, such as preferences and context, never mastery. The AI adds to it while it tutors and when a session closes; the Student can edit it on the Brief page.
_Avoid_: Profile, notes (the Brief's notes are something else)

**Topic note**:
What the AI noted about a Student's study of one Topic: what clicked, recurring errors and the explanation that worked, never mastery. The close call writes one for each Topic a session's Attempts touched, replacing the old one. The tutor reads it as a hint. It carries the Topic's **open wrong ideas**: wrong ideas shown and corrected only with help or not at all, each tied to a KC. The next session asks them first; one answered right without help drops off at the next close.
_Avoid_: Topic summary, Topic memory

**Daily limit**:
The most a Student's AI use may cost per day, measured in US dollars.
_Avoid_: Quota, budget, allowance, credits
