import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { browser, settle, snapshot } from "./browser";
import { AgentError, ROOT, supabaseEnv } from "./config";
import { PERSONAS } from "./personas";
import { runSql } from "./supabase";
import { normalizeSnapshot } from "./walk-snapshot";
import { studentSeedSql, type StudentSeed } from "./walk-seed";

type Seed = {
  courseId: string;
  topicId: string;
  materialId: string;
};

const BUCKET = "course-files";
const PDF = path.join(ROOT, "e2e/files/lecture-notes.pdf");

async function userId(email: string) {
  const rows = (await runSql(
    `select id from auth.users where email = '${email}'`,
  )) as { id: string }[];
  if (!rows[0]) throw new AgentError(`No user ${email}: run \`agent up\`.`);
  return rows[0].id;
}

async function uploadFile(storagePath: string) {
  const { url, secretKey } = supabaseEnv();
  const response = await fetch(
    `${url}/storage/v1/object/${BUCKET}/${storagePath}`,
    {
      method: "POST",
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/pdf",
      },
      body: readFileSync(PDF),
    },
  );
  if (!response.ok)
    throw new AgentError(`Seeding a file failed: ${await response.text()}`);
}

/**
 * The classmate's one Course: a Material with its file and a one-KC
 * Knowledge map, as the e2e fixtures store them.
 */
async function seedClassmate(owner: string): Promise<Seed> {
  const ids = {
    courseId: randomUUID(),
    topicId: randomUUID(),
    materialId: randomUUID(),
  };
  const kcId = randomUUID();
  const chunkId = randomUUID();
  const storagePath = `${owner}/${ids.courseId}/${ids.materialId}`;
  await uploadFile(storagePath);
  const own = `owner, course_id`;
  const vals = `'${owner}', '${ids.courseId}'`;
  await runSql(`
    insert into courses (id, owner, name) values ('${ids.courseId}', '${owner}', 'Classmate Course');
    insert into materials (id, owner, course_id, name, media_type, size_bytes, storage_path, parse_status)
      values ('${ids.materialId}', '${owner}', '${ids.courseId}', 'Lecture notes', 'application/pdf', 1000, '${storagePath}', 'parsed');
    insert into kcs (id, ${own}, name, description, origin, position)
      values ('${kcId}', ${vals}, 'Thrust equation', 'Thrust is mass flow times the change in velocity.', 'content', 0);
    insert into topics (id, ${own}, name, central_question, position)
      values ('${ids.topicId}', ${vals}, 'Thrust basics', 'What makes a rocket accelerate?', 0);
    insert into topic_kcs (topic_id, kc_id, owner, position) values ('${ids.topicId}', '${kcId}', '${owner}', 0);
    insert into chunks (id, ${own}, material_id, position, page_from, page_to, label, markdown)
      values ('${chunkId}', ${vals}, '${ids.materialId}', 0, 1, 1, 'content', 'Thrust is mass flow times the change in velocity.');
    insert into kc_sources (${own}, kc_id, chunk_id) values (${vals}, '${kcId}', '${chunkId}');
  `);
  return ids;
}

/** The student's Courses, one for each state a page can be in. */
async function seedStudent(owner: string): Promise<StudentSeed> {
  const { sql, uploads, seed } = studentSeedSql(owner);
  for (const storagePath of uploads) await uploadFile(storagePath);
  await runSql(`begin;\n${sql}\ncommit;`);
  return seed;
}

