import Link from "next/link";
import type { ReactNode } from "react";
import { Markdown } from "@/components/markdown";
import { aidNames, aidsText } from "@/lib/exam-aids";
import { goalLabel } from "@/features/brief/domain/goal-label";
import type { BriefFields, BriefWithMessages } from "@/features/brief/types";

const timeFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});
const dayFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

function Time({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {timeFormat.format(new Date(iso))}
    </time>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 py-5 first-of-type:border-t-0"
    >
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function MaterialLinks({
  materials,
}: {
  materials: Array<{ id: string; name: string; href: string }>;
}) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {materials.map((material) => (
        <li key={material.id}>
          <Link href={material.href} className="underline underline-offset-4">
            {material.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Everything the Brief holds and what follows from it, beside its
 * conversation: the exam facts, the excluded Materials, the old exams, the
 * exam scope, and the notes. Empty sections are left out.
 */
export function BriefPanel({
  brief,
}: {
  brief: Pick<
    BriefWithMessages,
    | "fields"
    | "notes"
    | "notesUpdatedAt"
    | "excludedMaterials"
    | "oldExams"
    | "examScopes"
    | "reservedExams"
  >;
}) {
  return (
    <div className="flex flex-col divide-y px-5">
      <h2 className="sr-only">Brief data</h2>
      <Section title="Exam">
        <ExamFacts fields={brief.fields} reservedExams={brief.reservedExams} />
      </Section>
      {brief.excludedMaterials.length > 0 && (
        <Section title="Excluded materials">
          <MaterialLinks materials={brief.excludedMaterials} />
        </Section>
      )}
      {brief.oldExams.length > 0 && (
        <Section title="Old exams">
          <ul className="flex flex-col gap-1 text-sm">
            {brief.oldExams.map((exam) => (
              <li key={exam.id}>{exam.name}</li>
            ))}
          </ul>
          {brief.fields.similarity && (
            <p className="text-sm text-muted-foreground">
              This exam: {SIMILARITY[brief.fields.similarity]}
            </p>
          )}
        </Section>
      )}
      {brief.examScopes.length > 0 && (
        <Section title="Exam scope">
          <ul className="flex flex-col gap-1 text-sm">
            {brief.examScopes.map((scope) => (
              <li key={scope.name}>
                <span className="font-medium">
                  {scope.scope === "excluded" ? "Excluded" : "Emphasized"}:
                </span>{" "}
                {scope.name}
                <span className="text-muted-foreground">
                  {" "}
                  · “{scope.words}”
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {brief.notes && (
        <Section title="Notes">
          <div className="flex flex-col gap-1 text-sm">
            <Markdown>{brief.notes}</Markdown>
            {brief.notesUpdatedAt && (
              <p className="text-xs text-muted-foreground">
                Updated <Time iso={brief.notesUpdatedAt} />
              </p>
            )}
          </div>
        </Section>
      )}
    </div>
  );
}

const SIMILARITY = {
  same: "almost the same",
  similar: "similar",
  rough: "only roughly alike",
} as const;

function ExamFacts({
  fields,
  reservedExams,
}: {
  fields: BriefFields;
  reservedExams: BriefWithMessages["reservedExams"];
}) {
  const rows: Array<[string, string | null]> = [
    [
      "Date",
      fields.examDate &&
        dayFormat.format(new Date(`${fields.examDate}T00:00Z`)),
    ],
    [
      "Goal",
      fields.goal &&
        (fields.goalShare === null
          ? goalLabel(fields.goal)
          : `${goalLabel(fields.goal)}, about ${fields.goalShare}% of the exam`),
    ],
    [
      "Aids",
      fields.openBook === null &&
      fields.formulaSheet === null &&
      fields.calculator === null
        ? null
        : aidsText(aidNames(fields)),
    ],
  ];
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className={value === null ? "text-muted-foreground" : undefined}>
            {value ?? "Not set"}
          </dd>
        </div>
      ))}
      {reservedExams && (
        <div className="contents">
          <dt className="text-muted-foreground">Reserved exams</dt>
          <dd className="break-words">
            {reservedExams === "none"
              ? "None"
              : reservedExams
                  .map(({ name, taken }) => (taken ? `${name} (taken)` : name))
                  .join(", ")}
          </dd>
        </div>
      )}
    </dl>
  );
}
