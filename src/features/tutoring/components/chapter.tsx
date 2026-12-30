"use client";

import { MessageSquareWarningIcon } from "lucide-react";
import { useState } from "react";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { MaterialPicture, MaterialViewer } from "@/features/courses";
import { DrawingFigure } from "@/features/tutoring/components/drawing";
import { Failure } from "@/features/tutoring/components/failure";
import {
  MARKS,
  placeOf,
  replacePlaces,
  type ChapterNote,
  type ChapterPassage,
  type Mark,
} from "@/features/tutoring/domain/chapter";
import { isOpenPage } from "@/features/tutoring/domain/course-map";
import { useAction } from "@/features/tutoring/hooks/use-action";
import { MAX_NOTE_LENGTH } from "@/features/tutoring/schemas";
import { markPassage } from "@/features/tutoring/server/actions";
import type { TopicState } from "@/features/tutoring/types";

type Place = { id: string; name: string; page: number };

/** The chapter, passage by passage, each of which the Student can mark. */
export function Chapter({
  courseId,
  topicId,
  chapter: { passages, notes, figures },
  documents,
  working,
  progress,
  failure,
}: {
  courseId: string;
  topicId: string;
  chapter: NonNullable<TopicState["chapter"]>;
  documents: TopicState["documents"];
  /** Whether the tutor changes a passage right now. */
  working: boolean;
  progress: string | null;
  failure: string | null;
}) {
  const [place, setPlace] = useState<Place | null>(null);
  // Which passage the form is open at, and which one was sent last.
  const [open, setOpen] = useState<number | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const { run, pending, error } = useAction();
  const sentHere = passages.some(({ source }) => source === sent);
  const status = working ? (
    <p
      role="status"
      className="flex items-center gap-2 text-sm text-muted-foreground"
    >
      <Spinner /> {progress ?? "Your tutor looks at your note"}. You can read
      on.
    </p>
  ) : (
    failure && <Failure message={`Your note was not answered. ${failure}`} />
  );
  const openPlace = (text: string) => {
    const found = placeOf(text);
    const document = documents.find(({ name }) => name === found?.document);
    if (!found || !document || !isOpenPage(document, found.page)) {
      return undefined;
    }
    return () =>
      setPlace({
        id: document.materialId,
        name: document.name,
        page: found.page,
      });
  };

  return (
    <article
      aria-label="Chapter"
      className="flex flex-col gap-4 [&_h1]:text-2xl [&_h2]:text-xl"
    >
      {!sentHere && status}
      {passages.map((passage, index) => (
        <section key={index} className="group flex flex-col gap-2">
          <div className="flex items-start gap-1">
            <div className="min-w-0 flex-1">
              <Passage
                passage={passage}
                figures={figures}
                openPlace={openPlace}
              />
              {passage.uncertain && (
                <p className="mt-1 text-sm text-muted-foreground">
                  Your tutor is not sure about this passage. Check it in your
                  material.
                </p>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Something is off here"
              title="Something is off here"
              aria-expanded={open === index}
              disabled={working || pending}
              className="-mr-2 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
              onClick={() => setOpen(open === index ? null : index)}
            >
              <MessageSquareWarningIcon />
            </Button>
          </div>
          {open === index && (
            <MarkForm
              pending={pending || working}
              onSend={(mark, note) =>
                run(
                  () =>
                    markPassage({
                      courseId,
                      topicId,
                      passage: passage.source,
                      mark,
                      note,
                    }),
                  () => {
                    setSent(passage.source);
                    setOpen(null);
                  },
                )
              }
            />
          )}
          {open === index && <Failure message={error} />}
          {passage.source === sent && status}
          {notes
            .filter((note) => note.passage === passage.source)
            .map((note, noteIndex) => (
              <Note key={noteIndex} note={note} />
            ))}
        </section>
      ))}
      <MaterialViewer
        material={place}
        page={place?.page}
        onClose={() => setPlace(null)}
      />
    </article>
  );
}

const MARK_TEXT: Record<Mark, string> = {
  unclear: "Unclear",
  wrong: "Wrong",
  "too long": "Too long",
};

function MarkForm({
  pending,
  onSend,
}: {
  pending: boolean;
  onSend: (mark: Mark, note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <div
      role="group"
      aria-label="What is off here"
      className="flex flex-col gap-2 rounded-xl border bg-card p-3"
    >
      <Textarea
        aria-label="Note"
        placeholder="What do you stumble over? You can leave this empty."
        rows={2}
        value={note}
        maxLength={MAX_NOTE_LENGTH}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        {MARKS.map((mark) => (
          <Button
            key={mark}
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => onSend(mark, note)}
          >
            {MARK_TEXT[mark]}
          </Button>
        ))}
      </div>
    </div>
  );
}

function Note({ note: { mark, note, reply, changed } }: { note: ChapterNote }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-muted px-4 py-3 text-sm">
      <p className="text-muted-foreground">
        You: {MARK_TEXT[mark]}
        {note && `. ${note}`}
      </p>
      <p className="font-medium">{changed ? "Changed" : "Left as it is"}</p>
      <Markdown>{reply}</Markdown>
    </div>
  );
}

function Passage({
  passage: { part },
  figures,
  openPlace,
}: {
  passage: ChapterPassage;
  figures: NonNullable<TopicState["chapter"]>["figures"];
  openPlace: OpenPlace;
}) {
  switch (part.kind) {
    case "text":
      return <Text openPlace={openPlace}>{part.text}</Text>;
    case "key":
      return (
        <div className="border-l-2 border-brand pl-4 font-medium">
          <Text openPlace={openPlace}>{part.text}</Text>
        </div>
      );
    case "question":
      return (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <Text openPlace={openPlace}>{part.question}</Text>
          <details>
            <summary className="cursor-pointer text-sm font-medium text-brand">
              Think first, then see the answer
            </summary>
            <div className="pt-3">
              <Text openPlace={openPlace}>{part.answer}</Text>
            </div>
          </details>
        </div>
      );
    case "drawing":
      return <DrawingFigure drawing={part.drawing} />;
    case "figure": {
      const figure = figures.find(
        ({ document, page }) =>
          document === part.document && page === part.page,
      );
      const name = `${part.document} p. ${part.page}`;
      return (
        <figure className="flex flex-col gap-2">
          {figure && <MaterialPicture {...figure} label={name} />}
          <figcaption>
            <PlaceLink text={name} onOpen={openPlace(name)} />
          </figcaption>
        </figure>
      );
    }
  }
}

/** What opens a place such as "Script p. 5"; undefined for an unknown one. */
type OpenPlace = (text: string) => (() => void) | undefined;

function PlaceLink({ text, onOpen }: { text: string; onOpen?: () => void }) {
  if (!onOpen) {
    return <span className="text-xs text-muted-foreground">{text}</span>;
  }
  return (
    <button
      type="button"
      className="rounded-sm text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
      onClick={onOpen}
    >
      {text}
    </button>
  );
}

const PLACE_TAG = { place: ["at"] };

/** Text of the chapter, with its places in the Materials as links. */
function Text({
  children,
  openPlace,
}: {
  children: string;
  openPlace: OpenPlace;
}) {
  return (
    <Markdown
      allowedTags={PLACE_TAG}
      components={{
        place: ({ at }) => (
          <PlaceLink text={String(at)} onOpen={openPlace(String(at))} />
        ),
      }}
    >
      {replacePlaces(
        children,
        (place) => `<place at="${place.replaceAll('"', "&quot;")}">.</place>`,
      )}
    </Markdown>
  );
}
