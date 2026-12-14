// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";

/**
 * Starting with something of one's own (#628): the reply to a question, a
 * chapter about it, and a photo of an exercise that opens as a task. The
 * `own-start`, `ask` and chapter calls are stubbed.
 */

const STUDENT = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const KC = "cccccccc-0000-4000-8000-000000000001";
const OTHER_KC = "cccccccc-0000-4000-8000-000000000002";

function createDb(chapterKcs: FakeRow[] = []) {
  return fakeSupabase({
    userId: STUDENT,
    tables: {
      sessions: [
        {
          id: "open",
          owner: STUDENT,
          course_id: COURSE,
          chapter_id: null,
          started_on: "2026-12-12",
          finished_at: null,
          self_rating: null,
        },
      ] as FakeRow[],
      chapter_kcs: chapterKcs,
      tasks: [] as FakeRow[],
      task_kcs: [] as FakeRow[],
    },
    defaults: {
      sessions: () => ({ owner: STUDENT, finished_at: null, chapter_id: null }),
    },
  });
}

let db = createDb();
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/lib/auth/user", () => ({
  getUser: async () => ({ id: STUDENT }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("@/lib/time-zone-server", () => ({ getTimeZone: async () => "UTC" }));
const chapters = {
  askOwnQuestion: vi.fn(),
  readOwnExercise: vi.fn(),
  askChapter: vi.fn(),
  startChapter: vi.fn(),
};
vi.mock("@/features/chapters/server", () => chapters);
const goOn = vi.fn();
vi.mock("@/features/session/server/go-on", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  goOn,
}));

const { askOwn, sendExercise, writeChapterAbout } = await import("./actions");

beforeEach(() => {
  db = createDb();
  vi.clearAllMocks();
});

describe("an own question", () => {
  test("gets its reply and KCs", async () => {
    chapters.askOwnQuestion.mockResolvedValue({
      kind: "reply",
      reply: "See [p. 3](m#3).",
      materials: [{ id: "m", name: "Notes" }],
      kcIds: [KC],
    });
    expect(await askOwn({ courseId: COURSE, question: "Why?" })).toEqual({
      ok: true,
      data: {
        reply: "See [p. 3](m#3).",
        materials: [{ id: "m", name: "Notes" }],
        kcIds: [KC],
      },
    });
  });

  test("a chapter about it finishes the open session and starts one with the question", async () => {
    chapters.startChapter.mockImplementation(
      async (_db, _course, _kcs, onStored: (id: string) => Promise<void>) => {
        await onStored("chapter");
        return "chapter";
      },
    );
    await expect(
      writeChapterAbout({ courseId: COURSE, question: "Why?", kcIds: [KC] }),
    ).rejects.toThrow(`redirect /courses/${COURSE}/chapters/chapter`);

    expect(chapters.startChapter).toHaveBeenCalledWith(
      db,
      COURSE,
      [KC],
      expect.any(Function),
    );
    expect(db.tables.sessions).toMatchObject([
      { id: "open", finished_at: expect.any(String) },
      { question: "Why?", chapter_id: "chapter", finished_at: null },
    ]);
  });

  test("KCs that have a chapter open it, and ask gets the question", async () => {
    db = createDb([{ course_id: COURSE, kc_id: KC, chapter_id: "taught" }]);
    await expect(
      writeChapterAbout({ courseId: COURSE, question: "Why?", kcIds: [KC] }),
    ).rejects.toThrow(`redirect /courses/${COURSE}/chapters/taught`);

    expect(chapters.askChapter).toHaveBeenCalledWith(db, "taught", {
      question: "Why?",
      passage: null,
    });
    expect(db.tables.sessions).toHaveLength(1);
  });
});

describe("a photo of an exercise", () => {
  test("opens as an own task of the open session, and the photo goes", async () => {
    const photo = `${STUDENT}/${COURSE}/own/1.jpg`;
    await db.storage.from("course-files").upload(photo, new Blob(["x"]));
    chapters.readOwnExercise.mockResolvedValue({
      kind: "exercise",
      statement: "Compute $p$.",
      kcIds: [KC, OTHER_KC],
    });
    await expect(
      sendExercise({ courseId: COURSE, photos: [photo] }),
    ).rejects.toThrow(/redirect \/courses\/.+\/session/);

    expect(db.tables.tasks).toMatchObject([
      { session_id: "open", kind: "own", statement: "Compute $p$." },
    ]);
    expect(db.tables.task_kcs.map((link) => link.kc_id)).toEqual([
      KC,
      OTHER_KC,
    ]);
    expect(
      (await db.storage.from("course-files").download(photo)).error,
    ).not.toBeNull();
    expect(goOn).toHaveBeenCalled();
  });

  test("another Student's photo is refused", async () => {
    expect(
      await sendExercise({
        courseId: COURSE,
        photos: [`other/${COURSE}/1.jpg`],
      }),
    ).toMatchObject({ ok: false });
    expect(chapters.readOwnExercise).not.toHaveBeenCalled();
  });
});
