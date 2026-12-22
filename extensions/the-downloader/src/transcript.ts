import fs from "node:fs";
import os from "node:os";
import path from "path";
import crypto from "node:crypto";
import { environment } from "@raycast/api";
import { forceIpv4, getDenoPath, getffmpegPath, getIdleTimeoutMs, getytdlPath, sanitizeVideoTitle } from "./utils.js";
import { runtimeFor } from "./lib/tool-setup.js";
import { LiveStreamError, fetchVideoInfo, isLiveStream, outputTemplateIn, ytDlpEncoding } from "./lib/ytdlp.js";
import { runWithWatchdog } from "./lib/run.js";
import { ytdlpTarget } from "./lib/url.js";
import SRTParser from "srt-parser-2";
import { Video } from "./types.js";

/**
 * Pick a scratch directory for the subtitle download. Prefer Raycast's support
 * path (writable on every install, survives the session) and fall back to the
 * OS temp dir if support is unavailable (e.g. invoked outside a Raycast
 * environment in tests). NOT the user's downloadPath — that may be read-only,
 * a slow network mount, or shared across concurrent transcript extractions.
 */
function transcriptScratchRoot(): string {
  try {
    if (environment.supportPath) return environment.supportPath;
  } catch {
    /* `environment` isn't bound (e.g. in tests) — fall through */
  }
  return os.tmpdir();
}

/** Why there's no transcript: no captions at all, none in the chosen language, or the caption download failed. */
export type NoTranscriptReason = "none" | "language" | "failed";

/** No usable captions. Carries the metadata fetched on the way, so callers can still show what they know. */
export class NoTranscriptError extends Error {
  constructor(
    message: string,
    readonly video: Video,
    readonly reason: NoTranscriptReason = "none",
  ) {
    super(message);
    this.name = "NoTranscriptError";
  }
}

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Why there's no transcript, in plain words: no captions at all, none in the
 * chosen language, YouTube rate-limiting caption downloads, or yt-dlp's own error.
 */
export function noCaptionsMessage(o: {
  requested: string;
  languages: string[];
  listed: boolean;
  error?: string;
}): string {
  if (o.error && /\b429\b|too many requests/i.test(o.error)) {
    return "YouTube is limiting caption downloads right now. Try again in a few minutes.";
  }
  if (o.error) return `Couldn't get the captions: ${o.error}`;
  if (o.requested === "auto" || !o.listed) return "This video has no captions.";
  // No settings hint here: the Download form and the AI tools pick their own
  // language, so only the chat (which has a preference for it) adds one.
  return `This video has no ${languageName(o.requested)} captions.`;
}

/** Which case of `noCaptionsMessage` applies. */
export function noCaptionsReason(o: { requested: string; listed: boolean; error?: string }): NoTranscriptReason {
  if (o.error) return "failed";
  return o.requested === "auto" || !o.listed ? "none" : "language";
}

/**
 * yt-dlp's reason a caption download failed. With --ignore-errors that failure
 * is only a warning and yt-dlp can exit 0, so this line is the real reason no
 * file was saved — YouTube rate-limiting (HTTP 429) is the usual one.
 */
export function captionDownloadError(stderr: string): string | undefined {
  return stderr
    .split("\n")
    .find((line) => /Unable to download video subtitles/i.test(line))
    ?.replace(/^(WARNING|ERROR):\s*(\[[^\]]*\]\s*)?([^:]+:\s*)?(?=Unable)/i, "")
    .trim();
}

/**
 * Languages to try, most wanted first. `auto` means the video's own language,
 * then English. A chosen language falls back to the one the video is spoken
 * in, so a video without the chosen captions still gets a transcript.
 */
export function subtitleLanguages(requested: string, videoLanguage?: string | null): string[] {
  if (requested === "auto") {
    return [...new Set([videoLanguage ?? "", "en"].map((l) => l.trim()).filter(Boolean))];
  }
  const spoken = videoLanguage?.split(/[-_]/)[0]?.toLowerCase();
  return spoken && spoken !== requested.split(/[-_]/)[0].toLowerCase() ? [requested, spoken] : [requested];
}

/**
 * The `--sub-langs` value. yt-dlp matches sub langs by an anchored regex, so a
 * bare `en` misses en-US / en-GB / YouTube's auto `en-orig`; the `<lang>.*`
 * form catches them.
 */
