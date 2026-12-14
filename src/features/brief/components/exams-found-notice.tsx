import Link from "next/link";
import { briefPath } from "@/features/brief/domain/brief-paths";

/**
 * Says how many found exams wait for the Student's answer, with a link to
 * the Brief's panel; nothing once every exam is answered.
 */
export function ExamsFoundNotice({
  courseId,
  count,
}: {
  courseId: string;
  count: number;
}) {
  if (count === 0) return null;
  return (
    <p className="rounded-md border bg-muted/40 p-3 text-sm">
      {count === 1 ? "1 exam found." : `${count} exams found.`}{" "}
      {count === 1 ? "Is it an old exam?" : "Are they old exams?"}{" "}
      <Link href={briefPath(courseId)} className="font-medium underline">
        Answer in the Brief
      </Link>
    </p>
  );
}
