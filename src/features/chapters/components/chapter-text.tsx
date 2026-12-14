"use client";

import { Fragment, useMemo } from "react";
import type { Components } from "streamdown";
import { Markdown } from "@/components/markdown";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { MaterialPicture, useSourcePane } from "@/features/courses";
import {
  ADDED_URL,
  parseSourceUrl,
  textParts,
} from "@/features/chapters/domain/display-text";
import type { ChapterView } from "@/features/chapters/server/queries";

const MARK_TAGS = { mark: [] };

/**
 * A chapter's display-ready Markdown: a page link opens that page in the
 * source pane, a picture stands where it is cited, drawings are shown as
 * images, so nothing in them can run, and diagrams on a light background.
 */
export function ChapterText({
  text,
  materials,
  pictures,
  streaming = false,
}: {
  text: string;
  materials: ChapterView["materials"];
  pictures: ChapterView["pictures"];
  streaming?: boolean;
}) {
  const pane = useSourcePane();
  const names = useMemo(
    () => new Map(materials.map((m) => [m.id, m.name])),
    [materials],
  );
  const components = useMemo<Components>(
    () => ({
      a: ({ href, children }) => {
        if (href === ADDED_URL)
          return (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Not from your Materials"
                    className="mx-0.5 cursor-help align-super text-xs text-muted-foreground"
                  >
                    {children}
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  Not from your Materials: added to explain the idea.
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          );
        const source = parseSourceUrl(href);
        if (!source)
          return (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              {children}
            </a>
          );
        return (
          <button
            type="button"
            title={names.get(source.materialId)}
            onClick={() =>
              pane?.openSource({
                materialId: source.materialId,
                pageFrom: source.page,
                pageTo: source.page,
              })
            }
            className="cursor-pointer text-primary underline underline-offset-2"
          >
            {children}
          </button>
        );
      },
      img: ({ src, alt }) => {
        const source = parseSourceUrl(
          typeof src === "string" ? src : undefined,
        );
        if (!source?.picture) return null;
        const picture =
          pictures[`${source.materialId}/${source.page}/${source.picture}`];
        return (
          <span className="my-3 block max-w-xl">
            <MaterialPicture
              materialId={source.materialId}
              page={source.page}
              box={picture?.box ?? null}
              description={alt || picture?.description || "A picture"}
            />
          </span>
        );
      },
    }),
    [names, pictures, pane],
  );

  return (
    <div
      className={
        "[&_mark]:rounded-sm [&_mark]:bg-yellow-200/60 [&_mark]:text-inherit dark:[&_mark]:bg-yellow-300/25 " +
        "[&_[data-streamdown=mermaid-block]]:bg-white [&_[data-streamdown=mermaid-block]]:text-black"
      }
    >
      {textParts(text).map((part, index) => (
        <Fragment key={index}>
          {part.kind === "svg" ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data URL: an image runs no script.
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(part.svg)}`}
              alt="A drawing"
              className="my-3 max-w-full rounded-md border bg-white"
            />
          ) : (
            <Markdown
              streaming={streaming}
              components={components}
              allowedTags={MARK_TAGS}
              diagrams
            >
              {part.text}
            </Markdown>
          )}
        </Fragment>
      ))}
    </div>
  );
}
