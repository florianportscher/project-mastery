import type { CallReading } from "@/features/dev-inspector/domain/call-reading";
import type { LevelChange } from "@/features/dev-inspector/domain/level-replay";
import type {
  FeedbackLine,
  SessionAnswer,
  SessionData,
  SessionTask,
} from "@/features/dev-inspector/domain/session-data";

/** One thing that happened, in the order a person reads it. */
export type StoryItem = { id: string; time: string | null } & (
  | { kind: "call"; reading: CallReading }
  /** Said or done by the Student. */
  | {
      kind: "student";
      title: string;
      text: string;
      /** The call that was sent the photos. */
      photosOf?: string;
    }
  /** Text the Student was shown. */
  | { kind: "shown"; title: string; text: string; long?: boolean }
  | {
      kind: "choice";
      question: string;
      choices: string[];
      right: number | null;
      /** Undefined when not answered, null for "I don't know". */
      chosen: number | null | undefined;
    }
  | { kind: "task"; task: SessionTask; kcs: string[]; stepKcs: string[] }
  | {
      kind: "feedback";
      title: string;
      lines: Array<FeedbackLine & { where: string; kc: string }>;
    }
  | {
      kind: "results";
      results: Array<{
        id: string;
        kc: string;
        verdict: string;
        disputed: boolean;
        mistake: string | null;
        change: LevelChange | null;
      }>;
    }
  | { kind: "note"; text: string }
);

export type PhaseKind =
  "own" | "quick" | "chapter" | "prepare" | "task" | "graph" | "other" | "end";

/** A stretch of the session about one thing, such as one task. */
export type StoryPhase = {
  id: string;
  kind: PhaseKind;
  title: string;
  /** What it is about, in a few words. */
  about: string;
  time: string;
  items: StoryItem[];
  readings: CallReading[];
};

const SELF_RATINGS: Record<string, string> = {
  new: "This is new to me",
  seen: "I have seen this before",
  can_do: "I can do this",
};

const clip = (text: string, max = 90) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
};

const at = (time: string) => Date.parse(time);
const byTime = (a: StoryItem, b: StoryItem) =>
  a.time && b.time ? at(a.time) - at(b.time) : 0;

const callItem = (reading: CallReading): StoryItem => ({
  id: `call-${reading.call.id}`,
  kind: "call",
  time: reading.call.startTime,
  reading,
});

const endOf = (reading: CallReading) =>
  reading.call.endTime ?? reading.call.startTime;

const partText = (reading: CallReading, title: string) =>
  reading.parts.find((p) => p.title === title)?.text ?? "";

const replyOf = (reading: CallReading) => {
  const answer = reading.answer as { reply?: unknown } | null;
  return typeof answer?.reply === "string" ? answer.reply : "";
};

/** A question, the call that answered it and the reply, as three items. */
function exchange(
  reading: CallReading,
  asked: { title: string; text: string },
  reply: string,
): StoryItem[] {
  const { id } = reading.call;
  return [
    {
      id: `asked-${id}`,
      kind: "student",
      time: reading.call.startTime,
      ...asked,
    },
    callItem(reading),
    ...(reply
      ? [
          {
            id: `reply-${id}`,
            kind: "shown" as const,
            time: endOf(reading),
            title: "Reply",
            text: reply,
          },
        ]
      : []),
  ];
}

const failed = (reading: CallReading) => reading.call.level === "ERROR";

/**
 * A session told in the order the Student went through it: each phase holds
 * what the Student did and saw, with the model calls where they happened.
 */
