import type { ReactNode } from "react";

/** Something long under its title, closed until it is asked for. */
export function Folded({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="min-w-0 rounded-lg border text-sm">
      <summary className="cursor-pointer px-3 py-2 font-medium break-words">
        {title}
      </summary>
      <div className="border-t p-3">{children}</div>
    </details>
  );
}

/** Text exactly as a model got or wrote it. */
export function Exact({ children }: { children: string }) {
  return (
    <pre className="min-w-0 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
      {children}
    </pre>
  );
}
