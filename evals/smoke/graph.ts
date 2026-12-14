import { compareGraph, getGraph, saveGraph } from "@/features/chapters/server";
import { signInAsUser } from "@/lib/supabase/admin";
import { GOLD_SLUG } from "./gold-course";
import { readSnapshot, seedSnapshot } from "./gold-seed";
import { result, type SmokeCheck } from "./smoke-check";

/**
 * A small graph on the seeded gold map, three boxes in a group and two
 * arrows, is saved and compared. Checks plumbing only: the result names only
 * boxes and arrows that exist, at most two connections are missing, the
 * compared arrows are marked and the call has a cost. Whether the AI judged
 * the arrows right is judged by the maintainer.
 */
export const graphSmoke: SmokeCheck = {
  name: "graph",
  usage: `pnpm smoke graph (a small graph on the seeded ${GOLD_SLUG} map is compared)`,
  maxCalls: 1,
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
      .is("retired_at", null)
      .order("position")
      .limit(3);
    if (kcs.error) throw new Error(kcs.error.message);
    const [a, b, c] = kcs.data.map((kc) => kc.id);
    if (!a || !b || !c) throw new Error("The gold map has fewer than 3 KCs.");

    const client = await signInAsUser(supabase, studentId);
    const saved = await saveGraph(client, courseId, 0, {
      boxes: [
        { kcId: a, x: 20, y: 60, groupId: "g1" },
        { kcId: b, x: 220, y: 60, groupId: "g1" },
        { kcId: c, x: 500, y: 60, groupId: null },
      ],
      groups: [
        { id: "g1", name: "First ideas", x: 0, y: 0, width: 440, height: 160 },
      ],
      arrows: [
        { id: "r1", from: a, to: b, text: "leads to" },
        { id: "r2", from: b, to: c, text: "is the opposite of" },
      ],
    });
    if (!saved.saved) throw new Error("The first save was refused.");
    const compared = await compareGraph(client, courseId, saved.version);
    const after = await getGraph(client, courseId);

    const arrowIds = new Set(["r1", "r2"]);
    const boxIds = new Set([a, b, c]);
    const usage = await supabase
      .from("ai_usage")
      .select("cost_usd")
      .eq("owner", studentId);
    if (usage.error) throw new Error(usage.error.message);

    return [
      result(
        "the comparison ran and the arrows are marked as compared",
        compared.outcome === "compared" && !after.canCompare,
        compared.outcome,
      ),
      result(
        "the result names only arrows and boxes that exist",
        after.wrong.every((w) => arrowIds.has(w.arrowId)) &&
          after.missing.every((m) => boxIds.has(m.from) && boxIds.has(m.to)),
        `${after.wrong.length} wrong, ${after.missing.length} missing`,
      ),
      result("at most two connections are missing", after.missing.length <= 2),
      result(
        "the call has a cost",
        usage.data.length === 1 && usage.data[0]!.cost_usd !== null,
      ),
    ];
  },
};
