# Ingestion: read every upload once

**Context.** Answers must be able to cite the slide or page they rest on. Course PDFs are full of formulas, diagrams and scans, which plain text extraction loses.

**Decision.** Read each upload once, in a background workflow: render each page to an image, have a vision model write it as Markdown with LaTeX, and store it as chunks that keep their page numbers. Everything else reuses the chunks, with one exception: the calls that set, solve and grade a task also get the pages whose figures it depends on as images, because a figure in words can lose what the task needs (positions of points, the arrows of a hand-drawn graph). About $0.0002 per page and call.

- **One call per batch of pages**, with each page's image and its text layer as a hint; the image wins, because text layers garble formulas. The call labels each unit (heading, content, exercise, solution, admin), describes figures in words, and leaves out headers, footers and logos.
- **Each page's result is stored**, so a retried parse skips finished pages. A page that keeps failing is stored as `unreadable`, the parse goes on, and the Materials page lists it.
- **No call for nothing:** blank pages and slides that only repeat the start of the next one are skipped.
- **A dead parse can be started again:** each step sets a heartbeat, and a parse without one for 30 minutes counts as failed.

**Consequences.** A Material costs its vision calls once, however often it is used, and a wrong transcription is wrong everywhere until the Material is parsed again. The prototype in the tutoring lab transcribes differently (whole document as context, about ten pages written per call); which one stays is decided in the rebuild ([rebuild.md](../rebuild.md)).
