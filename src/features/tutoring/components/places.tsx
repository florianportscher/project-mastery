"use client";

import { useState } from "react";
import { Markdown } from "@/components/markdown";
import { MaterialViewer } from "@/features/courses";
import { placeOf, replacePlaces } from "@/features/tutoring/domain/chapter";
import { isOpenPage } from "@/features/tutoring/domain/course-map";
import type { TopicState } from "@/features/tutoring/types";

type Place = { id: string; name: string; page: number };

/** Opens the places that a text names in a dialog, which `viewer` holds. */
export function usePlaces(documents: TopicState["documents"]) {
  const [place, setPlace] = useState<Place | null>(null);
  const openPlace: OpenPlace = (text) => {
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

  const viewer = (
    <MaterialViewer
      material={place}
      page={place?.page}
      onClose={() => setPlace(null)}
    />
  );
  return { openPlace, viewer };
}

/** What opens a place such as "Script p. 5"; undefined for an unknown one. */
export type OpenPlace = (text: string) => (() => void) | undefined;

export function PlaceLink({
  text,
  onOpen,
}: {
  text: string;
  onOpen?: () => void;
}) {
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

/** What the tutor wrote, with its places in the Materials as links. */
export function PlacedText({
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
