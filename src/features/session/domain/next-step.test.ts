import { describe, expect, test, vi } from "vitest";
import type { KcState } from "@/features/plan";
import {
  nextStep,
  type CourseFacts,
  type SessionFacts,
  type TaskFact,
} from "./next-step";

vi.mock("server-only", () => ({}));

const TODAY = "2026-12-13";

/** Three KCs in one Topic, A before B before C, nothing learned yet. */
function course(fields: Partial<CourseFacts> = {}): CourseFacts {
  const ids = ["A", "B", "C"];
  return {
    kcs: ids.map((id) => ({
      id,
      name: id,
      materialIds: [],
      topicIds: ["t"],
    })),
    prerequisites: [],
    exercises: [],
    entries: ids.map((kcId, i) => ({
      kcId,
      priority: 3 - i,
      learned: false,
    })),
    states: new Map(),
    chapterOf: new Map(),
    judgedToday: new Set(),
    ...fields,
  };
}

function facts(fields: Partial<SessionFacts> = {}): SessionFacts {
  return {
    today: TODAY,
    session: { startedOn: TODAY, finished: false, selfRating: null },
    quick: [],
    chapter: null,
    tasks: [],
    course: course(),
    readChapter: false,
    preparation: "idle",
    ...fields,
  };
}

const task = (fields: Partial<TaskFact> & { id: string }): TaskFact => ({
  kind: "new",
  earlier: false,
  kcIds: ["A"],
  createdAt: "2026-12-13T10:00:00Z",
  begun: false,
  ready: true,
  settledOn: null,
  verdicts: {},
  ...fields,
});

const quick = (id: string, answered: boolean, right = true) => ({
  id,
  kcIds: ["A"],
  createdAt: "2026-12-13T09:00:00Z",
  answered,
  right,
});

const alone = (due: string): KcState => ({
  level: "alone",
  due,
  followUp: null,
  wrongInARow: 0,
  untestable: false,
});

const chapter = { id: "ch", kcIds: ["A", "B", "C"] };

