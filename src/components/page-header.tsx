import type { ReactNode } from "react";

type PageHeaderProps = {
  title: ReactNode;
  /** One line under the title on what the page is for. */
  description?: ReactNode;
  /** Buttons beside the title, such as the page's main action. */
  actions?: ReactNode;
  /** Shown above the title, such as a back link. */
  eyebrow?: ReactNode;
  /** h2 for a section inside a page that has its own title. */
  level?: 1 | 2;
};

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  level = 1,
}: PageHeaderProps) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <header className="flex flex-col gap-3">
      {eyebrow}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Heading
            className={
              level === 1
                ? "text-2xl font-semibold tracking-tight break-words"
                : "text-lg font-semibold tracking-tight break-words"
            }
          >
            {title}
          </Heading>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
      </div>
    </header>
  );
}
