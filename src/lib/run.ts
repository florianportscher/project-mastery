/**
 * The piece of work an AI call or event belongs to: the parse of a Material
 * (its id), the preparation of a Course (its id), or a session of the Student
 * with the tutor (its id).
 */
export type Run = { kind: "parse" | "prepare" | "session"; id: string };
