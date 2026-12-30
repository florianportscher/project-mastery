/**
 * The piece of work an AI call or event belongs to: the parse of a Material
 * (its id), the preparation of a Course (its id), the planning of a
 * Course (its session), or the work on a topic (its session).
 */
export type Run = {
  kind: "parse" | "prepare" | "session" | "topic";
  id: string;
};
