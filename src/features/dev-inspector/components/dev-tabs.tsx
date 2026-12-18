"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  devCoursePath,
  devSessionsPath,
  devTutoringPath,
} from "@/features/dev-inspector/domain/dev-paths";
import { cn } from "@/lib/utils";

/** The developer area's tabs: Map build, Sessions and How tutoring works. */
export function DevTabs({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const sessions = devSessionsPath(courseId);
  const tutoring = devTutoringPath(courseId);
  const onSessions = pathname.startsWith(sessions);
  const onTutoring = pathname.startsWith(tutoring);
  const tabs = [
    {
      href: devCoursePath(courseId),
      label: "Map build",
      active: !onSessions && !onTutoring,
    },
    { href: sessions, label: "Sessions", active: onSessions },
    { href: tutoring, label: "How tutoring works", active: onTutoring },
  ];
  return (
    <nav className="flex gap-4 border-b text-sm">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-1 pb-2",
            tab.active
              ? "border-foreground font-medium"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
