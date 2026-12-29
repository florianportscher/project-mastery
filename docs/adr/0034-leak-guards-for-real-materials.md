# Leak guards for real Materials

**Context.** The repo is public, and so is every pushed branch, issue, PR and comment. Real Courses hold other people's lecture slides and scripts, and agents that work with them also commit and write GitHub text.

**Decision.**

- **Document files need an allowlist line.** The git hooks refuse a PDF, PPTX, PPT, DOCX, DOC, KEY or ODP unless `tools/leak-guard/allowlist.txt` lists its path and sha256.
- **Quotes are caught by fingerprints.** `pnpm leak-guard fingerprints` hashes every 8-word window of the staging chunks and adds them to a file in the private cases repo (`MASTERY_CASES_DIR`, default `~/project-mastery-cases`). The pre-push hook refuses an added line that contains such a window, and the Bash guard refuses `gh` commands whose text does. Both name the line, never the Material. There is no override: rewrite the line.
- **Without the fingerprint file both checks refuse** and name the command that makes it.

**Consequences.** Real text cannot leave through a commit, push or `gh` call by accident. Images, quotes under 8 words and Materials that never were on staging pass, such as the tutoring lab's course folders, so text from those must not be copied here at all.