describe("nextStep", () => {
  test("a first session asks for quick questions, then shows them", () => {
    expect(nextStep(facts())).toEqual({
      step: { kind: "preparing", what: "quick" },
      needs: [{ kind: "quick", next: ["A", "B", "C"], basics: [] }],
    });
    expect(nextStep(facts({ quick: [quick("q", false)] })).step).toEqual({
      kind: "quick",
      taskIds: ["q"],
    });
  });

  test("answered quick questions need a chapter; it shows with its tasks prepared meanwhile", () => {
    expect(nextStep(facts({ quick: [quick("q", true, false)] })).needs).toEqual(
      [{ kind: "chapter", kcIds: ["A", "B", "C"] }],
    );

    const reading = nextStep(facts({ quick: [quick("q", true)], chapter }));
    expect(reading.step).toEqual({ kind: "chapter", chapterId: "ch" });
    expect(reading.needs).toEqual([
      { kind: "tasks", groups: [["A"], ["B"], ["C"]], earlier: false },
    ]);
  });

  test("a stopped session goes on where it was, and ends once every KC has a verdict", () => {
    const tasks = [
      task({
        id: "t1",
        kcIds: ["A", "B"],
        settledOn: TODAY,
        begun: true,
        verdicts: { A: "right", B: "open" },
      }),
      task({ id: "t2", kcIds: ["C"] }),
    ];
    const going = nextStep(
      facts({ quick: [quick("q", true)], chapter, tasks }),
    );
    expect(going.step).toEqual({ kind: "task", taskId: "t2", passage: null });
    expect(going.needs).toEqual([
      { kind: "tasks", groups: [["B"]], earlier: false },
    ]);

    const done = [
      ...tasks.slice(0, 1),
      task({
        id: "t2",
        kcIds: ["C"],
        settledOn: TODAY,
        verdicts: { C: "wrong" },
      }),
      task({
        id: "t3",
        kcIds: ["B"],
        settledOn: TODAY,
        verdicts: { B: "slip" },
      }),
    ];
    expect(
      nextStep(facts({ quick: [quick("q", true)], chapter, tasks: done })),
    ).toEqual({ step: { kind: "end" }, needs: [] });
  });

  test("on a later day the tasks due by then come first, at most five", () => {
    const due = course({
      states: new Map([
        ["A", alone("2026-12-12")],
        ["B", alone("2026-12-13")],
      ]),
      entries: course().entries.map((e) => ({
        ...e,
        learned: e.kcId !== "C",
      })),
    });
    const later = facts({
      session: { startedOn: "2026-12-12", finished: false, selfRating: null },
      quick: [quick("q", false)],
      course: due,
    });
    expect(nextStep(later)).toEqual({
      step: { kind: "preparing", what: "tasks" },
      needs: [{ kind: "tasks", groups: [["A", "B"]], earlier: true }],
    });

    // On the day it started, the quick questions come first.
    expect(
      nextStep({ ...later, session: { ...later.session, startedOn: TODAY } })
        .step,
    ).toEqual({ kind: "quick", taskIds: ["q"] });

    // Five done today: the rest waits.
    const five = Array.from({ length: 5 }, (_, i) =>
      task({ id: `e${i}`, earlier: true, kcIds: ["C"], settledOn: TODAY }),
    );
    expect(nextStep({ ...later, tasks: five }).needs).toEqual([]);
  });

  test("a KC that went wrong comes back with its passage the next session, not on the same day", () => {
    const wrong: KcState = {
      level: "with_help",
      due: null,
      followUp: "again",
      wrongInARow: 1,
      untestable: false,
    };
    const base = course({
      states: new Map([["A", wrong]]),
      chapterOf: new Map([["A", "old"]]),
    });
    const tomorrow = nextStep(
      facts({
        session: { startedOn: "2026-12-12", finished: false, selfRating: null },
        course: base,
        tasks: [task({ id: "e", earlier: true, kcIds: ["A"] })],
      }),
    );
    expect(tomorrow.step).toEqual({
      kind: "task",
      taskId: "e",
      passage: "old",
    });
    const sameDay = nextStep(
      facts({ course: { ...base, judgedToday: new Set(["A"]) } }),
    );
    expect(sameDay.needs).not.toContainEqual(
      expect.objectContaining({ earlier: true }),
    );
  });

  test("“I can do this” gets a task instead of a chapter; right moves on, wrong brings the chapter", () => {
    const rated = facts({
      session: { startedOn: TODAY, finished: false, selfRating: "can_do" },
      quick: [quick("q", true)],
    });
    expect(nextStep(rated).needs).toEqual([
      { kind: "tasks", groups: [["A", "B", "C"]], earlier: false },
    ]);

    const instead = task({
      id: "t",
      kcIds: ["A", "B", "C"],
      createdAt: "2026-12-13T09:30:00Z",
    });
    expect(nextStep({ ...rated, tasks: [instead] }).step).toMatchObject({
      taskId: "t",
    });

    const wrong = {
      ...instead,
      settledOn: TODAY,
      verdicts: { A: "right", B: "wrong", C: "right" } as const,
    };
    expect(nextStep({ ...rated, tasks: [wrong] }).needs).toEqual([
      { kind: "chapter", kcIds: ["A", "B", "C"] },
    ]);

    // All right: A and B are learned, C is next, with new quick questions.
    const right = facts({
      ...rated,
      tasks: [{ ...wrong, verdicts: { A: "right", B: "right", C: "right" } }],
      course: course({
        entries: course().entries.map((e) => ({
          ...e,
          learned: e.kcId !== "C",
        })),
      }),
    });
    expect(nextStep(right).needs).toEqual([
      { kind: "quick", next: ["C"], basics: [] },
    ]);
  });

  test("nothing due and nothing left to learn is the end", () => {
    const learned = course({
      entries: course().entries.map((e) => ({ ...e, learned: true })),
      states: new Map([["A", alone("2026-12-20")]]),
    });
    expect(nextStep(facts({ course: learned }))).toEqual({
      step: { kind: "end" },
      needs: [],
    });
  });

  test("an own task comes first once prepared, and a failed preparation offers Try again", () => {
    const sent = task({ id: "own", kind: "own", ready: false });
    const waiting = nextStep(facts({ tasks: [sent] }));
    expect(waiting.step).toEqual({ kind: "preparing", what: "tasks" });
    expect(waiting.needs[0]).toEqual({ kind: "own", taskId: "own" });
    const own = { ...sent, ready: true };
    expect(nextStep(facts({ tasks: [own] })).step).toEqual({
      kind: "task",
      taskId: "own",
      passage: null,
    });
    expect(nextStep(facts({ preparation: "failed" })).step).toEqual({
      kind: "failed",
    });
  });
});