/** Deletes the two test users' Courses (everything under them goes along) and files. */
async function clearData(owners: string[]) {
  const list = owners.map((id) => `'${id}'`).join(", ");
  const files = (await runSql(
    `select name from storage.objects where bucket_id = '${BUCKET}' and (storage.foldername(name))[1] in (${list})`,
  )) as { name: string }[];
  await runSql(`delete from courses where owner in (${list})`);
  if (files.length === 0) return;
  const { url, secretKey } = supabaseEnv();
  const response = await fetch(`${url}/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    headers: {
      apikey: secretKey,
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prefixes: files.map((file) => file.name) }),
  });
  if (!response.ok)
    throw new AgentError(`Removing files failed: ${await response.text()}`);
}

type Visit = { name: string; path: string };

const course = (id: string) => `/courses/${id}`;

/** Every page in each of its states; the session at its end comes last, as opening it ends the session. */
const studentVisits = (s: StudentSeed): Visit[] => {
  const main = course(s.main.courseId);
  const waiting = course(s.waiting.courseId);
  const failed = course(s.failed.courseId);
  const empty = course(s.emptyId);
  return [
    { name: "home", path: "/" },
    { name: "courses", path: "/courses" },
    { name: "plan", path: main },
    ...s.main.chapterIds.map((id, i) => ({
      name: `chapter-${i + 1}`,
      path: `${main}/chapters/${id}`,
    })),
    {
      name: "task-answered",
      path: `${main}/tasks/${s.main.answeredTaskId}`,
    },
    { name: "task-settled", path: `${main}/tasks/${s.main.settledTaskId}` },
    { name: "summary", path: `${main}/summary` },
    { name: "graph", path: `${main}/graph` },
    { name: "mock-exam", path: `${main}/mock-exam` },
    {
      name: "mock-exam-running",
      path: `${main}/mock-exam/${s.main.runningRunId}`,
    },
    {
      name: "mock-exam-graded",
      path: `${main}/mock-exam/${s.main.gradedRunId}`,
    },
    { name: "map", path: `${main}/map` },
    { name: "topic", path: `${main}/map/${s.main.topicId}` },
    { name: "materials", path: `${main}/materials` },
    { name: "material", path: `${main}/materials/${s.main.materialId}` },
    { name: "brief", path: `${main}/brief` },
    { name: "dev-course", path: `/dev/courses/${s.main.courseId}` },
    { name: "empty-plan", path: empty },
    { name: "empty-summary", path: `${empty}/summary` },
    { name: "empty-graph", path: `${empty}/graph` },
    { name: "empty-mock-exam", path: `${empty}/mock-exam` },
    { name: "empty-map", path: `${empty}/map` },
    { name: "empty-materials", path: `${empty}/materials` },
    { name: "waiting-session", path: `${waiting}/session` },
    {
      name: "waiting-chapter",
      path: `${waiting}/chapters/${s.waiting.chapterId}`,
    },
    {
      name: "waiting-mock-exam",
      path: `${waiting}/mock-exam/${s.waiting.runId}`,
    },
    { name: "waiting-materials", path: `${waiting}/materials` },
    { name: "failed-session", path: `${failed}/session` },
    {
      name: "failed-chapter",
      path: `${failed}/chapters/${s.failed.chapterId}`,
    },
    {
      name: "failed-mock-exam",
      path: `${failed}/mock-exam/${s.failed.runId}`,
    },
    { name: "failed-materials", path: `${failed}/materials` },
    { name: "session-quick", path: `${course(s.quickId)}/session` },
    { name: "session-done", path: `${course(s.doneId)}/session` },
    { name: "login", path: "/login" },
    { name: "auth-error", path: "/auth/error" },
  ];
};

/** The classmate's own pages, and the Student's Course, which they must not see. */
const classmateVisits = (own: Seed, student: StudentSeed): Visit[] => [
  { name: "courses", path: "/courses" },
  { name: "course", path: course(own.courseId) },
  { name: "map", path: `${course(own.courseId)}/map` },
  { name: "student-course", path: course(student.main.courseId) },
  { name: "student-map", path: `${course(student.main.courseId)}/map` },
];

const SIZES = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 844 },
];
const THEMES = ["light", "dark"] as const;

/**
 * Lets the page grow past the window for a full-page screenshot: the app
 * scrolls inside its frame, which a screenshot of the window would cut.
 * A canvas page keeps the window's height.
 */
const UNCLIP = `(() => {
  if (document.querySelector('[data-frame="canvas"]')) return;
  const style = document.createElement('style');
  style.id = 'walk-unclip';
  style.textContent = '[data-slot="sidebar-inset"], [data-slot="sidebar-wrapper"] { height: auto !important; min-height: 100svh; } .overflow-y-auto { overflow: visible !important; } nextjs-portal { display: none !important; } [data-slot="sidebar-container"] { position: absolute !important; height: 100% !important; }';
  document.head.append(style);
})()`;
const RECLIP = `document.getElementById('walk-unclip')?.remove()`;

/** Screenshots of the open page at each size, light and dark, into `dir`. */
async function shoot(dir: string, name: string) {
  for (const size of SIZES) {
    await browser(["set", "viewport", String(size.width), String(size.height)]);
    for (const theme of THEMES) {
      await browser(["set", "media", theme]);
      // A page laid out at another size is not what a Student at this size sees.
      await browser(["reload"]);
      await browser(["wait", "300"]);
      await browser(["eval", UNCLIP]);
      await browser([
        "screenshot",
        "--full",
        path.join(dir, `${name}-${size.name}-${theme}.png`),
      ]);
      await browser(["eval", RECLIP]);
    }
  }
  await browser(["set", "viewport", "1280", "800"]);
  await browser(["set", "media", "light"]);
}

/**
 * Records every page as `student`, and the main pages as `classmate`, one
 * normalized text snapshot each, in `<dir>/<persona>/<page>.txt`. With
 * `shots`, also a screenshot of each of the student's pages at a desktop
 * and a phone size, light and dark, in `<dir>/shots/`. Seeds its own data
 * first; the dev server must run on the mock AI.
 */
export async function walk(
  dir: string,
  port: number,
  login: (persona: string) => Promise<string>,
  { shots = false } = {},
) {
  const owners = {
    student: await userId(PERSONAS.student.email),
    classmate: await userId(PERSONAS.classmate.email),
  };
  await clearData(Object.values(owners));
  const seeds = {
    student: await seedStudent(owners.student),
    classmate: await seedClassmate(owners.classmate),
  };
  rmSync(dir, { recursive: true, force: true });
  const shotDir = path.join(dir, "shots");
  if (shots) mkdirSync(shotDir, { recursive: true });
  const plan = {
    student: studentVisits(seeds.student),
    classmate: classmateVisits(seeds.classmate, seeds.student),
  };
  let pages = 0;
  for (const [who, visits] of Object.entries(plan)) {
    await login(who);
    mkdirSync(path.join(dir, who), { recursive: true });
    for (const visit of visits) {
      await browser(["open", `http://localhost:${port}${visit.path}`]);
      await settle();
      writeFileSync(
        path.join(dir, who, `${visit.name}.txt`),
        `${normalizeSnapshot(await snapshot())}\n`,
      );
      if (shots && who === "student") await shoot(shotDir, visit.name);
      pages++;
    }
  }
  const where = path.relative(ROOT, dir) || dir;
  return `walked ${pages} pages into ${where}${shots ? `, screenshots in ${path.join(where, "shots")}` : ""}`;
}
