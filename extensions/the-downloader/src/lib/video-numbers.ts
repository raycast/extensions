/**
 * The Video Numbers field: which videos of a playlist to download, typed as
 * numbers and ranges. Places count from 1, like the Videos picker and yt-dlp's
 * `--playlist-items`, and reach past the videos the picker lists. Forgiving
 * about how a range is written: `533-618`, `533–618`, `533..618`, `533:618`,
 * `533 to 618`, `od 533 do 618`, `#533-#618`; `600-` or `600+` runs to the end,
 * `-50` or `do 50` from the start; lists with commas, spaces, `and`, `a`, `&`.
 */

/** Most videos one entry may name, so a typo like `1-99999999` can't build a huge list. */
const MAX_VIDEOS = 20_000;

/**
 * Longest `--playlist-items` value a pick may come to. Thousands of separate
 * numbers (every other video, say) don't shrink into ranges, and Windows takes
 * a command line of 32,767 characters at most.
 */
const MAX_ARGUMENT_LENGTH = 8_000;

export type VideoNumbers = { items: number[]; error?: string };

/** Turns the ways people write a list of ranges into `533-618,700` tokens. */
function normalize(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/#/g, "")
      // Labels around the numbers: "videos 533-618", "č. 533", "od 533 do 618".
      .replace(/(?:^|\s)(?:videos?|videa|č|no|nr|from|od)\.?(?=\s|\d|$)/g, " ")
      // Range marks between (or around) numbers: dashes, dots, colon, words.
      .replace(/\s*(?:[-–—]|\.{2,3}|:|\bto\b|\buntil\b|až|\baz\b|\bdo\b)\s*/g, "-")
      // "600+" runs to the end. Not "1+5": a plus between two numbers isn't a range, and is refused.
      .replace(/(\d)\s*\+(?!\s*\d)/g, "$1-")
      // List words: "1 a 5", "1 and 5", "1 & 5".
      .replace(/\s+(?:a|and)\s+|\s*&\s*/g, ",")
      .trim()
  );
}

/**
 * Parse the field. `total` is the playlist's length when known: it lets an open
 * range (`600-`) run to the end and catches numbers past the last video.
 */
export function parseVideoNumbers(text: string, total?: number): VideoNumbers {
  if (!text.trim()) return { items: [] };
  const parts = normalize(text)
    .split(/[\s,;]+/)
    .filter(Boolean);
  // Something typed that holds no number ("#", "videos"): an empty pick would download the whole playlist.
  if (parts.length === 0) return { items: [], error: `"${text.trim()}" isn't a number or a range like 533-618.` };
  const picked = new Set<number>();
  for (const part of parts) {
    const match = /^(\d*)-(\d*)$|^(\d+)$/.exec(part);
    if (!match || part === "-") {
      return { items: [], error: `"${part}" isn't a number or a range like 533-618.` };
    }
    let from: number;
    let to: number;
    if (match[3] !== undefined) {
      from = to = Number(match[3]);
    } else {
      from = match[1] ? Number(match[1]) : 1;
      if (match[2]) {
        to = Number(match[2]);
      } else if (total) {
        to = total;
      } else {
        return {
          items: [],
          error: `Give the last video's number too (${from}-…): the playlist's length isn't known.`,
        };
      }
    }
    // Past this a number can't be counted up from, one by one (and no playlist is that long).
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
      return { items: [], error: `"${part}" is too large a number.` };
    }
    if (from < 1) return { items: [], error: "Video numbers start at 1." };
    if (to < from) return { items: [], error: `"${part}" counts backwards; write the smaller number first.` };
    if (total && to > total) {
      return { items: [], error: `The playlist has ${total} videos; "${part}" goes past its end.` };
    }
    if (to - from + 1 + picked.size > MAX_VIDEOS) {
      return { items: [], error: `At most ${MAX_VIDEOS.toLocaleString("en-US")} videos at a time.` };
    }
    for (let n = from; n <= to; n++) picked.add(n);
  }
  const items = [...picked].sort((a, b) => a - b);
  if (compressNumbers(items).length > MAX_ARGUMENT_LENGTH) {
    return { items: [], error: "Too many separate numbers at a time. Write runs of videos as ranges, like 533-618." };
  }
  return { items };
}

/** `[1, 3, 4, 5, 10]` → `1,3-5,10`: runs of numbers as ranges (sorted, no repeats expected). */
export function compressNumbers(items: number[], dash = "-", separator = ","): string {
  const parts: string[] = [];
  for (let i = 0; i < items.length; i++) {
    let j = i;
    while (j + 1 < items.length && items[j + 1] === items[j] + 1) j++;
    parts.push(j > i ? `${items[i]}${dash}${items[j]}` : String(items[i]));
    i = j;
  }
  return parts.join(separator);
}

/** `86 videos: 533–618` — what a pick amounts to, for the form. */
export function describeVideoNumbers(items: number[]): string {
  if (items.length === 0) return "";
  const parts = compressNumbers(items, "–", ", ").split(", ");
  const shown = parts.length > 8 ? `${parts.slice(0, 8).join(", ")}, …` : parts.join(", ");
  return `${items.length} ${items.length === 1 ? "video" : "videos"}: ${shown}`;
}
