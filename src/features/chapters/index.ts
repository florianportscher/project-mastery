// Public API of the chapters feature for any code, client or server.
// Server-only exports live in `server.ts`.
export { ChapterView } from "./components/chapter-view";
export { ChapterText } from "./components/chapter-text";
export { SummaryLink } from "./components/summary-link";
export { SummaryPage } from "./components/summary-page";
export { chapterPath, summaryPath } from "./domain/chapter-paths";
export {
  chapterKcs,
  knowledgeFrom,
  quickQuestionKcs,
  type ChapterKcsInput,
} from "./domain/chapter-kcs";
