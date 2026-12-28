import fs from "node:fs";
import path from "node:path";
import type { Clip } from "./clip.js";
import { formatClock } from "./format.js";
import { htmlToMarkdownBlocks } from "./html-markdown.js";
import type { Part } from "./library.js";
import type { LibraryOrder, LibrarySettings } from "./library-queue.js";
import {
  LocalStage,
  LocalTranscriptError,
  localCapReason,
  localStageText,
  transcribeFile,
} from "./local-transcript.js";
import { vttToSrt } from "./loom.js";
import { AbortError, OnSpawn, runWithWatchdog } from "./run.js";
import { NoTranscriptError, fetchSubtitlesWith, srtToSegments } from "./transcript-core.js";
import { hasNvidiaGpu } from "./whisper.js";

// The words of a downloaded file: what is said in a video or a recording, with when, and what is written in a page or a
// note. Worker-safe: no Raycast here.

export type FileText = {
  from: "captions" | "speech" | "file";
  parts: Part[];
  language?: string;
  /** Pieces of the video at the link aren't in the file (see `LibraryItem.cut`), which is this many seconds long. */
  cut?: true;
  seconds?: number;
};

/** Longest piece of speech with one time: a found place starts at most this much before the words. */
const PART_SECONDS = 12;
/** Longest piece of a page or a note, in letters. */
const PART_LETTERS = 600;
/** A larger file isn't a text anybody wrote. */
const MAX_TEXT_BYTES = 10_000_000;
/** A page saved with its pictures inside. */
const MAX_PAGE_BYTES = 150_000_000;

const VIDEO = /\.(mp4|mkv|webm|mov|m4v|avi|flv|ts|mts|wmv|3gp|ogv)$/i;
const AUDIO = /\.(mp3|m4a|m4b|aac|opus|ogg|oga|flac|wav|wma|mka|aiff?)$/i;
const TEXT = /\.(txt|md|markdown)$/i;
const CAPTIONS = /\.(srt|vtt)$/i;
const PAGE = /\.(html?|xhtml)$/i;

export const isMediaFile = (file: string) => VIDEO.test(file) || AUDIO.test(file);
/** Whether there may be words in a file of this kind. */
export const isReadable = (file: string) =>
  isMediaFile(file) || TEXT.test(file) || CAPTIONS.test(file) || PAGE.test(file);

