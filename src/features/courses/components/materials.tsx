"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  RotateCwIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type DragEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { EmptyState } from "@/components/empty-state";
import { PageFrame } from "@/components/page-frame";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { NameDialog } from "@/components/name-dialog";
import { DeleteMaterialDialog } from "@/features/courses/components/delete-material-dialog";
import { MaterialTypeIcon } from "@/features/courses/components/material-type-icon";
import { MaterialViewer } from "@/features/courses/components/material-viewer";
import { NewVersionDialog } from "@/features/courses/components/new-version-dialog";
import { materialChunksPath } from "@/features/courses/domain/course-paths";
import { materialNameFromFilename } from "@/features/courses/domain/material-name";
import { materialTypeLabel } from "@/features/courses/domain/material-format";
import {
  type MaterialUpload,
  type PickedFile,
  useMaterialUploads,
} from "@/features/courses/hooks/use-material-uploads";
import {
  MATERIAL_MEDIA_TYPES,
  MAX_MATERIAL_NAME_LENGTH,
} from "@/features/courses/schemas";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  moveMaterial,
  renameMaterial,
} from "@/features/courses/server/actions";
import type { MaterialListItem } from "@/features/courses/types";
import {
  canStartParse,
  isParseRunning,
  parseStateLabel,
  type ParseState,
  startMaterialParse,
} from "@/features/ingestion";
import { useRefreshWhile } from "@/hooks/use-refresh-while";
import { runPath } from "@/lib/developer-paths";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type MaterialsProps = {
  /** The signed-in Student, whose Storage folder uploads go to. */
  ownerId: string;
  courseId: string;
  /** Whether to link to what each Material's parse did and gave. */
  developer: boolean;
  materials: MaterialListItem[];
  /** Shown above the list, such as what happens to the Materials next. */
  notice?: ReactNode;
  /** Called when files begin to upload, and again and again until they are. */
  onUploading?: () => Promise<unknown>;
  /** Called when a Material begins to be read. */
  onReading?: (materialId: string) => Promise<unknown>;
  /** Called when a Material was deleted. */
  onDeleted?: () => Promise<unknown>;
};

/** Often enough that nobody takes the uploads for done. */
const STILL_UPLOADING_MS = 20_000;

/**
 * A Course's Materials page: uploading PDFs and images by picking or
 * dropping them, with progress, and the Materials in Course order, to open,
 * move, rename or delete.
 */
