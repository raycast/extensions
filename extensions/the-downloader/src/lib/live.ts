import fs from "node:fs";
import path from "node:path";
import { DEFAULT_FILE_NAME, FileName, liveName } from "./file-name.js";
import { PROGRESS_TAG, PROGRESS_TEMPLATE } from "./progress.js";

export const LIVE_CAPTURE_NAME = "capture.mkv";

/** How a live stream is recorded (`VideoDownloadArgs.live`). */
export type LiveOptions = {
  segmentSeconds?: number;
  /** `--live-from-start`: the stream's start, as far back as the site keeps it. */
  fromStart?: boolean;
  /** `--wait-for-video min-max` (seconds): the stream has not started. */
  wait?: { min: number; max: number };
  /** Most recorded content in seconds; undefined records until the stream ends or a stop. */
  maxSeconds?: number;
};

/**
 * What ended a recording: the stream itself (`ended`), a finish asked for (`finish`), the length cap (`cap`),
 * the idle watchdog (`idle`), a failure of the tool (`error`), the site refusing further requests (`blocked`).
 * The worker adds its own reasons for a finish: a signal to the worker itself, such as a logout (`stopped`), and
 * a disk that is almost full (`disk`). `runVideoDownload` never gives those two. A recording whose worker died
 * and that a later command finished from what was on disk is `interrupted`.
 */
export type LiveEnd = "ended" | "finish" | "cap" | "idle" | "error" | "blocked" | "stopped" | "disk" | "interrupted";

/** A wait for a stream that never started, given up after `waitedMs`. */
export class StreamNotStartedError extends Error {
  constructor(waitedMs: number) {
    const hours = waitedMs / 3_600_000;
    const span =
      hours >= 1
        ? `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}`
        : `${Math.max(1, Math.round(waitedMs / 60_000))} minute${Math.round(waitedMs / 60_000) === 1 ? "" : "s"}`;
    super(`The stream didn't start within ${span}.`);
    this.name = "StreamNotStartedError";
  }
}

export type LiveResult = {
  endedBy: LiveEnd;
  /** Files a tool that did not finish left behind and that hold the recording (`.part`), existing ones only. */
  leftovers: string[];
  /** Recorded content in seconds, as last measured. */
  seconds?: number;
  /** Recorded bytes, as last measured. */
  bytes?: number;
};

const two = (n: number) => String(n).padStart(2, "0");

