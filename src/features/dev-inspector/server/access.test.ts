// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fakeSupabase } from "@/lib/supabase/testing";

const DEV = "11111111-1111-1111-1111-111111111111";
const STUDENT = "22222222-2222-2222-2222-222222222222";
const CHUNK = "cccccccc-0000-4000-8000-000000000001";
let signedIn = DEV;

const db = fakeSupabase({
  tables: {
    developers: [{ user_id: DEV }],
    chunks: [{ id: CHUNK, owner: DEV, markdown: "A vector." }],
    sessions: [
      {
        id: "s1",
        owner: DEV,
        course_id: "course-dev",
        chapter_id: null,
        started_at: "2026-12-01T10:00:00Z",
        finished_at: null,
        rating: null,
      },
    ],
    tasks: [
      { id: "t1", owner: DEV, course_id: "course-dev", session_id: "s1" },
    ],
    answers: [{ id: "a1", owner: DEV, course_id: "course-dev", task_id: "t1" }],
    courses: [
      { id: "course-dev", owner: DEV },
      { id: "course-student", owner: STUDENT },
    ],
  },
  // As the policies: own developer row, own chunks.
  canAccess: (table, row) =>
    (table === "developers" ? row.user_id : row.owner) === signedIn,
  functions: {
    // As Postgres: a malformed id is an error, an unknown Course null.
    course_build_snapshot: ({ p_course_id }) => {
      if (!/^[0-9a-f-]{36}$/.test(String(p_course_id))) {
        throw new Error("invalid input syntax for type uuid");
      }
      return null;
    },
  },
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/user", () => ({
  getUser: async () => ({ id: signedIn, email: undefined }),
  requireUser: async () => ({ id: signedIn, email: undefined }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("notFound");
  }),
}));

// Langfuse: one call per Course, its id the Course's.
vi.mock("@/lib/tracing/observations", () => ({
  listTracedCalls: async () => null,
  getTracedCalls: async () => [],
  getTracedMediaUrl: async (id: string) => `https://media.test/${id}`,
  getTracedCall: async (id: string) => ({
    id,
    name: "extract-chapter",
    model: null,
    startTime: "2026-11-20T10:00:00Z",
    endTime: null,
    level: "DEFAULT",
    statusMessage: null,
    inputTokens: 1,
    outputTokens: 1,
    cost: null,
    metadata: { courseId: id, unitKey: "c/content/0" },
    input: [
      {
        role: "user",
        parts: [
          { type: "text", content: "prompt" },
          { type: "blob", content: "|id=m1|" },
        ],
      },
    ],
    output: "answer",
  }),
}));

const { requireDeveloper } = await import("./access");
const { loadCallDetail, loadCallImages, loadChunkMarkdown } =
  await import("./actions");
const { getCourseInspection } = await import("./snapshot");
const { getCourseName, getSessionList } = await import("./sessions");
const { getSessionStory } = await import("./session-page");

beforeEach(() => {
  signedIn = DEV;
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the developer view's access", () => {
  test("a developer gets the page and a chunk's Markdown", async () => {
    await expect(requireDeveloper("/dev")).resolves.toMatchObject({ id: DEV });
    await expect(loadChunkMarkdown({ chunkId: CHUNK })).resolves.toEqual({
      ok: true,
      data: "A vector.",
    });
  });

  test("another account gets 404", async () => {
    signedIn = STUDENT;
    await expect(requireDeveloper("/dev")).rejects.toThrow("notFound");
    await expect(loadChunkMarkdown({ chunkId: CHUNK })).resolves.toEqual({
      ok: false,
      message: "Not found.",
    });
  });

  test("a developer opens calls of their own Courses only", async () => {
    await expect(
      loadCallDetail({ callId: "course-dev" }),
    ).resolves.toMatchObject({
      ok: true,
      data: {
        call: { unitKey: "c/content/0" },
        parts: [{ text: "prompt" }, { images: ["m1"] }],
        answer: "answer",
      },
    });
    await expect(loadCallDetail({ callId: "course-student" })).resolves.toEqual(
      { ok: false, message: "Not found." },
    );
    signedIn = STUDENT;
    await expect(loadCallDetail({ callId: "course-student" })).resolves.toEqual(
      { ok: false, message: "Not found." },
    );
  });

  test("a call's images are only for who can read its Course", async () => {
    await expect(loadCallImages({ callId: "course-student" })).resolves.toEqual(
      { ok: false, message: "Not found." },
    );
    await expect(loadCallImages({ callId: "course-dev" })).resolves.toEqual({
      ok: true,
      data: { m1: "https://media.test/m1" },
    });
  });

  test("a malformed or unknown Course id is not found", async () => {
    await expect(getCourseInspection("not-a-uuid")).resolves.toBeNull();
    await expect(
      getCourseInspection("aaaaaaaa-0000-4000-8000-000000000009"),
    ).resolves.toBeNull();
  });

  test("production gets 404, developer or not", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    await expect(requireDeveloper("/dev")).rejects.toThrow("notFound");
    await expect(loadChunkMarkdown({ chunkId: CHUNK })).resolves.toMatchObject({
      ok: false,
    });
  });
});

describe("the Sessions list", () => {
  test("counts a developer's own tasks and answers, and nothing of another Course", async () => {
    await expect(getSessionList("course-dev")).resolves.toMatchObject({
      sessions: [{ id: "s1", tasks: 1, answers: 1, finishedAt: null }],
      calls: { status: "untraced" },
    });
    await expect(getCourseName("course-student")).resolves.toBeNull();
  });
});

describe("the developer area's pages", () => {
  const paths = [
    "/dev",
    "/dev/courses/course-dev",
    "/dev/courses/course-dev/sessions",
    "/dev/courses/course-dev/sessions/s1",
    "/dev/courses/course-dev/tutoring",
  ];

  test("each answers 404 for a non-developer", async () => {
    signedIn = STUDENT;
    for (const path of paths)
      await expect(requireDeveloper(path)).rejects.toThrow("notFound");
  });

  test("another Student's Course has no session or name", async () => {
    signedIn = STUDENT;
    await expect(
      getSessionStory("course-dev", "bbbbbbbb-0000-4000-8000-0000000000bb"),
    ).resolves.toBeNull();
    await expect(getCourseName("course-dev")).resolves.toBeNull();
  });
});