export function Materials({
  ownerId,
  courseId,
  developer,
  materials,
  notice,
  onUploading,
  onReading,
  onDeleted,
}: MaterialsProps) {
  const listedIds = useMemo(
    () => new Set(materials.map((material) => material.id)),
    [materials],
  );
  const { uploads, add, retry, remove } = useMaterialUploads({
    ownerId,
    courseId,
    listedIds,
    onReading,
  });
  const isUploading = uploads.some(({ status }) => status !== "failed");
  const tellUploading = useEffectEvent(
    () => void onUploading?.().catch(console.error),
  );
  useEffect(() => {
    if (!isUploading) return;
    tellUploading();
    const timer = setInterval(() => tellUploading(), STILL_UPLOADING_MS);
    return () => clearInterval(timer);
  }, [isUploading]);
  const [opened, setOpened] = useState<MaterialListItem | null>(null);
  // Files with the name of a Material, until the Student says what they are.
  const [known, setKnown] = useState<Required<PickedFile>[]>([]);
  const [dragging, setDragging] = useState(false);
  useRefreshWhile(materials.some((material) => isParseRunning(material.parse)));
  const input = useRef<HTMLInputElement>(null);

  function pick(files: Iterable<File>) {
    const fresh: PickedFile[] = [];
    const again: Required<PickedFile>[] = [];
    for (const file of files) {
      const replaces = materials.find(
        ({ name }) => name === materialNameFromFilename(file.name),
      );
      if (replaces) again.push({ file, replaces });
      else fresh.push({ file });
    }
    setKnown((waiting) => [...waiting, ...again]);
    add(fresh);
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    pick(event.dataTransfer.files);
  }

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        dragging && "rounded-xl bg-muted/50 ring-2 ring-primary ring-inset",
      )}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          setDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      <PageFrame
        variant="wide"
        title="Materials"
        description="Slides, scripts, exercise sheets and old exams the AI teaches you from."
        actions={
          <>
            <Button onClick={() => input.current?.click()}>
              <UploadIcon data-icon="inline-start" />
              Upload files
            </Button>
            <input
              ref={input}
              type="file"
              multiple
              accept={MATERIAL_MEDIA_TYPES.join(",")}
              // Opened by the buttons on this page.
              hidden
              onChange={(event) => {
                if (event.target.files) pick(event.target.files);
                event.target.value = "";
              }}
            />
          </>
        }
      >
        {notice}
        {uploads.length > 0 && (
          <ul aria-label="Uploads" className="flex flex-col gap-2">
            {uploads.map((upload) => (
              <UploadEntry
                key={upload.key}
                upload={upload}
                onRetry={() => retry(upload.key)}
                onRemove={() => remove(upload.key)}
              />
            ))}
          </ul>
        )}

        {materials.length === 0 ? (
          <EmptyState
            icon={<UploadIcon />}
            title="No materials yet"
            description="Drop slides, scripts, exercise sheets or old exams here, as PDFs or images up to 50 MB each."
            action={
              <Button variant="outline" onClick={() => input.current?.click()}>
                Choose files
              </Button>
            }
          />
        ) : (
          <ul
            aria-label="Materials"
            className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card"
          >
            {materials.map((material, index) => (
              <MaterialEntry
                key={material.id}
                courseId={courseId}
                developer={developer}
                material={material}
                canMoveUp={index > 0}
                canMoveDown={index < materials.length - 1}
                onOpen={() => setOpened(material)}
                onReading={onReading}
                onDeleted={onDeleted}
              />
            ))}
          </ul>
        )}

        <NewVersionDialog
          names={known.map(({ replaces }) => replaces.name)}
          onReplace={() => add(known)}
          onKeepBoth={() => add(known.map(({ file }) => ({ file })))}
          onClose={() => setKnown([])}
        />
        <MaterialViewer material={opened} onClose={() => setOpened(null)} />
      </PageFrame>
    </div>
  );
}