/** One Markdown block as the words it shows. */
function plain(block: string): string {
  return block
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<https?:\/\/[^>]*>/g, " ")
    .replace(/^[ \t]*(?:#{1,6}|[-*+]|\d+[.)]|>+|\|)[ \t]+/gm, "")
    .replace(/^[ \t|:-]+$/gm, " ")
    .replace(/(\*\*|__|\*|`+|~~)/g, "")
    .replace(/[ \t]*\|[ \t]*/g, " ")
    .replace(/\\([\\`*_{}[\]()#+.!|<>~-])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** A long paragraph in pieces that end where a sentence does. */
function pieces(paragraph: string): string[] {
  const out: string[] = [];
  let rest = paragraph;
  while (rest.length > PART_LETTERS * 1.5) {
    const head = rest.slice(0, PART_LETTERS);
    const end = Math.max(...[". ", "! ", "? ", "。", "… "].map((mark) => head.lastIndexOf(mark) + 1));
    const space = head.lastIndexOf(" ");
    const cut = end > PART_LETTERS / 3 ? end : space > 0 ? space : PART_LETTERS;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return rest ? [...out, rest] : out;
}

const asParts = (paragraphs: string[]): Part[] =>
  paragraphs.flatMap((p) => pieces(plain(p))).map((text): Part => [null, text]);

/** `[1:05]` or `[1:02:03]` before a line of a transcript. */
const TIMED_LINE = /^\[?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\]?[ \t]+(\S.*)$/;

/** A note, or a transcript saved as plain text. */
export function textParts(text: string): Part[] {
  const body = text.replace(/^\ufeff/, "").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  const lines = body.split(/\r?\n/);
  const timed = lines.map((line) => TIMED_LINE.exec(line)).filter((match) => match !== null);
  if (timed.length > 2 && timed.length > lines.filter((line) => line.trim()).length / 2) {
    return timed.map(([, h, m, s, said]) => [Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s), said.trim()]);
  }
  return asParts(body.split(/\r?\n[ \t]*\r?\n/));
}

/** Captions as parts. `clip`: only what is said in that stretch of the video, with the clip's own times. */
export function srtParts(srt: string, clip?: Clip): Part[] {
  return srtToSegments(srt, PART_SECONDS, clip).map(({ start, text }): Part => [Math.floor(start), text]);
}

/** A saved webpage's text: of its article when it has one, never its code and the pictures stored in it. */
export function htmlParts(html: string): Part[] {
  const lean = html
    .replace(/data:[\w/+.-]+(?:;[\w=-]+)*,[^"')\s>]*/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|svg|noscript|template|nav|footer|form)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const inside = [...lean.matchAll(/<(article|main)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)].map((match) => match[2]);
  const longest = inside.sort((a, b) => b.length - a.length)[0];
  const body = /<body\b[^>]*>([\s\S]*)<\/body\s*>/i.exec(lean)?.[1] ?? lean;
  const read = (part: string) => asParts(htmlToMarkdownBlocks(part, undefined, { images: "alt" }));
  const article = longest ? read(longest) : [];
  // A teaser is an article too: with next to nothing in it, the whole page is what was meant.
  const length = article.reduce((sum, [, text]) => sum + text.length, 0);
  return length > 400 || (length > 0 && inside.length === 1) ? article : read(body);
}

/** Why a file has no text to search, in words for its item. */
export class NoTextError extends Error {}

/** A file's sound: how long it is, and whether it has any. */
async function soundOf(
  ffprobePath: string,
  file: string,
  o: { signal: AbortSignal; onSpawn: OnSpawn },
): Promise<{ seconds?: number; sound: boolean }> {
  if (!fs.existsSync(ffprobePath)) return { sound: true };
  const { code, stdout } = await runWithWatchdog(
    ffprobePath,
    ["-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", file],
    { idleMs: 60_000, abortSignal: o.signal, onSpawn: o.onSpawn },
  );
  if (code !== 0) return { sound: true };
  try {
    const read = JSON.parse(stdout) as { format?: { duration?: string }; streams?: { codec_type?: string }[] };
    const seconds = Number(read.format?.duration);
    return {
      ...(Number.isFinite(seconds) && seconds > 0 ? { seconds } : {}),
      sound: !!read.streams?.some((s) => s.codec_type === "audio"),
    };
  } catch {
    return { sound: true };
  }
}

/** Between two videos whose captions are asked for: a channel's worth of them must not look like an attack. */
const CAPTIONS_PAUSE_MS = 8_000;
let captionsAskedAt = 0;

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new AbortError());
    const stop = () => {
      clearTimeout(timer);
      reject(new AbortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });

export type ReadContext = {
  signal: AbortSignal;
  onSpawn: OnSpawn;
  /** What it does now, in a few words, and how far it is. */
  onStage: (stage: string, percent?: number) => void;
  /** A folder of its own for what is made on the way; removed afterwards. */
  workDir: string;
};

/** A file whose length is this far from its video's isn't the whole of it. */
const SAME_LENGTH_SECONDS = 5;

/** Whether pieces of its video are missing in a file of `seconds`; not of a clip, whose place in it is known. */
function piecesMissing(order: LibraryOrder, seconds: number | undefined, duration = order.duration): boolean {
  if (order.clip) return false;
  // Read again: by now its length is the file's own, not its video's.
  if (order.cut) return true;
  if (seconds === undefined || !duration) return order.sponsorsCut === true;
  return Math.abs(seconds - duration) > SAME_LENGTH_SECONDS;
}

/** The site's captions of the video a file of `seconds` was made from, as parts of the file. */
async function captionsOf(
  url: string,
  order: LibraryOrder,
  seconds: number | undefined,
  settings: LibrarySettings,
  o: ReadContext,
): Promise<FileText> {
  const wait = captionsAskedAt + CAPTIONS_PAUSE_MS - Date.now();
  if (wait > 0) await pause(wait, o.signal);
  captionsAskedAt = Date.now();
  o.onStage("Reading the captions");
  const { tools } = settings;
  const { video, srt, language } = await fetchSubtitlesWith({ ...tools, scratchRoot: o.workDir }, url, "auto", {
    signal: o.signal,
    onSpawn: o.onSpawn,
  });
  const cut = piecesMissing(order, seconds, video?.duration || undefined);
  // A clip from Download History, say: which part of the video it is, nobody wrote down.
  if (cut && !order.sponsorsCut) {
    throw new NoTextError("The file and its video have different lengths, so the site's captions don't fit it.");
  }
  const said = srtParts(srt, order.clip);
  if (said.length === 0) throw new NoTextError("Its captions hold no speech.");
  // Without the sponsors everything after them comes sooner, and nobody says by how much: found, but without a time.
  const parts = cut ? said.map(([, text]): Part => [null, text]) : said;
  return { from: "captions", parts, ...(language ? { language } : {}), ...(cut ? { cut, seconds } : {}) };
}

/**
 * What is said in a video or a recording: heard here on a fast graphics card, else (or when the card fails) read from
 * the site, else heard here.
 */
async function spokenText(order: LibraryOrder, settings: LibrarySettings, o: ReadContext): Promise<FileText> {
  const { tools, local } = settings;
  const { seconds, sound } = await soundOf(tools.ffprobePath, order.filePath, o);
  if (!sound) throw new NoTextError("It has no sound.");

  const cap = local && localCapReason(seconds ?? 0, local.maxSeconds);
  const hear = async (): Promise<FileText> => {
    const stage = (step: LocalStage, ready?: boolean, progress?: Parameters<typeof localStageText>[3]) =>
      o.onStage(
        // How far it is goes beside the words, not in them.
        localStageText(step, ready, local?.whisperRoot ? "whisper" : "desertant", { bytes: progress?.bytes }),
        progress?.percent,
      );
    const said = await transcribeFile(
      { ffmpegPath: tools.ffmpegPath, idleMs: tools.idleMs, ...local },
      order.filePath,
      { ...o, seconds, onStage: stage, partSeconds: PART_SECONDS },
    );
    const parts = said.segments?.map((s): Part => [Math.floor(s.start), s.text]) ?? asParts(said.sentences ?? []);
    const cut = piecesMissing(order, seconds);
    return {
      ...{ from: "speech", parts },
      ...(said.language ? { language: said.language } : {}),
      ...(cut ? { cut, seconds } : {}),
    };
  };

  // On the graphics card an hour takes about two minutes, and the site isn't asked for anything.
  let failed: { error: unknown } | undefined;
  if (local?.whisperRoot && !cap && (await hasNvidiaGpu(o))) {
    try {
      return await hear();
    } catch (error) {
      // That nobody speaks is an answer. Anything else (its memory full, a download that broke off) isn't about the video.
      if (o.signal.aborted || (error instanceof LocalTranscriptError && error.step === "speech")) throw error;
      failed = { error };
    }
  }
  let why: unknown;
  if (order.url && !isMediaFile(new URL(order.url).pathname)) {
    try {
      return await captionsOf(order.url, order, seconds, settings, o);
    } catch (error) {
      if (o.signal.aborted) throw error;
      why = error;
    }
  }
  if (failed) throw failed.error;
  if (local && !cap) return hear();
  if (cap) throw new NoTextError(`It has no captions, and ${cap.charAt(0).toLowerCase()}${cap.slice(1)}`);
  if (why instanceof NoTranscriptError || why === undefined) {
    throw new NoTextError(
      `It has no captions${seconds ? ` (${formatClock(seconds)})` : ""}. Turn on Transcribe Locally Without Captions in the preferences to have it transcribed here.`,
    );
  }
  throw why;
}

/** The text of a downloaded file. Throws `NoTextError` for one without any. */
export async function textOfFile(order: LibraryOrder, settings: LibrarySettings, o: ReadContext): Promise<FileText> {
  const { filePath } = order;
  if (isMediaFile(filePath)) return spokenText(order, settings, o);
  if (!isReadable(filePath))
    throw new NoTextError(`There is no text to read in a ${path.extname(filePath) || "file"}.`);
  o.onStage("Reading the text");
  const page = PAGE.test(filePath);
  const { size } = await fs.promises.stat(filePath);
  if (size > (page ? MAX_PAGE_BYTES : MAX_TEXT_BYTES)) throw new NoTextError("It is too large to be read.");
  const text = await fs.promises.readFile(filePath, "utf8");
  const parts = page
    ? htmlParts(text)
    : CAPTIONS.test(filePath)
      ? srtParts(/\.vtt$/i.test(filePath) ? vttToSrt(text) : text)
      : textParts(text);
  if (parts.length === 0) throw new NoTextError("There is no text in it.");
  return { from: "file", parts };
}
