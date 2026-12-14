"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setExam } from "@/features/brief/server/actions";
import type { BriefWithMessages } from "@/features/brief/types";

type FoundExam = BriefWithMessages["foundExams"][number];

const SIMILARITY = {
  same: "almost the same",
  similar: "similar",
  rough: "only roughly alike",
} as const;

function Switch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 accent-primary"
      />
      {label}
    </label>
  );
}

/**
 * The exams the build found, each with **Old exam** and **Keep for the Mock
 * exam** switches that store the answer without the AI. The second needs
 * the first, and an exam a Mock exam sat stays an old exam.
 */
export function ExamSwitches({
  courseId,
  exams,
  similarity,
}: {
  courseId: string;
  exams: FoundExam[];
  similarity: keyof typeof SIMILARITY | null;
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  // A switch moves at once; the page follows when the action is stored.
  const [shown, show] = useOptimistic(
    exams,
    (
      current,
      {
        examId,
        ...update
      }: { examId: string; old?: boolean; reserved?: boolean },
    ) =>
      current.map((exam) =>
        exam.id !== examId
          ? exam
          : {
              ...exam,
              ...(update.old !== undefined && {
                old: update.old,
                reserved: update.old ? exam.reserved : false,
              }),
              ...(update.reserved !== undefined && {
                reserved: update.reserved,
              }),
            },
      ),
  );

  const change = (
    examId: string,
    update: { old?: boolean; reserved?: boolean },
  ) =>
    startTransition(async () => {
      setMessage(null);
      show({ examId, ...update });
      const result = await setExam({ courseId, examId, ...update });
      if (!result.ok) setMessage(result.message);
    });

  return (
    <>
      <ul className="flex flex-col gap-3">
        {shown.map((exam) => (
          <li key={exam.id} className="flex flex-col gap-1">
            <span className="text-sm font-medium">{exam.name}</span>
            <Switch
              label="Old exam"
              checked={exam.old === true}
              disabled={pending || exam.taken}
              onChange={(old) => change(exam.id, { old })}
            />
            <Switch
              label="Keep for the Mock exam"
              checked={exam.reserved}
              disabled={pending || exam.old !== true}
              onChange={(reserved) => change(exam.id, { reserved })}
            />
          </li>
        ))}
      </ul>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      {similarity && (
        <p className="text-sm text-muted-foreground">
          This exam: {SIMILARITY[similarity]}
        </p>
      )}
    </>
  );
}
