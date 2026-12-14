import { describe, expect, test } from "vitest";
import { isUnseen, takesAnswers, taskResult, unsureJudgement } from "./exam";
import type { JudgedStep } from "./verdicts";

const started = "2026-12-14T10:00:00Z";
const at = (time: string) => new Date(`2026-12-14T${time}Z`);

describe("the clock", () => {
  const run = { startedAt: started, minutes: 10, handedInAt: null };

  test("goes on while the page is closed: answers arrive until a minute after zero", () => {
    expect(takesAnswers(run, at("10:09:59"))).toBe(true);
    expect(takesAnswers(run, at("10:11:00"))).toBe(true);
    expect(takesAnswers(run, at("10:11:01"))).toBe(false);
  });

  test("takes nothing before the start or after handing in", () => {
    expect(takesAnswers({ ...run, startedAt: null }, at("10:01:00"))).toBe(
      false,
    );
    expect(takesAnswers({ ...run, handedInAt: started }, at("10:01:00"))).toBe(
      false,
    );
  });
});

describe("unseen", () => {
  test("a Reserved exam until a run is handed in; never an exam that isn't Reserved", () => {
    expect(isUnseen({ reserved: true }, [])).toBe(true);
    expect(isUnseen({ reserved: true }, [{ handedInAt: null }])).toBe(true);
    expect(isUnseen({ reserved: true }, [{ handedInAt: started }])).toBe(false);
    expect(isUnseen({ reserved: false }, [])).toBe(false);
  });
});

describe("the result of a task", () => {
  const steps = [
    { kcId: "a", shows: "A" },
    { kcId: "b", shows: "B" },
  ];
  const judged = (...judgements: JudgedStep["judgement"][]): JudgedStep[] =>
    judgements.map((judgement, step) => ({
      step,
      kcId: "a",
      judgement,
      reason: "",
    }));

  test("right with slips, partly, wrong, and open when not reached", () => {
    expect(taskResult(steps, judged("right", "slip"))).toBe("right");
    expect(taskResult(steps, judged("right", "wrong"))).toBe("partly");
    expect(taskResult(steps, judged("wrong", "open"))).toBe("wrong");
    expect(taskResult(steps, judged("right"))).toBe("partly");
    expect(taskResult(steps, null)).toBe("open");
  });

  test("an unsure task counts a wrong step as open", () => {
    expect(
      unsureJudgement(judged("right", "wrong")).map((l) => l.judgement),
    ).toEqual(["right", "open"]);
  });
});
