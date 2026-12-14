"use client";

import { XIcon } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const KEY = "demo-welcome-closed";

const listeners = new Set<() => void>();
/** Set when closed while `localStorage` was unavailable. */
let closedInMemory = false;

function readClosed(): boolean {
  if (closedInMemory) return true;
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function close() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    closedInMemory = true;
  }
  for (const listener of listeners) listener();
}

function Section({ href, children }: { href?: string; children: string }) {
  if (!href) return <span className="text-foreground">{children}</span>;
  return (
    <Link href={href} className="text-foreground underline underline-offset-4">
      {children}
    </Link>
  );
}

/**
 * The demo account's welcome on the Plan page: what the app is, how to use
 * it part by part, and what the sample Course is. A visitor can close
 * it; it stays closed in that browser. Real Students never see it.
 */
export function DemoWelcome({
  courseName,
  materialsHref,
  briefHref,
}: {
  courseName: string;
  materialsHref: string;
  briefHref: string;
}) {
  const closed = useSyncExternalStore(subscribe, readClosed, () => false);
  if (closed) return null;

  return (
    <Card
      role="region"
      aria-label="Demo welcome"
      className="w-full max-w-2xl gap-3 py-4"
    >
      <CardHeader className="px-4">
        <CardTitle>Welcome to the Project Mastery demo</CardTitle>
        <CardAction>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Close the welcome"
            onClick={close}
          >
            <XIcon />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-4 text-sm text-muted-foreground">
        <p>
          Project Mastery is an AI tutor for university exams: you upload your
          course in <Section href={materialsHref}>Materials</Section> and tell
          the AI about the exam in the <Section href={briefHref}>Brief</Section>{" "}
          (both under Setup in the sidebar). The AI then writes what you need to
          learn, in the order the exam asks for it. Each part:
        </p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>
            <Section>Plan</Section>, this page: what to learn first and why.
            Press Start to answer a few quick questions, read a chapter written
            for you, ask about any passage and solve tasks, one of them on paper
            with a photo.
          </li>
          <li>
            <Section>Summary</Section>: the chapters you have read, in one
            place.
          </li>
          <li>
            <Section>Graph</Section>: connect the ideas you learned in one graph
            that grows with the Course.
          </li>
          <li>
            <Section>Course map</Section>: everything the course teaches, as
            Topics, with the level you reached in each idea.
          </li>
          <li>
            <Section>Mock exam</Section>: sit an old exam on a clock and read
            the feedback after.
          </li>
          <li>
            <Section href={materialsHref}>Materials</Section> and{" "}
            <Section href={briefHref}>Brief</Section>: the files of the course
            (here one lecture script that an AI wrote for this demo) and the
            short conversation about your exam.
          </li>
        </ul>
        <p>
          The sample course is {courseName}. The app runs on free AI models, so
          replies can take a minute.
        </p>
      </CardContent>
    </Card>
  );
}
