# Project Mastery

[![CI](https://github.com/florianportscher/project-mastery/actions/workflows/ci.yml/badge.svg)](https://github.com/florianportscher/project-mastery/actions/workflows/ci.yml)
[![License: PolyForm Noncommercial](https://img.shields.io/badge/license-PolyForm%20Noncommercial-blue)](LICENSE)

**A personal AI tutor that gets you ready for a university exam, from your own course materials.**

Built by **Florian Portscher** with Claude Code: I decide what the product does and try every change; agents write, test and review the code ([how](#how-it-is-built)).

## What it is for

Students lose much of their study time to organising: finding what matters in hundreds of slides, guessing what the exam asks, planning. The rest often goes into rereading and cramming, which don't last. Project Mastery is meant to work like a private tutor who has read the whole course: it knows what the exam will probably ask, explains one idea at a time from your own materials, has you solve tasks alone, finds the step where you went wrong, and brings things back before you forget them.

The goals, in the order that counts, are in [VISION.md](VISION.md).

## Status

**Being rebuilt, December 2026.** The first version turned a course into a map of 100 or more skills and planned every step in code. It worked, but it didn't teach well enough. A small prototype outside this repository showed a simpler way: a few plain text files per course, one agent that leads the session, and independent checks wherever a mistake would mislead a student. The app is being rebuilt around it ([docs/rebuild.md](docs/rebuild.md)); the first version is in the tag [`before-rebuild-2026-12-27`](https://github.com/florianportscher/project-mastery/tree/before-rebuild-2026-12-27).

What works today: accounts, courses, uploading and sorting materials, and reading PDFs into text with formulas and page numbers. Next steps are in [ROADMAP.md](ROADMAP.md).

## How it works

```mermaid
flowchart LR
  upload[/"Slides, scripts,<br/>exercises, old exams"/] --> storage[("Private storage")]
  storage --> parse["Durable workflow<br/>page images → vision model"]
  parse --> chunks[("Chunks<br/>Markdown + LaTeX,<br/>with page numbers")]
  chunks --> tutor["Tutoring<br/>(being rebuilt)"]
```

- **Next.js and Supabase**, with Row Level Security as the boundary between students, tested in the database itself.
- **Every AI call is priced, recorded and limited** per student and day, and goes through one gateway, so a model is one line of configuration.
- **Long work survives failures:** reading a script of 100 pages is a durable workflow that continues where it stopped.
- **The structure is enforced by lint rules**, not by convention, because agents write the code ([architecture](docs/ARCHITECTURE.md), [decisions](docs/ARCHITECTURE.md#decisions)).

## How it is built

One person and Claude Code. Nobody reads the code line by line, so everything a reader would catch has to be caught by something else.

```mermaid
flowchart LR
  idea(["I describe<br/>what I want"]) --> build["One agent builds it,<br/>uses it in a real browser,<br/>runs all checks"]
  build --> review["A second agent, which has<br/>not seen the work,<br/>reviews the diff"]
  review --> pr["Pull request<br/>with preview"]
  pr --> try{"I try it"}
  try -- approve --> main(["main"])
  try -- comment --> build
```

It used to be more: queues, shifts, a coordinator with several builder agents, an archive of analysed runs. When I measured it, about 70% of the AI budget had gone to agents that other agents had started, and the most expensive part, my own attention, was not spent better. What stayed is one session per change, one independent review, and checks an agent cannot skip: types, about 600 unit tests, browser tests, database policy tests, and a hook that doesn't let it finish while `pnpm check` is red. Agents can use the running app themselves through a small CLI (`pnpm -s agent`).

## Run it locally

See [CONTRIBUTING.md](CONTRIBUTING.md). Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE) (not open source); one adapted third-party skill keeps its own license ([notice](THIRD_PARTY_NOTICES.md)).