export function subLangsArg(languages: string[]): string {
  return languages.flatMap((l) => [l, `${l}.*`]).join(",");
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The subtitle file to use, most wanted first: for each language, the exact
 * track (`<id>.<lang>.srt`, uploaded captions when there are any), then a
 * regional or automatic variant (`<id>.<lang>-US.srt`, `<id>.<lang>-orig.srt`).
 */
export function pickSubtitleFile(files: string[], languages: string[]): string | undefined {
  const srt = files.filter((f) => f.endsWith(".srt"));
  for (const lang of languages) {
    const exact = srt.find((f) => f.endsWith(`.${lang}.srt`));
    if (exact) return exact;
    const variant = srt.find((f) => new RegExp(`\\.${escapeRegExp(lang)}[-_][^.]*\\.srt$`).test(f));
    if (variant) return variant;
  }
  return undefined;
}

/**
 * The one caption track to fetch, from the tracks the metadata lists: uploaded
 * captions in the most wanted language (or a regional variant such as en-US),
 * then the site's transcription of the spoken language (YouTube's `<lang>-orig`),
 * then any automatic track in that language. Asking for one track instead of a
 * pattern keeps YouTube from rate-limiting the extra caption requests. With
 * `anyLanguage`, a video with none of those falls back to whatever it has.
 */
export function pickSubtitleTrack(
  video: Video,
  languages: string[],
  { anyLanguage = false }: { anyLanguage?: boolean } = {},
): string | undefined {
  const uploaded = Object.keys(video.subtitles ?? {}).filter((l) => l !== "live_chat");
  const automatic = Object.keys(video.automatic_captions ?? {}).filter((code) => code !== "live_chat");
  for (const lang of languages) {
    const track =
      uploaded.find((l) => l === lang) ??
      uploaded.find((l) => l.startsWith(`${lang}-`)) ??
      automatic.find((l) => l === `${lang}-orig`) ??
      automatic.find((l) => l === lang) ??
      automatic.find((l) => l.startsWith(`${lang}-`));
    if (track) return track;
  }
  return anyLanguage ? (uploaded[0] ?? automatic.find((code) => code.endsWith("-orig")) ?? automatic[0]) : undefined;
}

/** The language code in a `<id>.<lang>.srt` file name. */
function languageOf(file: string): string {
  return file.slice(0, -".srt".length).split(".").pop() ?? "";
}

/**
 * yt-dlp arguments that save a video's captions (no media) as .srt files:
 * exactly `track` when the metadata listed one, otherwise every variant of
 * `languages`.
 */
export function buildTranscriptArgs(o: {
  url: string;
  playlistIndex?: number | null;
  languages: string[];
  track?: string;
  ffmpegPath: string;
  outputTemplate: string;
  denoPath?: string;
  forceIpv4?: boolean;
  /** A browser spec whose logins yt-dlp uses (Video: Browser Cookies, in the Download form only). */
  cookiesFromBrowser?: string;
}): string[] {
  return [
    ...ytDlpEncoding(),
    "--write-sub", // Uploaded captions
    "--write-auto-sub", // Automatic captions
    "--skip-download", // Captions only, no media
    "--no-playlist", // A watch?v=…&list=… URL must not fetch the whole playlist's subs
    "--playlist-items",
    String(o.playlistIndex && Number.isSafeInteger(o.playlistIndex) && o.playlistIndex > 0 ? o.playlistIndex : 1),
    // yt-dlp otherwise raises on the first caption track that fails (e.g. HTTP
    // 429 on an automatic variant) and never tries the others.
    "--ignore-errors",
    "--sub-langs",
    o.track ? escapeRegExp(o.track) : subLangsArg(o.languages),
    "--convert-subs",
    "srt",
    "--ffmpeg-location",
    o.ffmpegPath,
    ...(o.denoPath ? ["--js-runtimes", `deno:${o.denoPath}`] : []),
    ...(o.forceIpv4 ? ["--force-ipv4"] : []),
    ...(o.cookiesFromBrowser ? ["--cookies-from-browser", o.cookiesFromBrowser] : []),
    "-o",
    o.outputTemplate,
    ytdlpTarget(o.url, o.cookiesFromBrowser),
  ];
}

/**
 * Fetch a video's metadata and the raw SRT of its best matching subtitle track
 * (uploaded or automatic). `requested` is a language code or `auto`.
 */
export async function fetchSubtitles(
  url: string,
  requested: string,
  signal?: AbortSignal,
  cookiesFromBrowser?: string,
): Promise<{ video: Video; srt: string; language: string }> {
  const ytdlPath = getytdlPath();
  const ffmpegPath = getffmpegPath();

  // Validate yt-dlp exists
  if (!fs.existsSync(ytdlPath)) {
    throw new Error("yt-dlp is not installed. Open The Downloader → Check Tools → yt-dlp.");
  }
  if (!fs.existsSync(ffmpegPath)) {
    throw new Error("ffmpeg is not installed. Open The Downloader → Check Tools → ffmpeg.");
  }

  // yt-dlp needs the Deno JS runtime for YouTube extraction; pass it to BOTH
  // the metadata fetch and the subtitle download (the form's video path does
  // the same). Without it, transcript extraction silently fails on YouTube.
  const deno = runtimeFor(url, getDenoPath());

  // Metadata via the shared fetchVideoInfo: resilient JSON parsing (yt-dlp can
  // print [debug]/[warning] lines before the JSON), --no-warnings/--quiet/
  // --no-playlist, the Deno runtime, and an abortable timeout — none of which
  // the previous bare `JSON.parse(execa stdout)` had.
  const video = await fetchVideoInfo(ytdlPath, url, forceIpv4, deno, {
    signal,
    timeoutMs: getIdleTimeoutMs(),
    cookiesFromBrowser,
  });

  // Check if it's a live stream
  if (isLiveStream(video)) {
    throw new LiveStreamError();
  }

  const wanted = subtitleLanguages(requested, video.language);
  const listed = Object.keys(video.subtitles ?? {}).length + Object.keys(video.automatic_captions ?? {}).length > 0;
  // `auto` means "whatever is spoken", so any track beats none (a model can read other languages).
  const track = pickSubtitleTrack(video, wanted, { anyLanguage: requested === "auto" });
  if (listed && !track) {
    const missing = { requested, languages: wanted, listed };
    throw new NoTranscriptError(noCaptionsMessage(missing), video, noCaptionsReason(missing));
  }
  // Sites that don't list their tracks up front get the pattern instead.
  const languages = track ? [track] : wanted;

  // Per-call scratch directory under the support path. A fresh subdir per
  // invocation avoids two concurrent transcript extractions (e.g. from the
  // Download form and the extract-transcript tool at the same time) clobbering
  // each other's files and rm-ing the directory under each other's feet.
  const tmpDir = path.join(transcriptScratchRoot(), `transcript-${crypto.randomUUID()}`);
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    // Download subtitles using yt-dlp, through the shared watchdog (closes stdin
    // so yt-dlp can't hang on an auth prompt, idle-kills a stall, and is
    // abortable via `signal`).
    const args = buildTranscriptArgs({
      url,
      playlistIndex: video.playlist_index,
      languages: wanted,
      track,
      ffmpegPath,
      denoPath: deno,
      forceIpv4,
      cookiesFromBrowser,
      outputTemplate: outputTemplateIn(tmpDir, "%(id)s.%(ext)s"),
    });
    const { code, stderr } = await runWithWatchdog(ytdlPath, args, { idleMs: getIdleTimeoutMs(), abortSignal: signal });

    // Look for a saved track before judging the exit code: yt-dlp can save one
    // track and then fail another (e.g. HTTP 429 on an automatic variant), and
    // the saved one is still good.
    const subtitleFile = pickSubtitleFile(fs.readdirSync(tmpDir), languages);

    if (!subtitleFile) {
      const failed = captionDownloadError(stderr);
      if (!failed && code !== 0) throw new Error(stderr.trim() || "Failed to download subtitles");
      // The metadata is already here, so a caption failure (none in this
      // language, or e.g. HTTP 429 on the caption file) keeps the video usable.
      const missing = { requested, languages: wanted, listed, error: failed };
      throw new NoTranscriptError(noCaptionsMessage(missing), video, noCaptionsReason(missing));
    }

    return {
      video,
      srt: fs.readFileSync(path.join(tmpDir, subtitleFile), "utf-8"),
      language: languageOf(subtitleFile),
    };
  } finally {
    // Always clean up — success or error — so a partial scratch never leaks.
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * The video's transcript as plain text. `cookiesFromBrowser` is for the
 * Download form, where Video: Browser Cookies applies; the AI tools never pass it.
 */
export default async function extractTranscript(
  url: string,
  language: string = "en",
  signal?: AbortSignal,
  cookiesFromBrowser?: string,
) {
  const { video, srt } = await fetchSubtitles(url, language, signal, cookiesFromBrowser);

  // Convert SRT to markdown
  const transcript = cleanUpSrt(srt);

  // A subtitle track made up entirely of music cues / bracketed sound effects
  // cleans up to an empty string. Treat that as a failure rather than writing
  // a 0-byte file under a green "Saved" toast or returning "" to the AI tool.
  if (!transcript.trim()) {
    throw new Error("No usable transcript text found for this video.");
  }

  return {
    transcript,
    title: sanitizeVideoTitle(video.title),
  };
}

/** A stretch of speech that starts `start` seconds into the video. */
export type TranscriptSegment = { start: number; text: string };

/**
 * The transcript as timestamped segments, plus the metadata fetched on the way.
 * `language` defaults to the video's own language, falling back to English.
 */
export async function fetchTranscriptSegments(url: string, language = "auto", signal?: AbortSignal) {
  const { video, srt, language: found } = await fetchSubtitles(url, language, signal);
  const segments = srtToSegments(srt);
  if (segments.length === 0) {
    throw new NoTranscriptError("This video's captions have no usable text.", video);
  }
  return { video, segments, language: found };
}

export function cleanUpSrt(srtContent: string): string {
  const parser = new SRTParser();
  const subtitles = parser.fromSrt(srtContent);

  let cleanedText = "";
  let previousText = "";

  for (const subtitle of subtitles) {
    const currentText = subtitle.text.trim();

    // Skip empty subtitles
    if (!currentText) continue;

    // Skip if this subtitle is exactly the same as the previous one
    if (currentText === previousText) continue;

    // Rolling captions: the next cue often REPEATS the previous one with a few
    // words appended. Only treat it as growth when the previous text is an
    // actual PREFIX of the current — `substring(previousText.length)` chops the
    // leading N chars, which is correct only for a prefix. Using `includes()`
    // here (a match anywhere) sliced the wrong characters and corrupted the
    // transcript on reflowed/overlapping cues.
    if (previousText !== "" && currentText.startsWith(previousText)) {
      const newPart = currentText.substring(previousText.length).trim();
      if (newPart) {
        cleanedText += " " + newPart;
      }
    }
    // If this is completely new text
    else if (!previousText.includes(currentText)) {
      if (cleanedText) cleanedText += " ";
      cleanedText += currentText;
    }

    previousText = currentText;
  }

  return cleanedText
    .replace(/\\[hN]/g, " ") // ASS hard space / line break codes left over from caption conversion
    .replace(/\s+/g, " ") // Normalize whitespace
    .replace(/<[^>]+>/g, "") // Remove HTML tags
    .replace(/\{[^}]+\}/g, "") // Remove curly brace formatting
    .replace(/\[.*?\]/g, "") // Remove square bracket content
    .replace(/\([^)]*\)/g, "") // Remove parentheses content
    .replace(/♪/g, "") // Remove music symbols
    .trim();
}

