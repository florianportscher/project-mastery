import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";

/**
 * How wide a page is: `reading` is one narrow column for text and lists (at
 * most about 75 characters a line), `wide` holds tables and side-by-side
 * panels.
 */
const WIDTH = { reading: "max-w-2xl", wide: "max-w-6xl" };

type PageFrameProps = {
  variant?: keyof typeof WIDTH;
  /** The page's heading; leave it out for a page whose content has its own. */
  title?: ReactNode;
  /** One line under the title. */
  description?: ReactNode;
  /** The page's main button and the quieter ones beside it. */
  actions?: ReactNode;
  /** Above the title, such as a back link. */
  eyebrow?: ReactNode;
  children?: ReactNode;
};

/**
 * The frame of every page inside the app: its scroll area, width, margins,
 * heading and the place for its actions. Pages set none of these
 * themselves, so every page lines up with the others.
 */
export function PageFrame({
  variant = "reading",
  title,
  description,
  actions,
  eyebrow,
  children,
}: PageFrameProps) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8",
          WIDTH[variant],
        )}
      >
        {title !== undefined && (
          <PageHeader
            title={title}
            description={description}
            actions={actions}
            eyebrow={eyebrow}
          />
        )}
        {children}
      </div>
    </div>
  );
}