export function liveTimestamp(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}.${two(date.getMinutes())}.${two(date.getSeconds())}`;
}

/**
 * `Title (id) 2026-12-20 05.02.07`, so two recordings of one stream never share a name. To the second, not the
 * minute: a recording stopped and started again within a minute would otherwise write over the first one's
 * `.part`. Local time, as the person reads the clock. The title is cut shorter than a video's to make room.
 * `fulltitle` first: recording from now, yt-dlp adds the date and minute to `title` (`… 2026-12-20 07:05`), which
 * would put two times in the name; `title` where a site gives no `fulltitle`. With a Video: File Name template the
 * name is that template's (`liveName`), and the start time still comes last.
 */
export function liveTemplateIn(folder: string, startedAt: Date, fileName: FileName = DEFAULT_FILE_NAME): string {
  return path.join(folder.replace(/%/g, "%%"), liveName(fileName, liveTimestamp(startedAt)));
}

/**
 * YouTube's refusal of a stream that has not started (`This live event will begin in 3 hours.`) or of a premiere
 * (`Premieres in 10 hours`, `Premiere will begin shortly`). yt-dlp fails on it, since there is nothing to download
 * yet, unless it is asked to wait or to answer without formats.
 *
 * Only as yt-dlp's own line, `ERROR: [extractor] id: ` followed by YouTube's words: the same words in a title or a
 * path within some other failure would otherwise start a wait for a stream nobody asked to record.
 */
export function isUpcomingStreamError(message: string): boolean {
  return /^ERROR: \[[^\]\s]+\] [^\s:]+: (?:This )?(?:live event will begin|Premieres? in|Premiere will begin)\b/im.test(
    message,
  );
}

/**
 * The progress line of a recording: today's fields first (so `parseYtdlpLine` still reads it), then what a
 * from-start recording, which yt-dlp fetches in fragments far faster than real time, is measured by: the
 * fragments finished, how many are on offer, a fragment's length (YouTube says it), which stream of several
 * this is, and the stream's bitrate in kbit/s.
 */
export const LIVE_PROGRESS_TEMPLATE =
  PROGRESS_TEMPLATE +
  ":" +
  [
    "%(progress.fragment_index)s",
    "%(progress.fragment_count)s",
    "%(info.target_duration)s",
    "%(progress.progress_idx)s",
    "%(info.tbr)s",
  ].join(":");

function num(value: string | undefined): number | undefined {
  if (value === undefined || value === "NA" || value === "None" || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

const UNIT_BYTES: Record<string, number> = {
  B: 1,
  // ffmpeg's `kB` has always been 1024 bytes; newer builds say so with `KiB`.
  kB: 1024,
  KiB: 1024,
  MB: 1024 * 1024,
  MiB: 1024 * 1024,
  GB: 1024 * 1024 * 1024,
  GiB: 1024 * 1024 * 1024,
};
const SIZE_RE = /(?:^|\s|L)size=\s*(N\/A|[\d.]+\s*(?:[KMG]iB|[kMG]B|B))/;
const TIME_RE = /(?:^|\s)time=\s*(N\/A|-?\d+:\d{2}:\d{2}(?:\.\d+)?)/;
const BITRATE_RE = /(?:^|\s)bitrate=\s*(N\/A|[\d.]+\s*kbits\/s)/;

/**
 * ffmpeg's statistics line (`frame=… size=  512KiB time=00:00:40.03 bitrate= 104.8kbits/s speed=1.58x`), which
 * is all a from-now recording prints while it runs. `time` is the recorded content's clock, not the wall's.
 * `bitrate` is in bits per second. Undefined for any other line; a value ffmpeg gives as `N/A` is left out.
 */
export function parseFfmpegStats(line: string): { bytes?: number; seconds?: number; bitrate?: number } | undefined {
  const size = SIZE_RE.exec(line);
  const time = TIME_RE.exec(line);
  if (!size && !time) return undefined;
  const stats: { bytes?: number; seconds?: number; bitrate?: number } = {};
  if (size && size[1] !== "N/A") {
    const [, value, unit] = /^([\d.]+)\s*(\S+)$/.exec(size[1]) ?? [];
    const bytes = Number(value) * (UNIT_BYTES[unit] ?? NaN);
    if (Number.isFinite(bytes)) stats.bytes = Math.round(bytes);
  }
  if (time && time[1] !== "N/A") {
    const negative = time[1].startsWith("-");
    const [h, m, s] = time[1].replace("-", "").split(":").map(Number);
    const seconds = h * 3600 + m * 60 + s;
    if (Number.isFinite(seconds)) stats.seconds = negative ? 0 : Math.round(seconds * 100) / 100;
  }
  const bitrate = BITRATE_RE.exec(line);
  if (bitrate && bitrate[1] !== "N/A") {
    const kbits = Number.parseFloat(bitrate[1]);
    if (Number.isFinite(kbits)) stats.bitrate = Math.round(kbits * 1000);
  }
  return stats;
}

/** A line of ffmpeg's statistics (`frame=… size=… time=… bitrate=… speed=…`). */
const STATS_RE = /(?:^|\s)(?:frame|size|time|bitrate|speed)=/;
/**
 * ffmpeg's own report of what it opened and how: `Input #0, hls, from '<stream>'`, `Output #0`, `Stream #0:0`,
 * `Stream mapping:`, `Press [q] …`, and every line of a demuxer or protocol (`[hls @ 0x…] Opening '<stream>' …`).
 * The stream's address in them carries the person's IP address and a signature.
 */