/** Caption markup and sound cues that never belong in a transcript. */
function cleanCaptionText(text: string): string {
  return text
    .replace(/\s+/g, " ") // Normalize whitespace
    .replace(/<[^>]+>/g, "") // Remove HTML tags
    .replace(/\{[^}]+\}/g, "") // Remove curly brace formatting
    .replace(/\[.*?\]/g, "") // Remove square bracket content
    .replace(/\([^)]*\)/g, "") // Remove parentheses content
    .replace(/♪/g, "") // Remove music symbols
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The transcript as segments of about `windowSeconds` each, keeping when each
 * one starts. Uses the same rolling-caption handling as `cleanUpSrt`, so the
 * joined text matches the plain transcript apart from spacing.
 */
export function srtToSegments(srtContent: string, windowSeconds = 30): TranscriptSegment[] {
  const parser = new SRTParser();
  const segments: TranscriptSegment[] = [];
  let current: { start: number; parts: string[] } | undefined;
  let previousText = "";

  const flush = () => {
    if (!current) return;
    const text = current.parts.join(" ");
    if (text) segments.push({ start: current.start, text });
    current = undefined;
  };

  for (const cue of parser.fromSrt(srtContent)) {
    const currentText = cue.text.trim();
    if (!currentText || currentText === previousText) continue;

    let piece = "";
    if (previousText !== "" && currentText.startsWith(previousText)) {
      piece = currentText.substring(previousText.length).trim();
    } else if (!previousText.includes(currentText)) {
      piece = currentText;
    }
    previousText = currentText;
    // Clean per cue, so a segment starts at its first spoken line, not at a dropped "[Music]".
    const spoken = cleanCaptionText(piece);
    if (!spoken) continue;

    if (current && cue.startSeconds - current.start >= windowSeconds) flush();
    if (!current) current = { start: Math.max(0, cue.startSeconds), parts: [] };
    current.parts.push(spoken);
  }
  flush();
  return segments;
}
