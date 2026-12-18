// Public API of the chapters feature for server code only.
import "server-only";

export { getChapter, getSummary } from "./server/queries";
export { startChapter } from "./server/start-chapter";
// The chapter smoke check runs the writing and asking steps alone.
export { askChapter } from "./server/improve";
export { referencesIn } from "./domain/references";
export { writeChapter } from "./workflows/write-chapter";
// A session can start with the Student's own question or exercise.
export { askOwnQuestion, readOwnExercise } from "./server/own-start";
// The graph page and the session's offer of it.
export { getGraphPage } from "./server/queries";
// The graph smoke check saves a small graph and compares it.
export { compareGraph, getGraph, saveGraph } from "./server/graph";
// The developer area shows each call's settings, prompt and answer form.
export { chapterSettings } from "./ai/chapter";
export { checkSchema, checkSettings } from "./ai/check";
export { fixSchema, fixSettings } from "./ai/fix";
export { askSchema, askSettings } from "./ai/ask";
export { graphCallSchema, graphSettings } from "./ai/graph";
export { ownStartSchema, ownStartSettings } from "./ai/own-start";