const CHATTER_RE =
  /^(?:(?:Input|Output) #\d|Stream #\d|Stream mapping:|Press \[q\]|Opening '|Duration:|Metadata:|Program \d|\[[\w:./-]+ @ (?:0x)?[0-9a-f]+\])/i;
const URL_RE = /\b[a-z][a-z\d+.-]*:\/\/[^\s'"<>]+/gi;

/** A link cut down to where it points: its path and query (`…/ip/1.2.3.4/sig/…`) say who asked, not what failed. */
function withoutAddresses(line: string): string {
  return line.replace(URL_RE, (url) => {
    try {
      const { protocol, host } = new URL(url);
      return host ? `${protocol}//${host}/…` : "…";
    } catch {
      return "…";
    }
  });
}

/**
 * What a recording's tool said about why it failed, fit to show and to keep: its `ERROR:` lines, and without one
 * whatever is left once ffmpeg's statistics and chatter are gone; links are cut to their host. ffmpeg ends its
 * statistics with a carriage return, so lines are split on that too. Undefined when nothing is left.
 */
export function liveToolError(text: string | undefined): string | undefined {
  const lines = (text ?? "")
    .split(/\r\n|\r|\n/)
    // ffmpeg's details of an input or output (`  Stream #0:0: Video …`, `    variant_bitrate : …`) are indented;
    // the tools' own messages are not.
    .filter((line) => line.trim() !== "" && !/^\s/.test(line))
    .map((line) => line.trim());
  const errors = lines.filter((line) => /^ERROR:/i.test(line));
  const said = errors.length > 0 ? errors : lines.filter((line) => !STATS_RE.test(line) && !CHATTER_RE.test(line));
  return said.length > 0 ? said.map(withoutAddresses).join("\n") : undefined;
}

/** One stream's progress in a recording's progress line (see `LIVE_PROGRESS_TEMPLATE`). */
export type FragmentProgress = {
  /** Which stream of the ones fetched side by side (video 0, audio 1); 0 when there is one. */
  stream: number;
  bytes?: number;
  /** Fragments finished. */
  fragments?: number;
  /** One fragment's length in seconds, when the site says. */
  fragmentSeconds?: number;
  /** The stream's bitrate in kbit/s, when known. */
  tbr?: number;
};

/**
 * Read a recording's progress line; undefined for anything else, today's shorter line included. When yt-dlp
 * fetches two streams side by side (a from-start recording's video and audio), it puts each one's line number
 * before its progress (`2: …`, `BreaklineStatusPrinter`), which tells the stream when the line doesn't.
 */
export function parseLiveProgress(raw: string): FragmentProgress | undefined {
  const [, lineNumber, line] = /^(?:(\d+): )?(.*)$/.exec(raw.trim()) ?? [];
  if (!line?.startsWith(PROGRESS_TAG)) return undefined;
  const fields = line.slice(PROGRESS_TAG.length).split(":");
  if (fields.length < 10) return undefined;
  const [downloaded, , , , , fragments, , fragmentSeconds, stream, tbr] = fields;
  return {
    stream: num(stream) ?? (lineNumber ? Number(lineNumber) - 1 : 0),
    bytes: num(downloaded),
    fragments: num(fragments),
    fragmentSeconds: num(fragmentSeconds),
    tbr: num(tbr),
  };
}

const WAIT_RE = /^\[wait\] Waiting for (\d+):(\d{2}):(\d{2})\b/;

/**
 * yt-dlp's lines while it waits for a stream that hasn't started (`--wait-for-video`; read from its source,
 * `YoutubeDL._wait_for_video`): `[wait] Waiting for 00:05:00 - …` starts a wait (`startsAt`: when it will
 * look again, epoch ms), `[wait] Remaining time until next attempt: …` counts down each second, and
 * `[wait] Wait period ended; Re-extracting data` ends it. With `--wait-for-video min-max` a wait lasts at most
 * `max` seconds, so `startsAt` is the next look, which is the scheduled start only when that is nearer.
 */
export function parseWaitLine(
  raw: string,
  now = Date.now(),
): { kind: "wait"; startsAt: number } | { kind: "tick" } | { kind: "ended" } | undefined {
  const line = raw.trim();
  if (!line.startsWith("[wait]")) return undefined;
  const wait = WAIT_RE.exec(line);
  if (wait) {
    const seconds = Number(wait[1]) * 3600 + Number(wait[2]) * 60 + Number(wait[3]);
    return { kind: "wait", startsAt: now + seconds * 1000 };
  }
  if (line.startsWith("[wait] Remaining time")) return { kind: "tick" };
  return { kind: "ended" };
}

/**
 * How much has been recorded. A from-now recording, and any yt-dlp leaves to ffmpeg (Twitch from the start),
 * has ffmpeg's statistics, whose `time` is the content's own clock. A YouTube from-start recording is fetched
 * in fragments by yt-dlp itself, far faster than real time, so no clock on the wall would hold a length cap:
 * its content is the finished fragments times a fragment's length, or, where the site gives no length, the
 * bytes over the stream's bitrate. The longest stream counts, since that is how long the merged file plays.
 */
export class RecordingMeter {
  private ffmpegStats: { bytes?: number; seconds?: number; bitrate?: number } = {};
  // Per stream, the most seen: recorded content only grows, and yt-dlp's last line for a stream (once it is
  // finished) carries its size but no fragment count, from which the fallback would measure less.
  private streams = new Map<number, { bytes?: number; seconds?: number }>();

  ffmpeg(stats: { bytes?: number; seconds?: number; bitrate?: number }): void {
    this.ffmpegStats = {
      bytes: stats.bytes ?? this.ffmpegStats.bytes,
      seconds: stats.seconds ?? this.ffmpegStats.seconds,
      bitrate: stats.bitrate ?? this.ffmpegStats.bitrate,
    };
  }

  fragments(p: FragmentProgress): void {
    const content =
      p.fragments !== undefined && p.fragmentSeconds
        ? p.fragments * p.fragmentSeconds
        : p.bytes !== undefined && p.tbr
          ? (p.bytes * 8) / (p.tbr * 1000)
          : undefined;
    const before = this.streams.get(p.stream);
    const most = (a?: number, b?: number) => (a === undefined ? b : b === undefined ? a : Math.max(a, b));
    this.streams.set(p.stream, { bytes: most(before?.bytes, p.bytes), seconds: most(before?.seconds, content) });
  }

  reading(): { bytes?: number; seconds?: number; bitrate?: number } {
    if (this.streams.size === 0) return { ...this.ffmpegStats };
    let bytes: number | undefined;
    let seconds: number | undefined;
    for (const s of this.streams.values()) {
      if (s.bytes !== undefined) bytes = (bytes ?? 0) + s.bytes;
      if (s.seconds !== undefined) seconds = Math.max(seconds ?? 0, s.seconds);
    }
    // ffmpeg's clock, where a stream also went through it, is the content's own.
    if (this.ffmpegStats.seconds !== undefined) seconds = Math.max(seconds ?? 0, this.ffmpegStats.seconds);
    const bitrate = bytes !== undefined && seconds ? Math.round((bytes * 8) / seconds) : undefined;
    return { bytes, seconds, bitrate };
  }
}

/**
 * Every file that may hold a recording being written to `destinations`, whether it exists yet or not: each
 * stream's `.part`, and the stream under its own name (a from-now recording yt-dlp has closed, or a from-start
 * stream it finished but has not merged yet). What a crashed worker's job is finished from.
 */
export function recordingFiles(destinations: string[]): string[] {
  return [...new Set(destinations.flatMap((destination) => [`${destination}.part`, destination]))];
}

/**
 * The files that hold a recording yt-dlp did not finish: each stream's `.part`, and a stream it finished but
 * never merged (`….f137.mp4`). Existing ones only, never the finished file itself.
 */
export function liveLeftovers(destinations: string[], finished: string): string[] {
  const found: string[] = [];
  for (const destination of destinations) {
    for (const file of [`${destination}.part`, destination]) {
      if (file === finished || found.includes(file)) continue;
      try {
        if (fs.statSync(file).isFile()) found.push(file);
      } catch {
        /* not there */
      }
    }
  }
  return found;
}
