"use client";

import { ChapterText } from "@/features/chapters";
import { readableText } from "@/features/dev-inspector/domain/readable-text";

/** A text as a person reads it: Markdown, formulas, drawings and diagrams. */
export function DevText({
  children,
  typed = false,
}: {
  children: string;
  /** Typed by the Student: each line break counts. */
  typed?: boolean;
}) {
  return (
    <div className="text-sm leading-relaxed [&_h1]:text-lg [&_h2]:mt-4 [&_h2]:text-base [&_h3]:mt-3 [&_h3]:text-sm">
      <ChapterText
        text={readableText(children, typed)}
        materials={[]}
        pictures={{}}
      />
    </div>
  );
}

/** A text exactly as it was sent or answered. */
export function ExactText({ children }: { children: string }) {
  return (
    <pre className="max-h-[40rem] overflow-auto font-mono text-xs leading-relaxed whitespace-pre-wrap">
      {children}
    </pre>
  );
}
