// Public API of the chapters feature for any code, client or server.
// Server-only exports live in `server.ts`.
export { ChapterView } from "./components/chapter-view";
export { ChapterText } from "./components/chapter-text";
export { SummaryLink } from "./components/summary-link";
export { SummaryPage } from "./components/summary-page";
export { chapterPath, graphPath, summaryPath } from "./domain/chapter-paths";
export {
  chapterKcs,
  knowledgeFrom,
  quickQuestionKcs,
  type ChapterKcsInput,
} from "./domain/chapter-kcs";
export { GraphScreen } from "./components/graph-page";
export { GraphLink } from "./components/graph-link";
export { GraphOffer } from "./components/graph-offer";
// The developer area puts the chapter's limits into its rules.
export {
  MAX_ASK_RUNS,
  MAX_CHECK_IMAGES,
  MAX_FIX_RUNS,
} from "./domain/chapter-limits";
export { CHAPTER_SIZE } from "./domain/chapter-kcs";
export { MOST_MISSING } from "./domain/graph";
