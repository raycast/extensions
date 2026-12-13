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

/** How a web page is saved: the Markdown note, or one .html file with or without its scripts. */
export type WebpageMode = "markdown" | "complete" | "lightweight";

/**
 * The save mode for a page the AI was asked to save. `format` is what the
 * model passed: "markdown", "html", or nothing for the user's own default
 * (Webpage: Save Mode). "html" keeps the user's HTML mode when that is the
 * default, and is the complete page otherwise.
 */
export function aiWebpageMode(format: unknown, preference: string | undefined): WebpageMode {
  const saved: WebpageMode =
    preference === "markdown" || preference === "lightweight" || preference === "complete" ? preference : "complete";
  const asked = typeof format === "string" ? format.trim().toLowerCase() : "";
  if (asked === "markdown" || asked === "md") return "markdown";
  if (asked === "html") return saved === "markdown" ? "complete" : saved;
  return saved;
}

/** What each tool does, to point a link at the one that takes it. */
const TOOL_FOR: Record<SourceType, string> = {
  video: "download-video (the video or its audio)",
  gallery: "download-images (a post's or gallery's images)",
  webpage: "save-webpage (a page or article)",
};

/**
 * Refuses a link that belongs to another tool, saying which: a tool handed the
 * wrong kind of link would give its program an address it can't use, and fail
 * with that program's raw output.
 */
export function assertSource(url: string, wanted: SourceType): void {
  const source = detectSource(url);
  if (source === wanted) return;
  throw new Error(`This link is for ${TOOL_FOR[source]}, not ${TOOL_FOR[wanted].split(" ")[0]}.`);
}
