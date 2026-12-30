// Turns what the user gave into a fabric Input (ISC-15): a YouTube URL goes
// to -y, any other URL to -u, text is piped, an image is attached with -a,
// audio and video go to --transcribe-file. Pure apart from reading a text file.

import { readFileSync, realpathSync, statSync } from "node:fs";
import { basename, extname } from "node:path";
import { type Input, isSpotifyUrl } from "./argv";
import { isSingleUrl } from "./input";
import { readHead } from "./loaders";

const YOUTUBE = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);
const IMAGE = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);
const MEDIA = new Set([
  ".mp3",
  ".m4a",
  ".wav",
  ".flac",
  ".aac",
  ".ogg",
  ".mpga",
  ".mp4",
  ".mov",
  ".m4v",
  ".webm",
  ".mkv",
  ".mpeg",
]);
const MAX_TEXT_BYTES = 10 * 1024 * 1024;

export class ClassifyError extends Error {}

export function classifyText(text: string): Input {
  if (isSingleUrl(text)) {
    const url = text.trim();
    if (isSpotifyUrl(url)) return { kind: "spotify", url };
    return YOUTUBE.has(new URL(url).hostname.toLowerCase()) ? { kind: "youtube", url } : { kind: "url", url };
  }
  return { kind: "text", text };
}

const SECRETS_NAME = /^\.env(\..*)?$/i;
// A dotenv line holding a real-looking key (`OPENAI_API_KEY=sk-…`): catches a copy of a .env
// under any name. Dotenv form only (no spaces around `=`, value 16+ chars, not a number or
// a placeholder), so `MAX_TOKENS = 4096` in code or `export X_API_KEY=your-key` in a README passes.
const SECRETS_LINE =
  /^(export )?[A-Z][A-Z0-9_]*(API_KEY|_TOKEN|_SECRET|ACCESS_KEY)[A-Z0-9_]*=["']?(?!your|<|xxx|\$|changeme)[A-Za-z0-9_\-.+/:]{16,}["']?[ \t]*$/m;
const SECRETS = "That looks like a secrets file (.env); it is never sent.";

/** Whether a file's start reads as text, which no image or recording's does. */
function looksLikeText(head: string): boolean {
  // The last characters may be one cut in half by the read, which decodes as U+FFFD.
  return !/[\0\uFFFD]/.test(head.length > 1000 ? head.slice(0, -3) : head);
}

export function classifyFile(given: string): Input {
  // Never send a secrets file to a model, fabric's own .env included (ISC-7).
  // The name is checked before and after following symlinks.
  if (SECRETS_NAME.test(basename(given))) throw new ClassifyError(SECRETS);
  const path = realpathSync(given);
  if (SECRETS_NAME.test(basename(path))) throw new ClassifyError(SECRETS);
  const st = statSync(path);
  // A folder or a pipe has no contents to check, and reading a pipe would wait for ever.
  if (!st.isFile()) throw new ClassifyError("That isn't a file.");
  // A hard link (to a .env, say) has no telltale name, so it is refused before anything reads it.
  if (st.nlink > 1) throw new ClassifyError("That file is hard-linked elsewhere; copy it to a plain file first.");
  const ext = extname(path).toLowerCase();
  if (IMAGE.has(ext) || MEDIA.has(ext)) {
    // The name alone would send a text file, a copied .env included, as an image, past the checks below.
    if (st.size === 0) throw new ClassifyError("That file is empty.");
    const head = readHead(path);
    if (head === undefined) throw new ClassifyError("That file can't be read.");
    // Without the bytes that aren't UTF-8, a .env saved as Latin-1 or UTF-16 still shows its key.
    if (SECRETS_LINE.test(head.replace(/[\0\uFFFD]/g, ""))) throw new ClassifyError(SECRETS);
    if (looksLikeText(head)) throw new ClassifyError(`That file is named ${ext} but holds text.`);
    return IMAGE.has(ext) ? { kind: "image", path } : { kind: "media", path };
  }
  if (ext === ".pdf") throw new ClassifyError("fabric can't read PDFs directly. Copy the text out first.");
  if (st.size > MAX_TEXT_BYTES) throw new ClassifyError("That file is over 10 MB, too big to send as text.");
  const buf = readFileSync(path);
  if (buf.includes(0)) throw new ClassifyError("That file isn't text, an image, audio or video.");
  const text = buf.toString("utf8");
  if (SECRETS_LINE.test(text)) throw new ClassifyError(SECRETS);
  return { kind: "text", text };
}

/**
 * fabric reads an image or recording when it starts, which can be long after it was chosen, so it is checked
 * again then: all of classifyFile's checks, and that no link to another file was put in its place. A new
 * version saved under the same name is fine.
 */
export function recheckFile(input: Input): void {
  if (!("path" in input)) return;
  const now = classifyFile(input.path);
  if (!("path" in now) || now.path !== input.path)
    throw new ClassifyError("It's now a link to another file. To run on that one, choose it itself.");
}

/** Shown under the input field: "Detected: YouTube video." */
export function describeInput(input: Input): string {
  return {
    none: "Nothing yet",
    text: "Text",
    youtube: "YouTube video",
    url: "Web page",
    spotify: "Spotify episode or show (metadata only; fabric doesn't fetch the audio)",
    image: "Image",
    media: "Audio or video (transcribed first)",
  }[input.kind];
}

/**
 * Web pages, YouTube and audio/video take a while; they default to a background run. A web page
 * joined: a foreground run on one outlasted the view and was lost when Raycast closed it.
 */
export const isLong = (input: Input) => input.kind === "url" || input.kind === "youtube" || input.kind === "media";

const LINK_KIND: Partial<Record<Input["kind"], string>> = {
  url: "Web page",
  youtube: "YouTube video",
  spotify: "Spotify link",
};

/**
 * The Result's and a background record's Input: a link says what it is ahead of where it came from. A label that
 * already says so (a run's own, on its way through the form again) stays as it is.
 */
export function inputLabel(origin: string, input: Input): string {
  const kind = LINK_KIND[input.kind];
  return kind && !origin.startsWith(`${kind} · `) ? `${kind} · ${origin}` : origin;
}
