import { describe, expect, it } from "vitest";
import {
  kcStates,
  stateOf,
  untestedDue,
  type CountedResult,
  type Level,
  type Verdict,
} from "./levels";

const at = (
  day: string,
  verdict: Verdict,
  disputed = false,
): CountedResult => ({
  kcId: "k",
  verdict,
  day,
  disputed,
});
const state = (results: CountedResult[], examDay: string | null = null) =>
  stateOf(kcStates(results, examDay), "k");

const reach: Record<Level, CountedResult[]> = {
  new: [],
  with_help: [at("2026-12-01", "with_help")],
  alone: [at("2026-12-01", "right")],
  kept: [at("2026-12-01", "right"), at("2026-12-02", "right")],
};

describe("kcStates", () => {
  it.each<[Level, Verdict, Level]>([
    ["new", "right", "alone"],
    ["new", "slip", "alone"],
    ["new", "with_help", "with_help"],
    ["new", "wrong", "new"],
    ["new", "open", "new"],
    ["with_help", "right", "alone"],
    ["with_help", "slip", "alone"],
    ["with_help", "with_help", "with_help"],
    ["with_help", "wrong", "with_help"],
    ["with_help", "open", "with_help"],
    ["alone", "right", "kept"],
    ["alone", "slip", "kept"],
    ["alone", "with_help", "alone"],
    ["alone", "wrong", "with_help"],
    ["alone", "open", "alone"],
    ["kept", "right", "kept"],
    ["kept", "slip", "kept"],
    ["kept", "with_help", "kept"],
    ["kept", "wrong", "alone"],
    ["kept", "open", "kept"],
  ])("%s, then %s on a later day: %s", (from, verdict, to) => {
    expect(state([...reach[from], at("2026-12-05", verdict)]).level).toBe(to);
  });

  it("brings Alone back the next day, Kept after 3, 7, 14 and 30 days", () => {
    const days = [
      "2026-12-01",
      "2026-12-02",
      "2026-12-05",
      "2026-12-12",
      "2026-12-26",
      "2027-01-25",
    ];
    const dues = days.map(
      (_, i) => state(days.slice(0, i + 1).map((d) => at(d, "right"))).due,
    );
    expect(dues).toEqual([...days.slice(1), "2027-02-24"]);
  });

  it("moves up at most once a day", () => {
    const sameDay = [at("2026-12-01", "right"), at("2026-12-01", "right")];
    expect(state(sameDay)).toMatchObject({ level: "alone", due: "2026-12-02" });
  });

  it("never comes back later than half the time left until the exam", () => {
    const kept = reach.kept;
    expect(state(kept, "2026-12-12").due).toBe("2026-12-05");
    expect(state(kept, "2026-12-06").due).toBe("2026-12-04");
    expect(state(kept, "2026-12-03").due).toBe("2026-12-03");
    expect(state(kept, "2026-11-01").due).toBe("2026-12-05");
  });

  it("goes on with its date after the short question about a spot that needed help", () => {
    const helped = [...reach.kept, at("2026-12-03", "with_help")];
    expect(state(helped)).toMatchObject({ level: "kept", followUp: "short" });
    expect(state([...helped, at("2026-12-04", "right")])).toMatchObject({
      level: "kept",
      due: "2026-12-05",
      followUp: null,
    });
  });

  it("asks for the short question after help on an Alone KC and on a New one", () => {
    const alone = [...reach.alone, at("2026-12-02", "with_help")];
    expect(state(alone)).toMatchObject({ level: "alone", followUp: "short" });
    expect(state([...alone, at("2026-12-03", "right")])).toMatchObject({
      level: "alone",
      due: "2026-12-02",
      followUp: null,
    });
    const fresh = [at("2026-12-01", "with_help")];
    expect(state(fresh)).toMatchObject({
      level: "with_help",
      followUp: "short",
    });
    expect(state([...fresh, at("2026-12-02", "right")])).toMatchObject({
      level: "alone",
      due: "2026-12-03",
      followUp: null,
    });
  });

  it("brings a KC back the day after its chapter was read until a verdict other than open", () => {
    const readOn = new Map([
      ["k", "2026-12-01"],
      ["tested", "2026-12-01"],
    ]);
    const states = kcStates([
      at("2026-12-01", "open"),
      { ...at("2026-12-01", "wrong"), kcId: "tested" },
    ]);
    expect(untestedDue(states, readOn)).toEqual(new Map([["k", "2026-12-02"]]));
  });

  it("brings a wrong KC back and counts wrong answers in a row", () => {
    const wrong = [at("2026-12-01", "wrong"), at("2026-12-02", "wrong")];
    expect(state(wrong)).toMatchObject({ followUp: "again", wrongInARow: 2 });
    expect(
      state([...wrong, at("2026-12-03", "open"), at("2026-12-04", "wrong")]),
    ).toMatchObject({ wrongInARow: 3 });
    expect(state([...wrong, at("2026-12-03", "right")])).toMatchObject({
      followUp: null,
      wrongInARow: 0,
    });
  });

  it("skips disputed results and marks what can't be tested in writing", () => {
    expect(state([at("2026-12-01", "wrong", true)]).followUp).toBeNull();
    expect(state([at("2026-12-01", "untestable")])).toMatchObject({
      level: "new",
      untestable: true,
    });
  });
});
