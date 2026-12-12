/**
 * `text` cut to at most `max` UTF-16 units without splitting a character: a
 * cut inside one, such as 𝔽 or an emoji, would leave its first half, which
 * shows as a broken glyph and which the database refuses to store.
 */
export function cutText(text: string, max: number): string {
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}
