/** The longest side of a photo kept for an answer, in pixels. */
const PHOTO_LONGEST_SIDE = 2000;

/** The most photos one answer or correction holds. */
export const MOST_PHOTOS = 4;

/** A photo's size scaled down to fit, never up, keeping its shape. */
export function fitPhoto(
  width: number,
  height: number,
  longest: number = PHOTO_LONGEST_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