export function sessionStory(
  data: SessionData,
  readings: readonly CallReading[],
): StoryPhase[] {
  const { session, chapter } = data;
  const kc = (id: string) => data.kcNames.get(id) ?? id.slice(0, 8);
  const names = (ids: readonly string[]) => [...new Set(ids)].map(kc);
  const named = (...of: string[]) =>
    readings.filter((r) => of.includes(r.call.name));
  const phases: StoryPhase[] = [];
  const add = (
    phase: Omit<StoryPhase, "readings" | "time"> & { time?: string },
  ) => {
    if (phase.items.length === 0) return;
    phases.push({
      ...phase,
      time:
        phase.time ??
        phase.items.find((i) => i.time)?.time ??
        session.startedAt,
      readings: phase.items.flatMap((i) =>
        i.kind === "call" ? [i.reading] : [],
      ),
    });
  };

  const own = named("own-start");
  add({
    id: "own",
    kind: "own",
    title: "Started with something of their own",
    about: clip(session.question ?? ""),
    items:
      own.length > 0
        ? own.flatMap((r) =>
            exchange(
              r,
              {
                title: "Asked",
                text: partText(r, "The question") || "A photo of an exercise.",
              },
              replyOf(r),
            ),
          )
        : session.question
          ? [
              {
                id: "own-question",
                kind: "student",
                time: session.startedAt,
                title: "Asked",
                text: session.question,
              },
            ]
          : [],
  });

  const quick = data.tasks.filter((t) => t.kind === "quick");
  add({
    id: "quick",
    kind: "quick",
    title: "Before the chapter",
    about: "Quick questions on what the Student already knows",
    items: [
      ...named("quick-questions").map(callItem),
      ...quick.map((t): StoryItem => {
        const answer = data.answers.find((a) => a.taskId === t.id);
        return {
          id: `task-${t.id}`,
          kind: "choice",
          time: answer?.createdAt ?? t.createdAt,
          question: t.statement,
          choices: t.choices ?? [],
          right: t.correctChoice,
          chosen: answer ? answer.choice : undefined,
        };
      }),
      ...(session.selfRating
        ? [
            {
              id: "self-rating",
              kind: "student" as const,
              time: null,
              title: "Said instead of answering",
              text: SELF_RATINGS[session.selfRating] ?? session.selfRating,
            },
          ]
        : []),
    ],
  });

  const asks = named("ask");
  const writing = named("chapter", "check", "fix");
  const writtenAt = writing
    .filter((r) => !asks[0] || at(endOf(r)) <= at(asks[0].call.startTime))
    .at(-1);
  add({
    id: "chapter",
    kind: "chapter",
    title: "The chapter",
    about: chapter ? names(chapter.kcIds).join(", ") : "",
    items: [
      ...writing.map(callItem),
      ...(chapter
        ? [
            {
              id: `chapter-${chapter.id}`,
              kind: "shown" as const,
              time: writtenAt ? endOf(writtenAt) : chapter.createdAt,
              title: `The chapter as it stands now (${chapter.status}, version ${chapter.version})`,
              text: chapter.text || "No text was written.",
              long: true,
            },
          ]
        : []),
      ...asks.flatMap((r) => {
        const passage = partText(r, "The marked passage");
        return exchange(
          r,
          {
            title: "Asked about the chapter",
            text: [
              passage && !passage.startsWith("None:")
                ? `> ${passage.replaceAll("\n", "\n> ")}`
                : "",
              partText(r, "The question") || "(The question was not traced.)",
            ]
              .filter(Boolean)
              .join("\n\n"),
          },
          replyOf(r),
        );
      }),
      // Without traced calls only the last question is known.
      ...(asks.length === 0 && chapter?.question
        ? [
            {
              id: `question-${chapter.id}`,
              kind: "student" as const,
              time: chapter.updatedAt,
              title: "Asked about the chapter",
              text: chapter.question,
            },
            {
              id: `question-reply-${chapter.id}`,
              kind: "shown" as const,
              time: chapter.updatedAt,
              title: "Reply",
              text: chapter.reply ?? "No reply.",
            },
          ]
        : []),
    ].toSorted(byTime),
  });

  const tasks = data.tasks.filter((t) => t.kind !== "quick");
  add({
    id: "prepare",
    kind: "prepare",
    title: "Preparing the tasks",
    about: "In the background, while the Student reads",
    items: named("tasks", "solve").map(callItem),
  });

  add({
    id: "graph",
    kind: "graph",
    title: "The concept graph",
    about: "",
    items: named("graph").map(callItem),
  });

  tasks
    .map((task) => {
      const answer = data.answers.find((a) => a.taskId === task.id);
      const own = readings.filter(
        (r) =>
          ["help", "feedback"].includes(r.call.name) &&
          r.call.refs.includes(task.id),
      );
      return {
        task,
        answer,
        own,
        time: own[0]?.call.startTime ?? answer?.createdAt ?? task.createdAt,
        touched: own.length > 0 || answer !== undefined,
      };
    })
    .toSorted(
      (a, b) =>
        Number(b.touched) - Number(a.touched) || at(a.time) - at(b.time),
    )
    .forEach(({ task, answer, own, time, touched }, i) => {
      const kcs = names(task.kcIds);
      add({
        id: `phase-${task.id}`,
        kind: "task",
        title: `Task ${i + 1}`,
        about: kcs.join(", "),
        time,
        items: [
          {
            id: `task-${task.id}`,
            kind: "task",
            time: null,
            task,
            kcs,
            stepKcs: (task.steps ?? []).map((s) => kc(s.kcId)),
          },
          ...(answer
            ? taskItems(data, task, answer, own, kc)
            : own.map(callItem)),
          ...(touched
            ? []
            : [
                {
                  id: `open-${task.id}`,
                  kind: "note" as const,
                  time: null,
                  text: session.finishedAt
                    ? "Never answered."
                    : "Not answered yet.",
                },
              ]),
        ],
      });
    });

  const known = new Set(
    phases.flatMap((p) => p.readings.map((r) => r.call.id)),
  );
  add({
    id: "other",
    kind: "other",
    title: "Other calls",
    about: "",
    items: readings.filter((r) => !known.has(r.call.id)).map(callItem),
  });

  // Tasks nobody opened stay behind those that were worked on.
  const untouched = new Set(
    tasks
      .filter(
        (t) =>
          !data.answers.some((a) => a.taskId === t.id) &&
          !readings.some((r) => r.call.refs.includes(t.id)),
      )
      .map((t) => `phase-${t.id}`),
  );
  const ordered = phases.toSorted(
    (a, b) =>
      Number(untouched.has(a.id)) - Number(untouched.has(b.id)) ||
      at(a.time) - at(b.time),
  );
  if (session.finishedAt)
    ordered.push({
      id: "finish",
      kind: "end",
      title: "The end",
      about: "",
      time: session.finishedAt,
      readings: [],
      items: [
        session.rating
          ? {
              id: "rating",
              kind: "student",
              time: session.finishedAt,
              title: `Rated the session ${session.rating} of 5`,
              text: session.ratingNote ?? "",
            }
          : {
              id: "no-rating",
              kind: "note",
              time: session.finishedAt,
              text: "Finished without a rating.",
            },
      ],
    });
  return ordered;
}

