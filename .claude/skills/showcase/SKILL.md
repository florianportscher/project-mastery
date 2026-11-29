---
name: showcase
disable-model-invocation: true
description: "Bring the repository's public face up to date after larger changes: README, its diagrams and screenshot, demo, repo description. Run by the user, from time to time."
---

**Started with `shift`**, from the shift, nobody answers: decide where something is open and note it in your last message.

The README is a **landing page**: a visitor who knows nothing about the app skims it in two minutes and leaves knowing three things. Everything else lives in the docs it links to.

## The shape

The top: one-sentence pitch, the demo link, who built it and how (one developer directing Claude Code agents), one large screenshot. Then exactly three sections, each a few sentences plus one visual:

1. **What it is for**: the student's problem, why this app over studying alone or with a chatbot, and how to use it in four steps.
2. **How it works**: the Knowledge map as the central data structure, built once per Course from its Materials, then the base of knowledge tracking and the plan. A Mermaid flowchart, then a short bullet per part.
3. **How it is built**: the human's loop with the skill suite, as a Mermaid flowchart and a table of what you type and what happens.

A short Status paragraph with links to ROADMAP, VISION, CONTRIBUTING and the license closes it.

**Budget: 900 words**, diagrams and table included (`wc -w README.md`). Each visual carries the explanation and the text connects it: screenshots for what a Student sees, Mermaid for anything that flows, tables for what one looks up. A detail that does not answer one of the three questions moves to the doc that owns it, behind a link. Words follow [GLOSSARY.md](../../../GLOSSARY.md), with each term explained in plain words where it first appears; [VISION.md](../../../VISION.md) is the source for the product claims.

## Steps

1. **What changed.** Read `git log` since `README.md` was last touched, and the code of every feature those commits changed. List what the README claims that is no longer true, and what changed in the three answers.
2. **README.** Edit it until every claim matches the running app and the shape and budget above hold. The diagrams match [knowledge-map.md](../../../docs/features/knowledge-map.md), [tutoring.md](../../../docs/features/tutoring.md) and the skills in [commands.md](../../../docs/agents/commands.md).
3. **Demo.** Open the demo (the link in the README) with the `run-app` skill and walk what the README tells a visitor to do. Done when every sentence about the demo is true for what the page shows, and a visitor lands on something that explains itself. The demo runs on production, which lags `main` until the next release: when the UI changed since then, say so to the user and do steps 3 and 4 after the release.
4. **Screenshot.** Retake `docs/screenshots/` from the demo when its page changed visibly: a wide desktop viewport, cropped to what the caption shows, readable at GitHub's README width.
5. **Repository page.** Compare the GitHub description, homepage and topics (`gh repo view`) with the README's pitch. Show the user the proposed text and change them with `gh repo edit` once they agree.
