// One transparent pixel. Raycast drops `data:` images that are not PNG.
export const TRANSPARENT_PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoqKhgAAAEPQFpm6oNkwAAAABJRU5ErkJggg==";

interface PhotoSpace {
  width: number;
  height: number;
  /** Free space between the photo and the text to its left. */
  gap: number;
}

/** An invisible image that keeps space free. Raycast strips styles. */
export function spacerTag(width: number, height: number): string {
  return `<img src="${TRANSPARENT_PIXEL}" width="${width}" height="${height}" align="right" />`;
}

/**
 * A photo that the text after it flows around, or null without a usable web
 * address. Raycast's documentation does not mention `<img align>`, but it works
 * in 2.16.2. It centres a photo of any other shape in the same space.
 */
export function sidePhotoMarkdown(
  source: string | null,
  { width, height, gap }: PhotoSpace,
): string | null {
  if (!source || !/^https?:\/\//.test(source)) {
    return null;
  }
  // Any of these would end the attribute or the tag early.
  const url = source.replace(/[\s"<>]/g, encodeURIComponent);
  return [
    `<img src="${url}" width="${width}" height="${height}" align="right" />`,
    spacerTag(gap, height),
  ].join("\n");
}
