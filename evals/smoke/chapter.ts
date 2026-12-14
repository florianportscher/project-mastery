import {
  askChapter,
  referencesIn,
  writeChapter,
} from "@/features/chapters/server";
import { writeQuickQuestions } from "@/features/tasks/server";
import { signInAsUser } from "@/lib/supabase/admin";
import { GOLD_SLUG } from "./gold-course";
import { readSnapshot, seedSnapshot } from "./gold-seed";
import { result, type SmokeCheck } from "./smoke-check";

/**
 * One session on the seeded gold map: quick questions, a chapter with its
 * check and fix, one question about it, and a second run of the finished
 * workflow. Checks plumbing only: the rows have their shape, every reference
 * resolves, every call has a cost and the second run makes none. What the
 * chapter says is judged by the maintainer.
 */
export const chapterSmoke: SmokeCheck = {
  name: "chapter",
  usage: `pnpm smoke chapter (quick questions, chapter, check, fix and one question on the seeded ${GOLD_SLUG} map)`,
  maxCalls: 7,
  async run({ supabase, studentId }) {
    const courseId = await seedSnapshot(
      supabase,
      GOLD_SLUG,
      await readSnapshot(GOLD_SLUG),
      studentId,
      42,
    );
    const kcs = await supabase
      .from("kcs")
      .select("id")
      .eq("course_id", courseId)
      .order("position")
      .limit(2);
    if (kcs.error) throw new Error(kcs.error.message);
    const next = kcs.data.map((kc) => kc.id);

    const session = await supabase
      .from("sessions")
      .insert({
        owner: studentId,
        course_id: courseId,
        started_on: "2026-12-14",
      })
      .select("id")
      .single();
    if (session.error) throw new Error(session.error.message);
    const quick = await writeQuickQuestions(supabase, {
      studentId,
      courseId,
      sessionId: session.data.id,
      next,
      basics: [],
    });
    const tasks = await supabase
      .from("tasks")
      .select("id, kind, choices, correct_choice, task_kcs(kc_id)")
      .eq("session_id", session.data.id);
    if (tasks.error) throw new Error(tasks.error.message);
    const answered = await supabase.from("answers").insert(
      tasks.data.map((task) => ({
        owner: studentId,
        course_id: courseId,
        task_id: task.id,
        choice: null,
      })),
    );
    if (answered.error) throw new Error(answered.error.message);

    const chapter = await supabase
      .from("chapters")
      .insert({ owner: studentId, course_id: courseId })
      .select("id")
      .single();
    if (chapter.error) throw new Error(chapter.error.message);
    const links = await supabase.from("chapter_kcs").insert(
      next.map((kcId, position) => ({
        owner: studentId,
        chapter_id: chapter.data.id,
        course_id: courseId,
        kc_id: kcId,
        position,
      })),
    );
    if (links.error) throw new Error(links.error.message);
    const linked = await supabase
      .from("sessions")
      .update({ chapter_id: chapter.data.id })
      .eq("id", session.data.id);
    if (linked.error) throw new Error(linked.error.message);

    await writeChapter(chapter.data.id);
    const client = await signInAsUser(supabase, studentId);
    const asked = await askChapter(client, chapter.data.id, {
      question: "Why does this hold?",
      passage: null,
    });

    const callCount = async () => {
      const { count, error } = await supabase
        .from("ai_usage")
        .select("id", { count: "exact", head: true })
        .eq("owner", studentId);
      if (error) throw new Error(error.message);
      return count ?? 0;
    };
    const before = await callCount();
    await writeChapter(chapter.data.id);
    const after = await callCount();

    const stored = await supabase
      .from("chapters")
      .select("text, status, reply")
      .eq("id", chapter.data.id)
      .single();
    if (stored.error) throw new Error(stored.error.message);
    const materials = await supabase
      .from("materials")
      .select("id, material_pages(page_number, pictures)")
      .eq("course_id", courseId);
    if (materials.error) throw new Error(materials.error.message);
    const unresolved = referencesIn(stored.data.text).filter((ref) => {
      const page = materials.data
        .find((m) => m.id === ref.material)
        ?.material_pages.find((p) => p.page_number === ref.page);
      if (!page) return true;
      const pictures = Array.isArray(page.pictures) ? page.pictures.length : 0;
      return ref.picture !== null && ref.picture > pictures;
    });
    const usage = await supabase
      .from("ai_usage")
      .select("cost_usd")
      .eq("owner", studentId);
    if (usage.error) throw new Error(usage.error.message);

    return [
      result(
        "the quick questions are stored with choices and KCs",
        quick === "written" &&
          tasks.data.length >= 1 &&
          tasks.data.length <= 2 &&
          tasks.data.every(
            (t) =>
              t.kind === "quick" &&
              Array.isArray(t.choices) &&
              t.correct_choice !== null &&
              t.correct_choice < t.choices.length &&
              t.task_kcs.length > 0,
          ),
        `${quick}, ${tasks.data.length} tasks`,
      ),
      result(
        "the chapter has text and a status after its check",
        stored.data.text.trim() !== "" &&
          ["checked", "unchecked"].includes(stored.data.status),
        stored.data.status,
      ),
      result(
        "every reference resolves to a page and picture of a Material",
        unresolved.length === 0,
        unresolved.map((ref) => ref.markdown).join(", "),
      ),
      result(
        "the question is answered and its reply stored",
        asked === "answered" && (stored.data.reply ?? "").trim() !== "",
        asked,
      ),
      result(
        "every call has a cost",
        usage.data.length > 0 && usage.data.every((u) => u.cost_usd !== null),
      ),
      result(
        "a second run of the finished workflow makes no call",
        after === before,
        `${before} calls before, ${after} after`,
      ),
    ];
  },
};
