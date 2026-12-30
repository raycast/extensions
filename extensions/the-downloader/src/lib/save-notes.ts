import type { LinkedFilesResult } from "./linked-files.js";
import type { MarkdownSaveResult, PageMarkdown } from "./page-markdown.js";

// What a toast, a notification or the history adds about a saved page. Kept apart from the savers so that wording an
// outcome (which every command, tool and widget that settles jobs does) does not load the page reader with it.

/** What a toast adds for a page that came from the Internet Archive; empty for a live page. */
export function archiveNote(archive: PageMarkdown["archive"]): string {
  return archive ? `From the Internet Archive's copy saved ${archive.savedOn}.` : "";
}

/** What a toast adds about the saved images: `12 images saved`, `9 of 12 images saved`; empty when none were asked for. */
export function imagesNote(images: MarkdownSaveResult["images"]): string {
  if (!images || images.total === 0) return "";
  const noun = `image${images.total === 1 ? "" : "s"}`;
  return images.saved === images.total
    ? `${images.total} ${noun} saved`
    : `${images.saved} of ${images.total} ${noun} saved`;
}

/**
 * What a toast adds about the linked files: `4 linked files saved`, or `3 of 4
 * linked files saved` followed by the first one that wasn't and why (it stays
 * a link to the web); empty when none were asked for.
 */
export function linkedFilesNote(
  result:
    | (Pick<LinkedFilesResult, "saved" | "total" | "unlisted"> &
        Partial<Pick<LinkedFilesResult, "failed" | "unlinked">>)
    | undefined,
): string {
  if (result?.unlisted) return `linked files couldn't be listed (${result.unlisted})`;
  if (!result || result.total === 0) return "";
  const noun = `linked file${result.total === 1 ? "" : "s"}`;
  const unlinked = result.unlinked ? " · the note's links still go to the web (the note couldn't be changed)" : "";
  if (result.saved === result.total) return `${result.total} ${noun} saved${unlinked}`;
  const [first, ...others] = result.failed ?? [];
  const why = first
    ? ` · not saved: ${first.name} (${first.reason.replace(/\.$/, "")})${others.length ? ` and ${others.length} more` : ""}`
    : "";
  return `${result.saved} of ${result.total} ${noun} saved${why}${unlinked}`;
}