/** What happened in one task after it was shown: help, answer, feedback, results. */
function taskItems(
  data: SessionData,
  task: SessionTask,
  answer: SessionAnswer,
  readings: readonly CallReading[],
  kc: (id: string) => string,
): StoryItem[] {
  const items: StoryItem[] = [];
  const given = answer.help.filter((h) => h.kind !== "solution");
  for (const r of readings.filter((x) => x.call.name === "help")) {
    // A failed call stored nothing, so the help stays for its retry.
    const help = failed(r) ? undefined : given.shift();
    const question = help?.question ?? partText(r, "The side question");
    items.push(
      ...exchange(
        r,
        {
          title: question ? "Asked on the side" : "Asked for a hint",
          text: question,
        },
        help?.reply ?? replyOf(r),
      ),
    );
  }
  given.forEach((help, i) =>
    items.push(
      {
        id: `help-${answer.id}-${i}`,
        kind: "student",
        time: null,
        title: help.question ? "Asked on the side" : "Asked for a hint",
        text: help.question ?? "",
      },
      {
        id: `help-reply-${answer.id}-${i}`,
        kind: "shown",
        time: null,
        title: "Reply",
        text: help.reply,
      },
    ),
  );

  const feedback = (
    title: string,
    lines: FeedbackLine[] | null,
  ): StoryItem[] =>
    lines
      ? [
          {
            id: `${title === "Feedback" ? "feedback" : "corrected"}-${answer.id}`,
            kind: "feedback",
            time: null,
            title,
            lines: lines.map((line) => ({
              ...line,
              where:
                line.step === null
                  ? "Prerequisite"
                  : `${task.steps?.[line.step]?.part ?? ""} step ${line.step + 1}`.trim(),
              kc: kc(line.kcId),
            })),
          },
        ]
      : [];

  const calls = readings.filter((r) => r.call.name === "feedback");
  const corrects = (r: CallReading) => partText(r, "The earlier answer") !== "";
  const first = calls.filter((r) => !corrects(r));
  const second = calls.filter(corrects);
  const photos = first.find((r) => r.parts.some((p) => p.images.length > 0));
  const said = [
    ...(answer.text ? [answer.text] : []),
    ...(answer.read
      ? [`*What the AI read from the photos:*\n\n${answer.read}`]
      : []),
  ].join("\n\n");
  if (said || photos || answer.judgement)
    items.push({
      id: `answer-${answer.id}`,
      kind: "student",
      time: first[0]?.call.startTime ?? answer.createdAt,
      title: "Handed in",
      text: said,
      ...(photos && { photosOf: photos.call.id }),
    });
  items.push(...first.map(callItem), ...feedback("Feedback", answer.judgement));
  for (const help of answer.help.filter((h) => h.kind === "solution"))
    items.push({
      id: `solution-${answer.id}-${help.steps.join("-")}`,
      kind: "student",
      time: null,
      title: `Opened the solution${help.steps.length > 0 ? ` of step ${help.steps.map((s) => s + 1).join(", ")}` : ""}`,
      text: "",
    });
  if (answer.correction)
    items.push({
      id: `correction-${answer.id}`,
      kind: "student",
      time: second[0]?.call.startTime ?? null,
      title: "Corrected the answer",
      text: answer.correction,
    });
  items.push(
    ...second.map(callItem),
    ...feedback("Feedback after the correction", answer.correctedJudgement),
  );
  const results = data.results.filter((r) => r.answerId === answer.id);
  if (results.length > 0)
    items.push({
      id: `results-${answer.id}`,
      kind: "results",
      time: results[0]!.createdAt,
      results: results.map((r) => ({ ...r, kc: kc(r.kcId) })),
    });
  return items;
}
