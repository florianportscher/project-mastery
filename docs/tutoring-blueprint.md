# Tutoring blueprint

> **Status: second draft, 2026-12-12.** The maintainer's own input is "What this document is", "The goal" and "What we know so far". Everything else is a proposal to argue with.

## What this document is

The one central description of how tutoring in Project Mastery behaves: what the AI does, when, and why, from a Student's first minute with a topic to the exam. It describes tutoring as one whole system, in words and diagrams. It describes behavior, not code: no prompts, schemas or model choices.

## Where we are

For whoever works on this next, in a new session without the earlier conversation:

- **The maintainer edits this file by hand.** Their version wins over any older wording. Start from the latest state of the file, not from a copy.
- **Nothing is built yet,** and the canvas has not been tried.
- **Waiting for the maintainer:** the [open questions](#open-questions), and which KC to use for the first canvas test. Ideally it's one they found hard and the old tutoring explained badly.
- **Next step:** that test, described in [From here to the build](#from-here-to-the-build). The agent prepares the whiteboard, and the maintainer studies with it.

## The goal

The current tutoring doesn't work well, and improving it piece by piece hasn't fixed it. So we start over:

1. **Think it through first.** Design the whole system here, in theory, until it holds together. This takes several sessions.
2. **Then rebuild.** Replace the tutoring phase from the ground up, following this document. Nothing of the old system has to survive.
3. **Then test it** by really studying with it.

### Rules for working on it

- **Fresh view.** Earlier ADRs, specs, `docs/features/tutoring.md` and `docs/features/good-tutoring.md` are not input. Don't read them to write this.
- **Research is the only outside source, used sparingly.** It lives in [docs/research](research/). Much of it is theoretical and hard to carry over to real studying, so it supports a choice but doesn't make it.
- **Untested ideas are welcome** as long as research hasn't disproven them.
- **Every claim shows what it rests on.** An id such as (LS-15) points to a research claim.[^ids] 🧪 marks an experiment: our own idea or number, to be tested. No mark means it is plain reasoning.
- **Change the system, not only a paragraph.** A new idea has to fit the other parts, or the other parts change with it.

## What we know so far

**Decided by the maintainer:**

- Tutoring is no longer a chat. Learning something new and solving tasks each get their own space.
- The Knowledge map stays basically as it is. If something is missing or not needed, we adjust it at the end.

**What failed in the old version,** and what this design does about it:

| What it felt like                      | Answer in this design                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| "What does it want from me?"           | Every task says what is given, what to do and what the answer looks like ([task page](#the-task-page)) |
| Explanations only named things         | A fixed order in which the name comes last ([explaining](#how-the-ai-explains))                        |
| Too much text, one long chaotic string | No message history. Things have a place ([two spaces](#two-spaces))                                    |
| My imagination felt limited            | An open canvas to draw, move and connect on ([canvas](#the-canvas))                                    |
| Cumbersome and slow                    | The next step is prepared while the Student works ([no waiting](#no-waiting))                          |
| I didn't feel I learned anything       | Solving alone, on another day, and seeing that it worked ([ladder](#the-ladder))                       |

## The idea in one page

Tutoring has one job: **change what the Student can do alone, later, without the AI.** A Student who solved everything with help may still fail the exam, and won't notice it coming (LLM-2, AM-15).

Four ideas carry the system:

1. **Two spaces.** On the canvas the Student builds understanding, with everything in view. On the task page they show what they can do, with everything else out of view.
2. **The ladder.** For each KC (one thing to master, from the Knowledge map), the Student stands on a level that says how independently they can do it. The level decides the space, the task and the help.
3. **The smallest help that works.** The AI gives just enough for the Student to take the next step themselves, then steps back.
4. **Nothing is finished on the day it is learned.** A KC counts as learned only once the Student does it alone on a later day.

They run in three loops, one inside the other:

```mermaid
flowchart TB
    pick["Choose what is worth doing today"] --> session
    subgraph session["SESSION LOOP: minutes"]
        task["Give a task that fits the level"] --> turn
        subgraph turn["TURN LOOP: seconds"]
            direction LR
            does["Student does something"] --> reads["AI works out what it shows"]
            reads --> helps["AI gives the smallest help that works"]
            helps --> does
        end
        turn -->|"task done"| level["Update the level"]
        level -->|"next task"| task
    end
    session -->|"session ends"| back["Set the day each KC comes back"]
    back -->|"COURSE LOOP: days and weeks"| pick
```

## Two spaces

```mermaid
flowchart TB
    subgraph canvas["CANVAS: understand it"]
        direction LR
        c1["See a concrete case"] --> c2["Play with it, get the idea"] --> c3["Connect it to what is already there"]
    end
    subgraph page["TASK PAGE: do it"]
        direction LR
        p1["One task, all it needs, nothing else"] --> p2["Student works alone"] --> p3["Feedback on their steps"]
    end
    canvas -->|"the idea is clear"| page
    page -->|"an idea broke: repair it there"| canvas
    page -->|"solved alone"| later["Another day: a new task, from memory"]
```

Why two: understanding needs an overview, and testing needs the overview gone. In a chat both happen in the same place, so the solution is always one scroll away, and reading it again feels like knowing it (AM-15). The canvas alone isn't enough either. In one well-known experiment, students who recalled a text from memory learned clearly more than students who drew a concept map with the text open, although most expected the opposite.[^blunt] The canvas is where learning starts. The task page is where it gets proven and made to last.

### The canvas

🧪 This is the maintainer's idea and the biggest experiment in the document. A free, zoomable surface without edges, on which a picture of the subject grows over the weeks. The hope is that the finished map looks like the model in the Student's head, because they built both at the same time. It holds texts, formulas, drawings, pages from the Materials, and small things to play with, such as an arrow to drag.

**The Student's map, not the AI's.** Building a map teaches more than looking at a finished one (STU-12), but building from nothing can overload beginners.[^scaffold] So they share the work:

| The AI                                                | The Student                                               |
| ----------------------------------------------------- | --------------------------------------------------------- |
| Places one new piece, next to what it builds on       | Plays with it, draws on it, moves it where it makes sense |
| Asks "how does this relate to that?"                  | Draws the connection and **writes on it what it means**   |
| Points out a connection that is missing or wrong      | Fixes it                                                  |
| Never moves, changes or deletes what the Student made | Can move, change or delete anything                       |

Writing on the connection is the most important part. "Eigenvector → matrix" says nothing. "Is only stretched by the matrix, not turned" is the understanding.

**Free for the Student, strict for the AI.** Without this rule the chaos only moves from one dimension to two:

- One new piece at a time. The next one comes when the Student has done something with the last one.
- A piece shows one thing and is readable at a glance. A picture or example comes before text.
- What belongs together lies together (UX-3).
- A session opens at today's spot, with the rest faded but there.
- The AI speaks next to the thing it is talking about. There is no message list. Old remarks disappear unless the Student keeps them.

**What the map is for later.** When an idea breaks on the task page, the repair happens at its spot on the canvas, and the mistake stays there as a note. Some days later, the Student can rebuild a part of the map from memory and then compare 🧪.

**About the two modes of thinking.** Barbara Oakley's focused and diffuse modes are a helpful picture, not an established fact. What is supported is that putting a hard problem aside and returning to it helps (STU-21). We found no study on whether an open surface frees thinking, so the canvas has to prove itself in our own testing.

### The task page

One task, as it would appear in the real exam, and nothing around it. No map, no earlier solutions, no conversation.

**Every task answers four questions at a glance:** What is given? What should I do? What does the answer look like? What may I use? If the Student has to guess what is meant, the task is broken. Asking what the task means is always free and never counts as help.

**Realistic, as far as the level allows.** Everything needed is on the page, so nobody loses time searching. But later, knowing _which_ definition is needed becomes part of the skill, so what is given shrinks:

| When                         | On the page besides the task                                      | Help                                                |
| ---------------------------- | ----------------------------------------------------------------- | --------------------------------------------------- |
| First real task (Finishes)   | The definitions and rules it needs                                | On request, step by step                            |
| Solo tasks (Solves, Keeps)   | Only what the exam would give                                     | On request, but then it counts as done with support |
| Exam conditions (Exam-ready) | Exactly what the exam allows, such as the book or a formula sheet | None until handing in                               |

**No peeking by accident.** The canvas is out of sight during a task. Outside exam conditions the Student can still open it, and then the try counts as done with support. It's their decision, and the result stays honest.

Students work the way they will in the exam: usually on paper, with a photo of the result.

### Side questions

A quick question must never break the main work.

- The Student marks or clicks anything and asks. A small answer opens right there, in two or three sentences.
- The main work stays visible and unchanged behind it, because even short interruptions make people lose their place (UX-21).
- Closing it leads exactly back. On the canvas, the Student can keep the answer as a piece of the map.
- Follow-up questions stay in the same small window. If it grows into a topic of its own, the AI offers to give it a place on the canvas, now or later.
- On the task page, questions about the wording are free. Questions about the solution are help, and under exam conditions they wait until the end.

### No waiting

Slow answers break a thought. While the Student works on one step, the next piece or task is already being prepared. Only answers to something unexpected may take a moment. This is a requirement for the rebuild, not a nice extra.

## How the AI explains

A nicer surface doesn't fix a bad explanation, so this matters as much as the canvas. "An eigenvector is a vector that satisfies Av = λv" names something. It explains nothing. The order for a new idea 🧪:

1. **The question.** What problem does this idea solve? Why did anybody need it?
2. **A concrete case** the Student can see, calculate or move.
3. **The Student notices something.** The AI asks one small question about the case: "What is different here?"
4. **The idea in plain words,** built on what they noticed.
5. **The name and the formal definition,** now as a label for something already understood. Each part of the definition is tied to the case.
6. **The edge.** A second case that looks different but works the same (LS-14), and one where it doesn't work.
7. **The Student puts it on their map,** connected and in their own words.

**Test for every explanation:** remove all technical terms. If nothing is left, it wasn't an explanation.

The order is a proposal. For beginners, seeing solved examples first is well supported (LS-15). Whether a question should come before the explanation is disputed (LS-19), which is why step 3 asks for noticing something, not for solving a task.

## The ladder

| Level             | The Student can…                            | Where     | What the AI gives them                                                   | Moves up when they…                           |
| ----------------- | ------------------------------------------- | --------- | ------------------------------------------------------------------------ | --------------------------------------------- |
| **0. New**        | not do it yet                               | Canvas    | The explanation above, ending in one solved example                      | explain the key step in their own words       |
| **1. Follows**    | understand a solution they see              | Canvas    | A similar example, partly solved. The last steps are missing (LS-17)     | finish it                                     |
| **2. Finishes**   | do it with support                          | Task page | A real task, with the definitions it needs                               | solve a new one without help                  |
| **3. Solves**     | do it alone, today                          | Task page | Nothing more today. It comes back on another day (LS-8)                  | solve a new case on a later day, without help |
| **4. Keeps**      | do it alone, days later                     | Task page | Mixed tasks that don't say which method to use (LS-10)                   | pick the right method and solve it            |
| **5. Exam-ready** | recognize when it is needed, and then do it | Task page | Exam tasks under exam conditions, and a rare check that it's still there | (top)                                         |

```mermaid
stateDiagram-v2
    direction TB
    state "0 New" as New
    state "1 Follows" as Follows
    state "2 Finishes" as Finishes
    state "3 Solves" as Solves
    state "4 Keeps" as Keeps
    state "5 Exam-ready" as Ready
    [*] --> New: never seen it
    [*] --> Finishes: first try partly right
    [*] --> Solves: first try solved alone
    New --> Follows: explains the key step
    Follows --> Finishes: completes a solution
    Finishes --> Solves: solves a new one alone
    Solves --> Keeps: solves one on a later day
    Keeps --> Ready: picks the method in a mix
    Solves --> Finishes: forgot
    Keeps --> Finishes: forgot
    Ready --> Keeps: missed it in a mix
```

Why a ladder: beginners learn more from solved examples than from struggling alone (LS-15), and the same help slows down someone who already knows the material (LS-16). No single style of tutoring suits both, so the style follows the level.

**Rules of the ladder**

- **The first try places the Student.** A new KC starts with a short task and the reason for it ("so I don't explain what you already know"), unless the Student says they have never seen it. The AI believes "I don't know this" 🧪 but checks "I know this", because a feeling of knowing is a poor guide (TUT-18, AM-15).
- **Only what the Student did counts.** "Got it" moves nobody up. A task solved with a hint counts as done with support (AM-12).
- **One clean solo solve is enough for today** 🧪. If it was shaky, one more. More repetition on the same day feels good and adds little that lasts (LS-8, LS-23), so the time goes to the next KC.
- **Forgetting is normal, not a failure.** A forgotten KC drops to Finishes, gets a short repair, and comes back sooner. Relearning is faster than learning (LS-33).
- **Stuck means change something.** After three failed tasks on the same level 🧪, the AI stops giving more of the same (ITS-18). It looks for a missing Prerequisite, tries a different kind of example, or cuts the KC into smaller pieces.

### The ladder for different kinds of knowledge

Not everything is a calculation. The levels stay the same, but the tasks change. This table is thin and needs its own session.

| Kind                      | "Follows" looks like           | "Solves" looks like                                  |
| ------------------------- | ------------------------------ | ---------------------------------------------------- |
| **Method** (how to do it) | Explains why a step is done    | Solves a new task from start to finish               |
| **Concept** (what, why)   | Gives their own example        | Explains it, and decides a tricky case with a reason |
| **Fact or definition**    | Says what each part is for     | Recalls it from memory and spots a wrong version     |
| **Proof or argument**     | Names the idea that carries it | Rebuilds it from that idea, not word for word        |

## How the AI reacts

In both spaces, each time the Student does something, the AI goes through the same four steps. The reply appears at the spot it is about, not in a list of messages.

```mermaid
flowchart TD
    A["Student answers, draws, asks or gets stuck"] --> B["1. Check it against a known correct solution"]
    B --> C{"2. What does it show?"}
    C -->|"right, with a reason"| D["Confirm briefly and move on"]
    C -->|"right, no reason"| E["Ask for the one step that matters"]
    C -->|"slip"| F["Point to the line, Student fixes it"]
    C -->|"wrong idea"| G["Show a case where the idea breaks, then say why"]
    C -->|"stuck"| H["One step up in help"]
    C -->|"own question"| I["Answer it on the side"]
    D --> J["3. Reply briefly"]
    E --> J
    F --> J
    G --> J
    H --> J
    I --> J
    J --> K["4. End with one thing for the Student to do"]
    K --> L["Wait"]
    L --> A
```

**Know the answer before asking.** The AI has a correct solution and the typical wrong ideas ready before it gives a task (TUT-8, LLM-1). Without them it can't judge an answer reliably, and students believe confident mistakes (LLM-11).

**Say clearly what is right and what is wrong.** Name the first wrong step, why it is wrong, and what to do next (LS-22). Being too polite to say it costs learning (TUT-19). If the Student insists and is still wrong, the verdict stays and the reason gets better (LLM-10).

**One idea, one request per reply.** The Student should write or calculate more than they read. Short replies are only indirectly supported by research (UX-17), so length is something to test 🧪.

### The steps of help

Help gets stronger after each failed try and weaker after each success (TUT-12):

1. **Nudge:** point to where to look. "What do you know about the determinant here?"
2. **Pointer:** name the idea or rule that is needed.
3. **Show the step:** do this one step, and the Student continues.
4. **Show the solution:** the full solution with the key step explained.

After two failed tries on the same step, the AI shows it 🧪. Confusion helps only if it gets resolved (MOT-14).

### When the Student just wants the answer

They get it. A tutor that refuses loses the Student to a chatbot that doesn't (LLM-5, LLM-20). But plain answers make practice look good and the exam worse (LLM-2). So there is one rule, the **twin rule** 🧪: _every solution the AI shows is followed by a twin, a new task that needs the same idea, and only the twin counts._ The Student may skip the twin. Then the level doesn't move, and the AI says so without blame.

## One session

```mermaid
flowchart TB
    S(["Student opens a session"]) --> W{"What brings them here?"}
    W -->|"just study"| R["Task page: warm-up from an earlier day"]
    W -->|"a question or a task they're stuck on"| Q["Help with that first"]
    R --> G["Say today's goal in one sentence"]
    G --> M["Main part: one to three KCs, canvas first, then task page"]
    Q --> O["Offer to work on the KC behind it"]
    O --> M
    M --> X["One task that mixes today's KCs with older ones"]
    X --> C["Close: Student says the main idea from memory, then looks at the map"]
    C --> N["AI shows what they can do now and when it comes back"]
```

- **The warm-up** does two jobs: it is the later-day check for older KCs, and it usually starts the session with a success (MOT-4).
- **The AI leads, and the Student can take over at any time.** They can ask, skip, go deeper, or ask for something easier or harder. The AI answers, then offers the way back once.
- **The close** shows facts, not praise: "You solved two eigenvalue tasks alone today. On Tuesday we'll check whether it stuck."
- **For 30 minutes**, about 5 for the warm-up, 20 for the main part and 5 for the mix and the close 🧪.

## The weeks before the exam

When the Student just wants to study, the AI chooses in this order:

1. **KCs that are due to come back.** The gaps grow after each success (LS-8) and always fit in before the exam.
2. **The next new KC,** by how much it matters for the exam, and never before what it builds on.
3. **KCs that got stuck,** with a different approach than last time.

As the exam gets closer, the mix shifts:

| Time left    | Mostly                                           | Little or none                            |
| ------------ | ------------------------------------------------ | ----------------------------------------- |
| Weeks        | New KCs, plus returns                            | Full exam tasks                           |
| About a week | Returns and mixed tasks, the most important gaps | New KCs that matter little for the exam   |
| Last days    | Exam tasks, repair of what fails in them         | Anything new that isn't worth many points |

## What it feels like: an example

The KC is "eigenvectors". The Student says they have never understood it.

**On the canvas.** "Matrix as a movement" is already there from last week. Next to it, a new piece appears: a plane with an arrow to drag. A second arrow shows where the matrix A = [[2, 1], [0, 3]] sends the first one.

> **AI:** A matrix moves every arrow, and most of them get turned. Drag the arrow around. Can you find directions where it isn't turned?

The Student drags and finds two: along (1, 0) and along (1, 1).

> **AI:** Those two only get longer: the first one by 2, the second one by 3. What happens if you make your arrow twice as long?
>
> **Student:** Still the same direction. So it's the direction that counts.
>
> **AI:** Exactly. An arrow that is only stretched is called an **eigenvector**, and the stretch factor is its **eigenvalue**. Av = λv says just that: moving v by A is the same as stretching it by λ.

The Student draws a line to "Matrix as a movement" and writes on it: "the directions it doesn't turn". Then they click on λ and ask on the side: "Can it be negative?" A small answer opens: "Yes. Then the arrow flips and points the opposite way, but it stays on the same line." They close it and go on.

**On the task page.** The canvas is gone.

> **Given:** B = [[4, 1], [0, 2]]. Definition: v ≠ 0 is an eigenvector of B if Bv = λv for some number λ.
>
> **Task:** Decide for each of the vectors (1, 0), (0, 1) and (1, −2) whether it is an eigenvector of B.
>
> **Answer:** For each one, either "yes" with its eigenvalue or "no" with a reason.

The Student calculates on paper and gets (1, 0) with 4 and (1, −2) with 2, both right. But they also accept (0, 1) with 2, "because the 1 became a 2".

> **AI:** The first and the third are right. For (0, 1) you got B·(0, 1) = (1, 2). You compared only the second entry. Do (0, 1) and (1, 2) point in the same direction?
>
> **Student:** No. All entries have to grow by the same factor.

The Student adds that sentence to their map. The KC stays at Finishes, because they needed help. A new task follows, and if they solve it alone, the KC comes back in a few days.

## Experiments worth trying

All 🧪. None is needed for the system to work, and each can be switched on alone.

- **Plan only.** The Student gets five exam tasks and says only which method they'd use and why, without solving them. This trains choosing a method, which a normal exercise sheet gives away, and takes minutes.
- **Find the mistake.** The AI shows a wrong solution, clearly announced as wrong, and the Student finds and fixes the error.
- **Teach it back.** The Student explains a KC to the AI, which plays a classmate and asks the obvious "but why?" questions. Teaching others helps the teacher learn (TUT-23). Whether it works with an AI is open.
- **Bet first.** Before seeing the verdict, the Student says how sure they are. "Sure, but wrong" is the most valuable moment to explain (LS-20).
- **Talk instead of type.** The Student speaks while drawing, and the AI answers by voice while it places things, as two people would at a whiteboard. Voice alone didn't improve learning in the one trial we know (LLM-1), but it could make the canvas feel more natural.
- **Map with holes.** Days later, parts of the Student's own map are blank, and they fill them in from memory.
- **My mistakes come back.** The Student's own past errors become tasks weeks later.

## How we'd notice it doesn't work

Each line is something to watch for when testing:

- The Student asks themselves what the AI wants from them.
- The Student watches the map grow instead of building it.
- The canvas gets messy, and the Student spends time tidying up instead of thinking.
- The AI names something without explaining it.
- The Student waits for the AI.
- The AI writes more than the Student does.
- The Student can finish a session without having solved anything alone.
- The AI explains something the Student already showed they can do.
- The same kind of task comes again after it has failed several times.
- The AI accepts a wrong answer, or calls a right one wrong.
- The Student doesn't know why they're doing this task now.
- Something learned on Monday never shows up again.

## Open questions

**For the maintainer**, the most important first. Each has a suggested answer.

1. **Who builds the map?** _Suggested: the AI places the pieces, and the Student connects them and writes what the connections mean. If the AI builds everything, it's the AI's mental model, not the Student's._
2. **What about the phone?** A free canvas needs a large screen, but the vision says the app works where the Student works. _Suggested: the canvas is made for laptop and tablet. Task page, warm-up and photos of paper work everywhere._
3. **Can a Student learn a topic here from zero,** without lecture or script? _Suggested: yes, the canvas exists for that._
4. **Does the Student see their level?** _Suggested: yes, in plain words such as "solved alone, check on Tuesday", without numbers._
5. **How firmly does the AI lead?** _Suggested: it always has a next step ready and never insists on it._

**To work out in later sessions:**

- The ladder for concepts, facts and proofs, each with a worked example like the one above.
- How to explain: try the order above on three very different KCs and see where it breaks.
- One canvas for the whole Course or one per Topic? One for all shows connections across Topics, but can get too big.
- What the AI can place on the canvas reliably: which drawings and which things to play with, and how we know they are correct.
- Subjects where a spatial map may not fit, such as long proofs or plain facts.
- Tasks that test several KCs at once: which level moves when only a part is right?
- Where tasks and their twins come from, and how we know they are correct.
- Different Students: one who is bored, one who is anxious, one who only clicks through.
- What the AI remembers about a Student besides the levels.

## From here to the build

1. **Test the canvas first, by hand.** It is the biggest unknown, and more theory won't settle it. Prepare one real KC on an existing whiteboard app, following "How the AI explains", and study it there. Then do two tasks on paper, with the map closed.
2. Decide with that experience: keep the canvas, change it or drop it. The rest of the system works without it, but levels 0 and 1 then need another form.
3. Answer the open questions and fill the gaps, one part per session. Repeat the test whenever a part changes a lot, until a session feels right.
4. Freeze the document, then write the specs for the rebuild on top of the Knowledge map.

[^ids]: `LS` [learning science](research/learning-science.md), `TUT` [human tutoring](research/human-tutoring.md), `ITS` [intelligent tutoring systems](research/intelligent-tutoring-systems.md), `LLM` [LLM tutoring](research/llm-tutoring.md), `AM` [assessment and metacognition](research/assessment-and-metacognition.md), `MOT` [motivation and emotion](research/motivation-and-emotion.md), `UX` [learning interfaces](research/learning-interfaces.md), `STU` [strong students](research/strong-students.md).

[^blunt]: [Karpicke & Blunt 2011](https://pubmed.ncbi.nlm.nih.gov/21252317/), with university students and short science texts. It isn't in docs/research yet.

[^scaffold]: Argued in [this 2025 paper in Instructional Science](https://link.springer.com/article/10.1007/s11251-025-09764-1), which also reports that studies disagree on which kind of map teaches best. Only a search summary was read, not the paper, and it isn't in docs/research yet.
