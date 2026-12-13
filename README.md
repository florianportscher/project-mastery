# Project Mastery

[![CI](https://github.com/florianportscher/project-mastery/actions/workflows/ci.yml/badge.svg)](https://github.com/florianportscher/project-mastery/actions/workflows/ci.yml)
[![License: PolyForm Noncommercial](https://img.shields.io/badge/license-PolyForm%20Noncommercial-blue)](LICENSE)

**A personal AI tutor that gets you ready for a university exam, from your own course materials.**

**[▶ Try the live demo](https://project-mastery-dun.vercel.app/demo)**: no sign-up, opens a sample Linear Algebra course.

Built by **Florian Portscher** with a team of Claude Code agents: I decide the product and architecture and review every change, and agents write the code ([how](#how-it-is-built-one-developer-a-team-of-agents)).

![The Course map: the course's Topics as a map in the order you need to learn them](docs/screenshots/map.png)

## What it is for

Students lose much of their study time to organizing: finding what matters in hundreds of slides, guessing what the exam asks, planning. The rest often goes into rereading and cramming, which don't last. What works (testing yourself, solving real tasks, coming back to them just before you'd forget) is hard to keep up alone. Project Mastery does the organizing and keeps you on those methods.

1. **Set up the course:** upload slides, scripts and old exams, and tell the AI about the exam: date, goal, how much of it you need, how close it will be to the old ones.
2. **Get a map:** the AI turns the materials into Topics in the order you need to learn them.
3. **Follow the plan:** what the old exams test most comes first, each entry with its reason ("In 4 old exam tasks").
4. **Read, connect, solve:** a chapter written for you from your own materials, citing the page; an optional graph of how the ideas fit together; then real and exam-like tasks, today and on later days. A Mock exam closes the course.

## How it works: the knowledge map

Everything rests on one data structure, built once per course and then used in every session.

```mermaid
flowchart LR
  materials[/"Materials<br/>slides, scripts, old exams"/] --> build["Map build<br/>AI, once per course"]
  build --> map[("Knowledge map<br/>Topics → KCs → Prerequisites<br/>+ Exercises, page sources")]
  map --> plan["Plan<br/>Priority and order, by code"]
  brief[/"Brief<br/>date, goal, similarity"/] --> plan
  plan --> session["Session<br/>chapter, graph, tasks"]
  session -- "each answer's verdicts" --> results[("Results<br/>per KC")]
  results --> plan
```

- **The map build** reads the materials and extracts _Knowledge components_ (KCs): small things an exam task can test and a student can learn in one sitting. It links them by Prerequisites, attaches the Exercises and old exam tasks that test them, and groups them into Topics. Every KC points back to the pages it came from.
- **The plan is code, not a prompt.** Priority comes from how many old exam tasks test a KC, what the lecturer stresses and what other KCs need it. The same inputs always give the same order, and the app can say why.
- **Learning state is calculated.** Only what the AI wrote and what you did is stored. Levels and the dates a KC comes back are derived from your results on every read, and answers are checked against answer keys by a math engine ([ADR 0037](docs/adr/0037-tutoring-from-chapters-tasks-and-calculated-state.md)).

Details: [knowledge map](docs/features/knowledge-map.md), [tutoring blueprint](docs/tutoring-blueprint.md), [technical design](docs/tutoring-technical-design.md), [architecture](docs/ARCHITECTURE.md), and the [ADRs](docs/adr/) behind each decision. The stack is Next.js, Supabase (Postgres with Row Level Security, pgvector), the Vercel AI SDK and Vercel Workflow.

## How it is built: one developer, a team of agents

Almost every commit comes from Claude Code agents in a workflow I designed. I make the decisions and check behavior; agents write, review and verify the code; nothing reaches `main` without my approval on GitHub.

```mermaid
flowchart LR
  idea(["Idea or bug"]) --> grill["/grilling<br/>agent interviews me<br/>until every decision is made"]
  grill --> spec["/to-spec<br/>one-page spec issue"]
  spec --> build["/build<br/>builder agents per slice,<br/>reviewer agents, all checks,<br/>live smoke test"]
  build --> pr["Pull request<br/>+ Vercel preview"]
  pr --> review{"I try it<br/>on the preview"}
  review -- approve --> main(["merged to main"])
  review -- "comment" --> build
```

| You type     | What happens                                                                            |
| ------------ | --------------------------------------------------------------------------------------- |
| `/sitting`   | Goes through open PRs and the inbox with you, and lines up the next build queue         |
| `/grilling`  | Questions you about a plan until every decision is settled                              |
| `/to-spec`   | Turns those decisions into a spec issue                                                 |
| `/build <n>` | Builds queued specs end to end, each in its own git worktree, and opens one PR per spec |
| `/garden`    | Simplifies the code areas that changed most and tries to break them                     |

Agents verify their own work: they drive the running app in a real browser (`pnpm -s agent`), lint rules enforce the architecture's boundaries, and an agent cannot stop until `pnpm check` passes. The rules behind the setup are in [docs/agents/harness.md](docs/agents/harness.md), and all commands are listed in [commands.md](docs/agents/commands.md).

## Status

A working prototype: the whole loop runs on real course material, but it is not yet tested with students. It runs on free-credit AI models, so replies and map builds can be slow. Next steps are in [ROADMAP.md](ROADMAP.md), and the product principles in [VISION.md](VISION.md).

To run it locally, see [CONTRIBUTING.md](CONTRIBUTING.md). Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE) (not open source); third-party skills in `.claude/skills/` keep their own licenses ([notices](THIRD_PARTY_NOTICES.md)).
