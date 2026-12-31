/**
 * The piece of work an AI call or event belongs to: the parse of a Material
 * (its id), the preparation of a Course (its id), the planning of a
 * Course, the work on a topic, or what the Student asks about it (its
 * session).
 */
export type Run = {
  kind: "parse" | "prepare" | "session" | "topic" | "question";
  id: string;
};
