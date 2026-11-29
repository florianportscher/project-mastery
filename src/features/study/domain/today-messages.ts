/**
 * The first messages the Today card's buttons send as the Student in a new
 * Chat. The new Chat page sends only these, so a link can't put other words
 * in the Student's mouth.
 */
export const TODAY_MESSAGES = {
  start: "Let's start.",
  review: "Let's review.",
  exam: "Exam problems please.",
} as const;

/** The first message of a Chat that studies one Topic. */
export function topicMessage(name: string): string {
  return `Let's study ${name}.`;
}

/**
 * The first message for `?topic=<id>` in a new Chat: built from the name of
 * a stored Topic of this Course, so a link can't put free text in the
 * Student's mouth. An unknown id, or one of another Course, gives none.
 */
export function topicMessageFor(
  topics: ReadonlyArray<{ id: string; name: string }>,
  topicId: unknown,
): string | undefined {
  const topic = topics.find(({ id }) => id === topicId);
  return topic && topicMessage(topic.name);
}

/** The fixed messages the Chat's quick replies send as the Student. */
export const QUICK_REPLIES = [
  "Explain it differently.",
  "Show me an example.",
  "I know this, test me.",
  "Let's wrap up.",
] as const;

export const SESSION_LENGTHS = [15, 30, 45] as const;

export function sessionLength(value: unknown): number | undefined {
  const minutes = Number(value);
  return SESSION_LENGTHS.find((length) => length === minutes);
}

export const MOCK_REVIEW_MESSAGE = "Let's go through my mock exam.";

export function isTodayMessage(text: unknown): text is string {
  return Object.values(TODAY_MESSAGES).some((message) => message === text);
}