function UploadEntry({
  upload,
  onRetry,
  onRemove,
}: {
  upload: MaterialUpload;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const percent = Math.round(upload.progress * 100);

  return (
    <li
      aria-label={upload.filename}
      className="flex items-center gap-3 rounded-xl border px-4 py-2"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="truncate text-sm font-medium">{upload.filename}</span>
        {upload.status === "failed" ? (
          <p role="alert" className="text-sm text-destructive">
            {upload.message}
          </p>
        ) : (
          <div
            role="progressbar"
            aria-label={`Uploading ${upload.filename}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full bg-primary transition-[width]"
              style={{ width: `${percent}%` }}
            />
          </div>
        )}
      </div>
      {upload.status === "failed" && upload.canRetry && (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          <RotateCwIcon data-icon="inline-start" />
          Try again
        </Button>
      )}
      {(upload.status !== "registering" || upload.materialId) && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={upload.status === "failed" ? "Dismiss" : "Cancel upload"}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      )}
    </li>
  );
}

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function MaterialIcon({ mediaType }: { mediaType: string }) {
  return (
    <div
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background text-muted-foreground"
    >
      <MaterialTypeIcon mediaType={mediaType} className="size-4" />
    </div>
  );
}

function ParseStateLine({
  courseId,
  material,
  developer,
  onReading,
}: {
  courseId: string;
  material: MaterialListItem;
  developer: boolean;
  onReading: MaterialsProps["onReading"];
}) {
  const { parse } = material;
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-sm">
      {parse.status !== "parsed" && (
        <span
          className={cn(
            "inline-flex items-center gap-1.5",
            parse.status === "failed"
              ? "text-destructive"
              : "text-muted-foreground",
          )}
        >
          {isParseRunning(parse) && <Spinner className="size-3" />}
          {parseStateLabel(parse)}
          {parse.status === "failed" && parse.failure && `: ${parse.failure}`}
        </span>
      )}
      {canStartParse(parse) && (
        <ParseButton
          materialId={material.id}
          status={parse.status}
          onReading={onReading}
        />
      )}
      {developer && parse.status === "parsed" && (
        <Link
          href={materialChunksPath(courseId, material.id)}
          className="font-medium underline-offset-4 hover:underline"
        >
          View chunks
        </Link>
      )}
      {developer && (
        <Link
          href={runPath(material.id)}
          className="font-medium underline-offset-4 hover:underline"
        >
          What happened
        </Link>
      )}
      {parse.status === "parsed" && parse.unreadablePages.length > 0 && (
        <span className="text-muted-foreground">
          {unreadablePagesText(parse.unreadablePages)}
        </span>
      )}
    </span>
  );
}

/** "Page 3 could not be read", "Pages 3, 7 could not be read". */
function unreadablePagesText(pages: number[]): string {
  return pages.length === 1
    ? `Page ${pages[0]} could not be read`
    : `Pages ${pages.join(", ")} could not be read`;
}

/**
 * Starts a Material's parse: Try again after a failed one, Parse for one never
 * parsed or never started. A retry resumes where the last parse stopped.
 */
function ParseButton({
  materialId,
  status,
  onReading,
}: {
  materialId: string;
  status: ParseState["status"];
  onReading: MaterialsProps["onReading"];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const label = status === "failed" ? "Try again" : "Parse";

  return (
    <>
      <Button
        variant="link"
        size="sm"
        className="h-auto p-0"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await startMaterialParse({ materialId });
            if (result.ok) void onReading?.(materialId).catch(console.error);
            else setError(result.message);
            router.refresh();
          })
        }
      >
        {isPending && <Spinner className="size-3" />}
        {label}
      </Button>
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </>
  );
}

/**
 * One Material, opening in the viewer, with its "…" menu, which also moves
 * it in Course order.
 */
function MaterialEntry({
  courseId,
  developer,
  material,
  canMoveUp,
  canMoveDown,
  onOpen,
  onReading,
  onDeleted,
}: {
  courseId: string;
  developer: boolean;
  material: MaterialListItem;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onOpen: () => void;
  onReading: MaterialsProps["onReading"];
  onDeleted: MaterialsProps["onDeleted"];
}) {
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const [moving, startMove] = useTransition();
  const move = (direction: "up" | "down") =>
    startMove(async () => {
      const result = await moveMaterial({
        materialId: material.id,
        direction,
      });
      if (!result.ok) toast.error(result.message);
    });

  return (
    <li className="flex items-center gap-3 py-3 pr-2 pl-4 transition-colors hover:bg-muted/40">
      <MaterialIcon mediaType={material.mediaType} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <button
          type="button"
          onClick={onOpen}
          className="truncate rounded-sm text-left font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {material.name}
        </button>
        <span className="text-sm text-muted-foreground">
          {materialTypeLabel(material.mediaType)} ·{" "}
          {material.parse.pagesTotal !== null &&
            `${material.parse.pagesTotal} ${material.parse.pagesTotal === 1 ? "page" : "pages"} · `}
          {/* Formatted in the viewer's time zone, which the server lacks. */}
          <time dateTime={material.createdAt} suppressHydrationWarning>
            {dateFormat.format(new Date(material.createdAt))}
          </time>
        </span>
        {material.versionsBefore.length > 0 && (
          <span className="text-sm text-muted-foreground">
            New version. The one before is used until your topics have moved to
            this one.
          </span>
        )}
        <ParseStateLine
          courseId={courseId}
          material={material}
          developer={developer}
          onReading={onReading}
        />
      </div>
      <RowActionsMenu
        label="Material actions"
        onRename={() => setDialog("rename")}
        onDelete={() => setDialog("delete")}
        items={
          <>
            <DropdownMenuItem
              disabled={!canMoveUp || moving}
              onSelect={() => move("up")}
            >
              <ArrowUpIcon />
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canMoveDown || moving}
              onSelect={() => move("down")}
            >
              <ArrowDownIcon />
              Move down
            </DropdownMenuItem>
          </>
        }
      />
      <NameDialog
        open={dialog === "rename"}
        onOpenChange={(open) => setDialog(open ? "rename" : null)}
        title="Rename material"
        submitLabel="Save"
        initialValue={material.name}
        maxLength={MAX_MATERIAL_NAME_LENGTH}
        placeholder="Lecture 3"
        onSave={(name) => renameMaterial({ materialId: material.id, name })}
      />
      <DeleteMaterialDialog
        material={material}
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        onDeleted={onDeleted}
      />
    </li>
  );
}
