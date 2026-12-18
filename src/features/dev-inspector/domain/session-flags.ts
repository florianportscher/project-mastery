import type { SessionData } from "@/features/dev-inspector/domain/session-events";
import type { DevCall } from "@/features/dev-inspector/types";

/** A spot of a session worth a look, and the row that shows it. */
export type SessionFlag = { text: string; rowId: string };

/**
 * The spots of a session worth a look: the checks of `case scan`, on what
 * the timeline reads. A call's missing answer is not checked: the call list
 * carries no output.
 */
export function sessionFlags(
  data: SessionData,
  calls: readonly DevCall[],
): SessionFlag[] {
  const { session, chapter, kcNames } = data;
  const flags: SessionFlag[] = [];
  const flag = (text: string, rowId: string) => flags.push({ text, rowId });
  const kc = (id: string) => kcNames.get(id) ?? id.slice(0, 8);

  if (chapter && ["failed", "unchecked"].includes(chapter.status))
    flag(`The chapter is ${chapter.status}`, `chapter-${chapter.id}`);
  if (!chapter && session.finishedAt && data.tasks.length > 0)
    flag("A session without a chapter finished", "finish");
  for (const c of calls)
    if (c.level === "ERROR" || c.level === "WARNING")
      flag(`Call ${c.name} ${c.level.toLowerCase()}`, `call-${c.id}`);
  for (const t of data.tasks) {
    const label = `${t.kind === "quick" ? "Quick question" : `Task (${t.kind})`} "${t.statement.slice(0, 40)}"`;
    const row = `task-${t.id}`;
    const answers = data.answers.filter((a) => a.taskId === t.id);
    if (t.kind !== "quick" && !t.steps)
      flag(`${label} has no steps: it could not be judged`, row);
    if (answers.length === 0 && session.finishedAt)
      flag(`${label} was never answered, and the session finished`, row);
    for (const a of answers) {
      const results = data.results.filter((r) => r.answerId === a.id);
      if (t.kind !== "quick" && results.length === 0)
        flag(`${label}: the answer has no results`, `answer-${a.id}`);
      for (const r of results) {
        if (r.disputed)
          flag(
            `${label}: "That's not right" on ${kc(r.kcId)} (${r.verdict})`,
            `result-${r.id}`,
          );
        if (r.verdict === "untestable" || r.verdict === "open")
          flag(`${label}: ${kc(r.kcId)} stays ${r.verdict}`, `result-${r.id}`);
      }
      if (a.correction && !a.correctedJudgement)
        flag(
          `${label}: a correction was sent and not judged`,
          `answer-${a.id}`,
        );
    }
  }
  const wrong = data.results.filter((r) => r.verdict === "wrong").length;
  if (data.results.length > 0 && wrong / data.results.length > 0.5)
    flag(`${wrong} of ${data.results.length} results are wrong`, "finish");
  if (session.rating && session.rating <= 2)
    flag(`Rated ${session.rating}/5`, "rating");
  return flags;
}
