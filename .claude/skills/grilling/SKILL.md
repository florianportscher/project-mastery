---
name: grilling
description: Interview the maintainer about a plan or idea until every decision that is theirs is made. Use when they say "grill me" or want an idea stress-tested before it is built.
---

# Grilling

A plan is a tree: some decisions only make sense after others. Two kinds hang on it. **Product decisions** change what a Student sees or can do, what their data means, what running it costs, or what gets built when: those are the maintainer's. Everything else you settle yourself, with one line of reason. What [VISION.md](../../../VISION.md) or an ADR already answers is settled.

Work in rounds. Ask every product decision that can be asked now with `AskUserQuestion`, in the words of someone using the app, with the facts needed to decide, two to four options with their trade-offs, and your recommendation first. Look facts up yourself. Each answer opens the next questions; leave a question that depends on an open one for the next round.

When nothing is open, close with the finished thing as its user meets it, step by step, then what it leaves out, then your own decisions in one line each. Ask what in it would make them say "this is not what I wanted". Build only after their yes; for a large plan, write it into an issue so that a fresh session can build it.
