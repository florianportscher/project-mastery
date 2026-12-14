import { AgentError } from "./config";
import type { SessionSnapshot } from "./session-bundle";

/** Reads every row a staging table query selects (PostgREST, e.g. `tasks?id=eq.…&select=…`). */
export type Rows = <T>(query: string) => Promise<T[]>;

const UUID = /^[0-9a-f-]{36}$/i;

const list = (ids: string[]) => `in.(${ids.join(",")})`;

type SessionRow = {
  id: string;
  course_id: string;
  chapter_id: string | null;
  started_on: string;
  started_at: string;
  finished_at: string | null;
  self_rating: string | null;
  rating: number | null;
  rating_note: string | null;
  question: string | null;
};

/**
 * A session with its chapter, tasks, answers and results as the staging
 * database holds them (`pnpm archive session`). The photos' storage paths
 * stay out: an answer keeps how many there were.
 */
export async function fetchSessionSnapshot(
  sessionId: string,
  rows: Rows,
): Promise<SessionSnapshot> {
  if (!UUID.test(sessionId))
    throw new AgentError(`"${sessionId}" is not a session id (a UUID).`);
  const [session] = await rows<SessionRow>(
    `sessions?id=eq.${sessionId}&select=id,course_id,chapter_id,started_on,started_at,finished_at,self_rating,rating,rating_note,question`,
  );
  if (!session) throw new AgentError(`No session ${sessionId} on staging.`);
  const [course] = await rows<{ id: string; name: string }>(
    `courses?id=eq.${session.course_id}&select=id,name`,
  );
  const [chapter] = session.chapter_id
    ? await rows<{
        id: string;
        status: string;
        version: number;
        text: string;
        previous_text: string | null;
        question: string | null;
        reply: string | null;
      }>(
        `chapters?id=eq.${session.chapter_id}&select=id,status,version,text,previous_text,question,reply`,
      )
    : [];
  const chapterKcs = chapter
    ? await rows<{ kc_id: string }>(
        `chapter_kcs?chapter_id=eq.${chapter.id}&select=kc_id&order=position`,
      )
    : [];
  const tasks = await rows<{
    id: string;
    kind: string;
    earlier: boolean;
    statement: string;
    choices: string[] | null;
    correct_choice: number | null;
    steps: unknown;
    solution: string | null;
    final_answers: unknown;
    created_at: string;
  }>(
    `tasks?session_id=eq.${sessionId}&select=id,kind,earlier,statement,choices,correct_choice,steps,solution,final_answers,created_at&order=created_at`,
  );
  const taskIds = tasks.map((t) => t.id);
  const taskKcs = taskIds.length
    ? await rows<{ task_id: string; kc_id: string }>(
        `task_kcs?task_id=${list(taskIds)}&select=task_id,kc_id`,
      )
    : [];
  const answers = taskIds.length
    ? await rows<{
        id: string;
        task_id: string;
        choice: number | null;
        text: string | null;
        read: string | null;
        photos: unknown[] | null;
        help: unknown;
        judgement: unknown;
        correction: string | null;
        corrected_judgement: unknown;
        created_at: string;
      }>(
        `answers?task_id=${list(taskIds)}&select=id,task_id,choice,text,read,photos,help,judgement,correction,corrected_judgement,created_at&order=created_at`,
      )
    : [];
  const results = answers.length
    ? await rows<{
        id: string;
        answer_id: string;
        kc_id: string;
        verdict: string;
        day: string;
        mistake: string | null;
        disputed: boolean;
        created_at: string;
      }>(
        `results?answer_id=${list(answers.map((a) => a.id))}&select=id,answer_id,kc_id,verdict,day,mistake,disputed,created_at&order=created_at`,
      )
    : [];
  const kcIds = [
    ...new Set([
      ...chapterKcs.map((k) => k.kc_id),
      ...taskKcs.map((k) => k.kc_id),
      ...results.map((r) => r.kc_id),
    ]),
  ];
  const kcs = kcIds.length
    ? await rows<{ id: string; name: string }>(
        `kcs?id=${list(kcIds)}&select=id,name`,
      )
    : [];
  return {
    course: { id: session.course_id, name: course?.name ?? "(deleted)" },
    session: {
      id: session.id,
      startedOn: session.started_on,
      startedAt: session.started_at,
      finishedAt: session.finished_at,
      selfRating: session.self_rating,
      rating: session.rating,
      ratingNote: session.rating_note,
      question: session.question,
    },
    chapter: chapter
      ? {
          id: chapter.id,
          status: chapter.status,
          version: chapter.version,
          text: chapter.text,
          previousText: chapter.previous_text,
          question: chapter.question,
          reply: chapter.reply,
          kcIds: chapterKcs.map((k) => k.kc_id),
        }
      : null,
    kcs,
    tasks: tasks.map((t) => ({
      id: t.id,
      kind: t.kind,
      earlier: t.earlier,
      statement: t.statement,
      choices: t.choices,
      correctChoice: t.correct_choice,
      steps: t.steps,
      solution: t.solution,
      finalAnswers: t.final_answers,
      kcIds: taskKcs.filter((k) => k.task_id === t.id).map((k) => k.kc_id),
      createdAt: t.created_at,
    })),
    answers: answers.map((a) => ({
      id: a.id,
      taskId: a.task_id,
      choice: a.choice,
      text: a.text,
      read: a.read,
      photos: a.photos?.length ?? 0,
      help: a.help,
      judgement: a.judgement,
      correction: a.correction,
      correctedJudgement: a.corrected_judgement,
      createdAt: a.created_at,
    })),
    results: results.map((r) => ({
      id: r.id,
      answerId: r.answer_id,
      kcId: r.kc_id,
      verdict: r.verdict,
      day: r.day,
      mistake: r.mistake,
      disputed: r.disputed,
      createdAt: r.created_at,
    })),
  };
}
