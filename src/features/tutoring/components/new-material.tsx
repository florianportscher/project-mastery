"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { MaterialViewer } from "@/features/courses";
import { Failure } from "@/features/tutoring/components/failure";
import { useAction } from "@/features/tutoring/hooks/use-action";
import { markMaterialSeen } from "@/features/tutoring/server/actions";
import type { TopicState } from "@/features/tutoring/types";

type NewPage = TopicState["newPages"][number];

/** The pages that a later file brought to a topic the Student has begun. */
export function NewMaterial({
  courseId,
  topicId,
  pages,
}: {
  courseId: string;
  topicId: string;
  pages: NewPage[];
}) {
  const [opened, setOpened] = useState<NewPage | null>(null);
  const { run, pending, error } = useAction();
  if (pages.length === 0) return null;
  return (
    <section
      aria-label="New material"
      className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 text-sm"
    >
      <p>Your materials say more about this topic since you began it:</p>
      <ul className="flex flex-col gap-1">
        {pages.map((page) => (
          <li key={`${page.materialId} ${page.pages}`}>
            <button
              type="button"
              className="rounded-sm text-left underline underline-offset-4"
              onClick={() => setOpened(page)}
            >
              {page.name}, {page.pages}
            </button>
          </li>
        ))}
      </ul>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => run(() => markMaterialSeen({ courseId, topicId }))}
      >
        {pending && <Spinner />}I have seen it
      </Button>
      <Failure message={error} />
      <MaterialViewer
        material={opened && { id: opened.materialId, name: opened.name }}
        page={opened?.page}
        onClose={() => setOpened(null)}
      />
    </section>
  );
}
