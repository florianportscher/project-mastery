import { GraduationCapIcon } from "lucide-react";

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
      >
        <GraduationCapIcon className="size-4" />
      </span>
      <span className="truncate">Project Mastery</span>
    </span>
  );
}
