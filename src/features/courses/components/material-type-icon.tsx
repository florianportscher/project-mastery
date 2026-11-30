import { FileTextIcon, ImageIcon, type LucideProps } from "lucide-react";

/** A Material's type as an icon: a page for a PDF, a picture for an image. */
export function MaterialTypeIcon({
  mediaType,
  ...props
}: { mediaType: string } & LucideProps) {
  return mediaType === "application/pdf" ? (
    <FileTextIcon {...props} />
  ) : (
    <ImageIcon {...props} />
  );
}
