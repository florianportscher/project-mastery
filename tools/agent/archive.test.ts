import { describe, expect, it } from "vitest";
import { checkCasesRepo } from "./archive";
import {
  appendNote,
  type ArchivedRun,
  CASE_ID,
  cleanNote,
  type Flag,
  flagTarget,
  noCallsLine,
  runsToArchive,
} from "./archive-runs";

const chatCase: ArchivedRun = {
  caseId: "2026-11-29-chat-1",
  kind: "chat",
  courseId: "c1",
  chatId: "ch1",
  startedAt: null,
  finishedAt: null,
};
const mapCase: ArchivedRun = {
  caseId: "2026-11-29-map-1",
  kind: "map",
  courseId: "c1",
  chatId: null,
  startedAt: "2026-11-29T10:00:00.000Z",
  finishedAt: "2026-11-29T10:30:00.000Z",
};

describe("runsToArchive", () => {
  it("takes closed sessions and finished builds without a case", () => {
    expect(
      runsToArchive(
        [
          { chat_id: "ch1", closed_at: "2026-11-29T11:00:00Z" },
          { chat_id: "ch2", closed_at: "2026-11-29T12:00:00Z" },
          { chat_id: "ch3", closed_at: null },
        ],
        [
          {
            course_id: "c1",
            started_at: "2026-11-29T10:00:00+00:00",
            finished_at: "2026-11-29T10:30:00Z",
          },
          {
            course_id: "c2",
            started_at: "2026-11-29T10:00:00Z",
            finished_at: "2026-11-29T10:30:00Z",
          },
          {
            course_id: "c3",
            started_at: "2026-11-29T10:00:00Z",
            finished_at: null,
          },
        ],
        [chatCase, mapCase],
      ),
    ).toEqual({ chats: ["ch2"], courses: ["c2"] });
  });

  it("archives a Course's new build next to its old case", () => {
    expect(
      runsToArchive(
        [],
        [
          {
            course_id: "c1",
            started_at: "2026-11-30T10:00:00Z",
            finished_at: "2026-11-30T10:30:00Z",
          },
        ],
        [mapCase],
      ).courses,
    ).toEqual(["c1"]);
  });
});

const flag: Flag = {
  id: "f1",
  course_id: "c1",
  chat_id: null,
  note: "wrong",
  started_at: "2026-11-29T10:00:00+00:00",
  finished_at: null,
};

describe("flagTarget", () => {
  it("appends a build flag to the case of that build", () => {
    expect(flagTarget(flag, [chatCase, mapCase])).toEqual({
      action: "append",
      caseId: mapCase.caseId,
    });
  });

  it("keeps a flag sent before builds were keyed by start with its case", () => {
    expect(
      flagTarget(
        { ...flag, started_at: null, finished_at: "2026-11-29T10:30:00+00:00" },
        [mapCase],
      ),
    ).toEqual({ action: "append", caseId: mapCase.caseId });
  });

  it("makes a build flag wait when the Course was rebuilt since", () => {
    expect(
      flagTarget({ ...flag, started_at: "2026-11-28T10:00:00Z" }, [mapCase])
        .action,
    ).toBe("wait");
  });

  it("makes a flag on an open Chat wait, and appends it once the case exists", () => {
    const chatFlag = { ...flag, chat_id: "ch1", finished_at: null };
    expect(flagTarget(chatFlag, [mapCase]).action).toBe("wait");
    expect(flagTarget(chatFlag, [chatCase])).toEqual({
      action: "append",
      caseId: chatCase.caseId,
    });
  });

  it("reports a flag whose Course is gone as lost", () => {
    expect(flagTarget({ ...flag, course_id: null }, []).action).toBe("lost");
  });
});

describe("noCallsLine", () => {
  it("names a case written without model calls and stays silent otherwise", () => {
    expect(noCallsLine("2026-12-01-map-1", 0)).toBe(
      "case 2026-12-01-map-1: no model calls found",
    );
    expect(noCallsLine("2026-12-01-map-1", 3)).toBeNull();
  });
});

describe("note and case id validation", () => {
  it("keeps newline and tab, drops other control characters, caps the length", () => {
    expect(cleanNote("a\tb\r\nc\u0000\u001bd\u0007")).toBe("a\tb\ncd");
    expect(cleanNote("x".repeat(1500))).toHaveLength(1000);
  });
  it("accepts case ids and rejects paths", () => {
    expect(CASE_ID.test("2026-11-29-chat-1")).toBe(true);
    expect(CASE_ID.test("../2026-11-29-chat-1")).toBe(false);
    expect(CASE_ID.test("2026-11-29-chat-1/../../x")).toBe(false);
  });
});

describe("appendNote", () => {
  it("adds the flag's note on a new line", () => {
    expect(appendNote("first", " second ")).toBe("first\nsecond");
    expect(appendNote(null, "second")).toBe("second");
  });
});

const dirs = {
  cases: "/home/a/project-mastery-cases",
  materials: "/home/a/mastery-materials",
};
const roots = ["/home/a/project-mastery"];

describe("checkCasesRepo", () => {
  it("lets a private origin outside the repo through", () => {
    expect(() => checkCasesRepo("PRIVATE", dirs, roots)).not.toThrow();
  });

  it("refuses a public origin", () => {
    expect(() => checkCasesRepo("PUBLIC", dirs, roots)).toThrow(
      /public, not private/,
    );
  });

  it("refuses a missing origin", () => {
    expect(() => checkCasesRepo(null, dirs, roots)).toThrow(/no GitHub origin/);
  });

  it("refuses a folder inside this repo", () => {
    expect(() =>
      checkCasesRepo(
        "PRIVATE",
        { ...dirs, materials: "/home/a/project-mastery/tmp/m" },
        roots,
      ),
    ).toThrow(/inside this repo/);
  });
});
