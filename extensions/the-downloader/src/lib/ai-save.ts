import { SourceType } from "../types.js";
import { SPOTIFY_UNSUPPORTED, detectSource, isSpotify } from "./detect.js";
import { isValidUrl, normalizeUrl } from "./url.js";

// What the AI tools that write files share: the link the model hands over is
// checked the way the commands check a pasted one, and what it asked for is
// read forgivingly, since the value is the model's and not a form field's.

/**
 * The link a tool was given, as an http(s) address. The model supplies it, so
 * only a real link may reach a program: never something it would read as an
 * option (a prompt-injected `--batch-file=…`). A Spotify link is refused here,
 * as everywhere.
 */
export function aiLink(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || !isValidUrl(raw)) throw new Error("Invalid URL — provide an http(s) link.");
  const url = normalizeUrl(raw);
  if (isSpotify(url)) throw new Error(SPOTIFY_UNSUPPORTED);
  return url;
}

/** What each tool does, to point a link at the one that takes it. */
const TOOL_FOR: Record<SourceType, string> = {
  video: "download-video (the video or its audio)",
  gallery: "download-images (a post's or gallery's images)",
  webpage: "save-webpage (a page or article)",
  file: "the Download command",
};

/** What an AI tool that saves files says of a link straight to a file: no tool downloads one (they are the person's). */
export const FILE_LINK_REFUSAL =
  "This is a link straight to a file (an archive, a document, a program…). No AI tool downloads files: open the link in The Downloader's Download command to save it.";

/**
 * Refuses a link that belongs to another tool, saying which: a tool handed the
 * wrong kind of link would give its program an address it can't use, and fail
 * with that program's raw output. `source`: what the link turned out to be, when a tool was asked about it.
 */
export function assertSource(url: string, wanted: SourceType, source: SourceType = detectSource(url)): void {
  if (source === wanted) return;
  // A link with a file's extension may be a page about the file: save-webpage saves it as it did before files were
  // taken. A tool that downloads (images) does not take it.
  if (source === "file" && wanted === "webpage") return;
  if (source === "file") throw new Error(FILE_LINK_REFUSAL);
  throw new Error(`This link is for ${TOOL_FOR[source]}, not ${TOOL_FOR[wanted].split(" ")[0]}.`);
}
