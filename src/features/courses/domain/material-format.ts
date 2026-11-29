const typeLabels: Record<string, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
};

/** A Material's type as the Student knows it, such as "PDF". */
export function materialTypeLabel(mediaType: string): string {
  return typeLabels[mediaType] ?? mediaType;
}
