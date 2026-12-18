# Tutoring, as built

How tutoring behaves is in [the blueprint](../tutoring-blueprint.md), why it is built this way in [the technical design](../tutoring-technical-design.md) and [ADR 0037](../adr/0037-tutoring-from-chapters-tasks-and-calculated-state.md). This page says where each part lives. It follows the design: where the two differ, the code is the truth and the design is to be fixed.

## Rules the code keeps

- **Code decides, the AI writes and judges.** Priority, order, levels, dates and the next step are pure functions in `plan/domain/`, calculated on every read from what the Student did. No call picks its own next step.
- **One reader for the Materials.** Every call gets Materials and Exercises through `plan/server/sources.ts`, which leaves out excluded Materials and Reserved exams. Only the preparation and feedback of a Mock exam ask for a Reserved exam. One test covers it for all calls.
- **One AI task, `tutoring`** (`AI_MODEL_TUTORING`). The trace name tells the calls apart. Every call goes through `usage`. The Daily limit stops new writing; feedback on something already handed in ignores it.
- **Only what was written and what the Student did is stored.** Levels, dates and Priority are never stored.

## Features

Each imports only the ones before it.

| Feature    | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plan`     | Priority, order, the goal's line, levels, mixing and the choice of a task (`domain/`); the Plan page and the Materials reader                                                                                                                                                                                                                                                                                                                                              |
| `chapters` | The chapter workflow (write, check, fix), asking and improving one passage, the Summary, the graph with its call, the call `own-start`                                                                                                                                                                                                                                                                                                                                     |
| `tasks`    | Quick questions, task preparation (`tasks`, `solve`), answers with feedback and help, the math runner (a failing calculation ends in a last round without numbers, never in a missing task), the steps by part, the damaged-word and missing-information checks and the formatter that writes numbers in the Course language (`domain/placeholders.ts`, `domain/damaged-words.ts`, `domain/shown-statement.ts`), and the Mock exam: preparation, clock, feedback and pages |
| `session`  | The next step, Start and Continue, the preparation of the next session in the background, the closing page, the own question and photo                                                                                                                                                                                                                                                                                                                                     |

## The calls

Eleven calls, all task `tutoring`. Reasoning is `high` for `chapter`, `low` for `quick-questions`, `own-start` and `help`, `medium` for the rest.

| Call                                                    | Where          |
| ------------------------------------------------------- | -------------- |
| `chapter`, `check`, `fix`                               | `chapters/ai/` |
| `ask`, `own-start`, `graph`                             | `chapters/ai/` |
| `quick-questions`, `tasks`, `solve`, `feedback`, `help` | `tasks/ai/`    |

Background work runs as workflows: `session/workflows/prepare-session.ts` starts the chapter (`chapters/workflows/write-chapter.ts`) and the tasks (`tasks/workflows/prepare-tasks.ts`) ahead, at most 3 calls a minute when `AI_RPM` is 5 (`paceCall`). Mock exams use `prepare-exam.ts` and the feedback workflow in `exam-steps.ts`, with the clock in `exam-clock.ts`.

## Stored

`sessions`, `session_preparations`, `chapters`, `chapter_kcs`, `tasks`, `task_kcs`, `answers`, `results`, `graphs` and `exam_runs`. Each has `owner` and `course_id`, Row Level Security for the owner, and goes with its Course. The old tables (Chats, Questions, Attempts and others) stay unread until #623 drops them.

## Pages

Plan (home), Summary, Graph, Course map, Mock exam and Setup in the sidebar; a session at `/courses/[id]/session`, a chapter, a task and a Mock exam run under it.

## Checks

`pnpm smoke chapter`, `tasks`, `graph` and `mock` each run one plumbing check on a real model; `e2e/` runs a whole session on the mock.

## How tutoring works, in the developer area

The tab **How tutoring works** (`/dev/courses/[courseId]/tutoring`) describes tutoring as built: the session's steps as boxes (`dev-inspector/domain/tutoring-boxes.ts`), the harness around every call and the tables (`tutoring-harness.ts`, `tutoring-data.ts`). Prompts, settings and answer forms are read live from what `chapters`, `tasks` and `brief` export through `server.ts`; numbers come from the constants the code uses. A session report's **How this works** opens the same panel, and says when the step changed since that session.

`evals/tutoring-check.test.ts` keeps it true. Each box lists its source files, and the test compares their hash, without comments and layout, with `evals/tutoring-fingerprints.json`; every non-test file in `domain/`, `ai/`, `server/` and `workflows/` of `plan`, `chapters`, `tasks` and `session` must belong to a box or to its ignore list. When a box's code changes, fix its text in `tutoring-boxes.ts` if needed, then confirm the box with `pnpm tutoring:confirm <box> "<what changed, in one sentence>" --pr <n>`, or `pnpm tutoring:confirm <box> --unchanged` when the Student sees no difference. A change line goes into `tutoring-changes.json` and shows under Recently changed; CI fails on one without its PR number.
