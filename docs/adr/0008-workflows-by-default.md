# Workflows by default, agents where they pay off

> Amended by [ADR 0037](0037-tutoring-from-chapters-tasks-and-calculated-state.md): the AI helping a Student study in a Chat is gone. Tutoring runs as workflows (the chapter with its check and fix, the tasks, the Mock exam) and short calls; no call picks its own next step.

**Context.** Most of the product (ingestion, exam analysis, plan building, review scheduling) is a known sequence of steps. Autonomous agent loops cost more and behave less predictably.

**Decision.** Build fixed pipelines with LLM steps by default. Use agent loops with tools where the path cannot be known in advance, mainly the AI helping a Student study in a Chat (looking up course material, recording mastery, scheduling reviews).

**Consequences.** Lower and more predictable cost per student, and steps that can be tested on their own.
