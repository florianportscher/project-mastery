import { sleep } from "workflow";
import {
  nextStart,
  whenRead,
} from "@/features/tutoring/workflows/follow-steps";
import {
  prepareCourse,
  readParts,
  Superseded,
} from "@/features/tutoring/workflows/prepare-course";

const LOOK_AGAIN_MS = 5_000;

/**
 * Goes with a Material from its upload to the preparation of its Course:
 * waits until it is read, finds its parts, topics and tasks right away, and
 * once every Material is read and the countdown is over, starts the
 * preparation, which finds that work done. Every Material has one of these,
 * and the first to be there starts it, so none has to know which is the last.
 */
export async function followMaterial(
  courseId: string,
  materialId: string,
): Promise<void> {
  "use workflow";
  let document = await whenRead(courseId, materialId);
  while (document === "reading") {
    await sleep(LOOK_AGAIN_MS);
    document = await whenRead(courseId, materialId);
  }
  if (document) {
    try {
      await readParts({ courseId, attempt: null }, document);
    } catch (error) {
      // The preparation asks again, and tells the Student if it fails too.
      if (!(error instanceof Superseded)) {
        console.error("Looking through a Material early failed:", error);
      }
    }
  }
  for (;;) {
    const next = await nextStart(courseId);
    if (next === "never") return;
    if ("attempt" in next) return prepareCourse(courseId, next.attempt);
    await sleep(next.waitMs);
  }
}
