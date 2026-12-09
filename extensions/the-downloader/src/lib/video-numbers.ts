/**
 * The Video Numbers field: which videos of a playlist to download, typed as
 * numbers and ranges (`533-618`, `1-10, 25`, `600-` to the end). Places count
 * from 1, like the Videos picker and yt-dlp's `--playlist-items`, and reach
 * past the videos the picker lists.
 */

/** Most videos one entry may name, so a typo like `1-99999999` can't build a huge list. */
const MAX_VIDEOS = 20_000;

export type VideoNumbers = { items: number[]; error?: string };

/**
 * Parse the field. `total` is the playlist's length when known: it lets an open
 * range (`600-`) run to the end and catches numbers past the last video.
 */
export function parseVideoNumbers(text: string, total?: number): VideoNumbers {
  // Dashes of any kind, with or without spaces around them, mark a range.
  const normalized = text.trim().replace(/\s*[-–—]\s*/g, "-");
  if (!normalized) return { items: [] };
  const picked = new Set<number>();
  for (const part of normalized.split(/[\s,;]+/).filter(Boolean)) {
    const match = /^(\d+)(?:-(\d*))?$/.exec(part);
    if (!match) return { items: [], error: `"${part}" isn't a number or a range like 533-618.` };
    const from = Number(match[1]);
    const open = match[2] === "";
    let to = match[2] === undefined ? from : Number(match[2]);
    if (open) {
      if (!total)
        return { items: [], error: `Give the last video's number too (${from}-…): the playlist's length isn't known.` };
      to = total;
    }
    if (from < 1) return { items: [], error: "Video numbers start at 1." };
    if (to < from) return { items: [], error: `"${part}" counts backwards; write the smaller number first.` };
    if (total && to > total)
      return { items: [], error: `The playlist has ${total} videos; "${part}" goes past its end.` };
    if (to - from + 1 + picked.size > MAX_VIDEOS) {
      return { items: [], error: `At most ${MAX_VIDEOS.toLocaleString("en-US")} videos at a time.` };
    }
    for (let n = from; n <= to; n++) picked.add(n);
  }
  return { items: [...picked].sort((a, b) => a - b) };
}
