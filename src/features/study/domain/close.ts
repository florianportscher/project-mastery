/**
 * The close of an ended Study session (#187, #251): what its `close` call
 * reads.
 */
import { textPieces } from "@/lib/ai/reply";

/** A Memory longer than this is condensed by the close call. */
const CONDENSE_MEMORY_FROM = 3_000;

/** What the close instructions ask of a Topic note. */
export const ASKED_TOPIC_NOTE_LENGTH = 1_500;
// The database stores at most 3,000 characters per note; the model's schema has
// no maximum (#533), so a longer note fails the close at storing.

/** The most open wrong ideas a Topic note keeps. */
export const MAX_OPEN_WRONG_IDEAS = 5;
export const MAX_OPEN_WRONG_IDEA_LENGTH = 200;

/**
 * A wrong idea a Student showed on a KC that no answer without help has
 * corrected since (#536). Stored with its Topic's note.
 */
export type OpenWrongIdea = { kcId: string; text: string };

/**
 * The open wrong ideas of a stored `topic_notes.open_wrong_ideas`, an
 * entry of any other shape skipped.
 */
export function openWrongIdeasOf(stored: unknown): OpenWrongIdea[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const { kcId, text } = item as Record<string, unknown>;
    return typeof kcId === "string" && typeof text === "string"
      ? [{ kcId, text }]
      : [];
  });
}

export type TouchedTopic = {
  id: string;
  name: string;
  /** Its Topic note; null before the first. */
  note: string | null;
  /** The open wrong ideas of the last close, carried over unless corrected. */
  openWrongIdeas: OpenWrongIdea[];
};

export type CloseSource = {
  messages: Array<{ role: string; parts: unknown }>;
  questions: Array<{
    prompt: string;
    answer: string | null;
    attempts: Array<{
      kcId: string;
      kcName: string;
      result: string;
      help: string;
    }>;
  }>;
  topics: TouchedTopic[];
  memory: string;
};

export type CloseInput = {
  /** The messages' text, tool calls and other parts left out. */
  transcript: Array<{ role: "student" | "tutor"; text: string }>;
  questions: CloseSource["questions"];
  /** The Topics to write a note for; none without Attempts. */
  topics: TouchedTopic[];
  memory: string;
  condensesMemory: boolean;
};

export type TopicNote = {
  topicId: string;
  text: string;
  openWrongIdeas: OpenWrongIdea[];
};

/** The close call's notes, trimmed to what the session gets. */
export type CloseNotes = {
  /**
   * One note per touched Topic at most, each replacing the old one with its
   * open wrong ideas.
   */
  topicNotes: TopicNote[];
  memoryLines: string[];
  condensedMemory: string | null;
};

const transcriptText = (parts: unknown) =>
  textPieces(parts)
    .map((text) => text.trim())
    .filter(Boolean)
    .join("\n");

/**
 * The close call's input; null when the session has no Student message,
 * which gets no call.
 */
export function buildCloseInput(source: CloseSource): CloseInput | null {
  if (!source.messages.some(({ role }) => role === "user")) return null;
  const transcript = source.messages
    .filter(({ role }) => role === "user" || role === "assistant")
    .map(({ role, parts }) => ({
      role: role === "user" ? ("student" as const) : ("tutor" as const),
      text: transcriptText(parts),
    }))
    .filter(({ text }) => text !== "");
  return {
    transcript,
    questions: source.questions,
    topics: source.topics,
    memory: source.memory,
    condensesMemory: source.memory.length > CONDENSE_MEMORY_FROM,
  };
}

/**
 * The Topic notes to store: one per Topic of the input, the first for a
 * Topic given twice; a note for any other Topic is dropped. An open wrong
 * idea is kept only on a KC the input names: one of the session's Attempts
 * or one of the carried-over ideas.
 */
export function touchedTopicNotes(
  input: CloseInput,
  notes: TopicNote[],
): TopicNote[] {
  const touched = new Set(input.topics.map(({ id }) => id));
  const knownKcs = new Set([
    ...input.questions.flatMap(({ attempts }) =>
      attempts.map(({ kcId }) => kcId),
    ),
    ...input.topics.flatMap(({ openWrongIdeas }) =>
      openWrongIdeas.map(({ kcId }) => kcId),
    ),
  ]);
  const kept = new Map<string, TopicNote>();
  for (const note of notes) {
    if (!touched.has(note.topicId) || kept.has(note.topicId)) continue;
    kept.set(note.topicId, {
      topicId: note.topicId,
      text: note.text,
      openWrongIdeas: note.openWrongIdeas.filter(({ kcId }) =>
        knownKcs.has(kcId),
      ),
    });
  }
  return [...kept.values()];
}
