import fs from "node:fs";
import path from "node:path";
import type { Video } from "../types.js";
import { audioLanguages, withAudioLanguage } from "./audio-language.js";
import { formatClock, plural } from "./format.js";
import { LOCAL_TRANSCRIPT_MAX_HOURS } from "./limit-constants.js";
import { PROGRESS_TEMPLATE, YtdlpEvent, parseYtdlpLine } from "./progress.js";
import { AbortError, OnSpawn, errorSummary, needsLogin, runWithWatchdog } from "./run.js";
import { SITE_BLOCK_MESSAGE, isSiteBlock } from "./site-block.js";
import { ytdlpTarget } from "./url.js";
import { ytDlpLead } from "./ytdlp.js";

// A transcript for a video without any captions, made on this Mac: the smallest audio track in the video's own
// language is downloaded with yt-dlp, made into mono 16 kHz AAC with ffmpeg, and transcribed by the third-party tool
// desertant (`desertant voz`), which runs on Apple Silicon only. Only the Download form's Transcript asks for it, and
// only when the person turned it on (see `TranscriptJobSpec.local`). No Raycast here: the worker runs it.

/** The tool's executable name, as `resolveBinary` looks for it. */
export const DESERTANT = "desertant";
/** How the person installs it: a third-party Homebrew tap, never installed by the extension. */
export const DESERTANT_INSTALL_COMMAND = "brew install desert-ant-labs/tap/desertant";
/** The first line of a transcript made this way, before an empty line and the text. */
export const LOCAL_TRANSCRIPT_NOTE =
  "[Transcribed on this Mac from the audio, in the language spoken. Not from captions.]";
/** The history row's format for such a transcript. */
export const LOCAL_TRANSCRIPT_FORMAT = "Plain text · transcribed locally";
export const LOCAL_PREFERENCE = "Transcript: Transcribe Locally Without Captions";
export const LONGEST_PREFERENCE = "Transcript: Longest Video Transcribed Locally";
export const NO_SPEECH_MESSAGE = "No speech was found in this video.";

/** The tool exists for macOS on Apple Silicon only (it has no Intel Mac build; Windows and Linux are not supported here). */
export function localTranscriptPlatform(platform: string = process.platform, arch: string = process.arch): boolean {
  return platform === "darwin" && arch === "arm64";
}

/**
 * The `Transcript: Longest Video Transcribed Locally` preference in seconds: hours, or undefined for No Limit.
 * Anything it can't read keeps the default, so the cap is never lost by accident. Not lifted by Disable Download
 * Limits: it has its own No Limit.
 */
export function localMaxSeconds(pref: unknown): number | undefined {
  if (pref === "none") return undefined;
  const hours = typeof pref === "string" && /^\d+$/.test(pref) ? Number(pref) : NaN;
  return (Number.isSafeInteger(hours) && hours > 0 ? hours : LOCAL_TRANSCRIPT_MAX_HOURS) * 3600;
}

/** `4 hours`, or a clock time for a length that is no whole number of hours. */
function lengthText(seconds: number): string {
  return seconds % 3600 === 0 ? plural(seconds / 3600, "hour") : formatClock(seconds);
}

/**
 * Why a video may not be transcribed this way under the cap, as the end of a sentence ("…, and <reason>"); undefined
 * when it may. A video whose length is unknown is refused while a cap is set: it could be any length.
 */
export function localCapReason(
  duration: number | null | undefined,
  maxSeconds: number | undefined,
): string | undefined {
  if (maxSeconds === undefined) return undefined;
  if (typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0) {
    return `its length is unknown, so it isn't transcribed on this Mac while ${LONGEST_PREFERENCE} is set`;
  }
  if (duration <= maxSeconds) return undefined;
  return `at ${formatClock(duration)} it is longer than ${lengthText(maxSeconds)}, the most set under ${LONGEST_PREFERENCE}`;
}

/**
 * True when the metadata lists a caption track of any kind. A live chat's replay (`live_chat`, which a past stream
 * lists among its subtitles) is no caption track. The form and the worker judge "no captions" by this one test.
 */
export function hasCaptions(video: Pick<Video, "subtitles" | "automatic_captions">): boolean {
  const tracks = (list: Record<string, unknown> | null | undefined) =>
    Object.keys(list ?? {}).filter((lang) => lang !== "live_chat").length;
  return tracks(video.subtitles) + tracks(video.automatic_captions) > 0;
}

/** Which step a local transcript failed at: words and the outcome's title follow from it. */
export type LocalStep = "cap" | "tool" | "model" | "audio" | "convert" | "transcribe" | "speech";

/** A local transcript that could not be made, with the step it ended at (see `JobError.step`). */
export class LocalTranscriptError extends Error {
  constructor(
    message: string,
    readonly step: LocalStep,
  ) {
    super(message);
    this.name = "LocalTranscriptError";
  }
}

/** The title of a local transcript's failure: an answer about the video, a failed download, or the tool failing. */
export function localFailureTitle(step: LocalStep | undefined): string {
  if (step === "audio") return "Download Failed";
  if (step === "model" || step === "convert" || step === "transcribe") return "Transcription Failed";
  return "Transcript Unavailable";
}

export function toolMissingMessage(): string {
  return `This video has no captions, and desertant, which would transcribe it on this Mac, is not installed. Install it with: ${DESERTANT_INSTALL_COMMAND}`;
}

/** The words of a cap refusal: a whole sentence. */
export function capMessage(reason: string): string {
  return `This video has no captions, and ${reason}.`;
}

/**
 * The format to ask for: the best audio-only stream as `LOCAL_AUDIO_SORT` ranks them (its language first, then the
 * smallest), limited to the original soundtrack by name where the video has several and the site says which one is
 * the original (nothing that could be in another language behind it). Several soundtracks, none ranked as the original
 * and none in the video's language: the sort's ranking decides, which may be a dub. A video with one soundtrack takes
 * its smallest audio-only stream, or the smallest file with sound where the site has no audio-only one.
 */
export function localAudioFormat(video: Pick<Video, "formats" | "language">): string {
  const original = audioLanguages(video as Video).find((track) => track.original);
  return original ? withAudioLanguage("bestaudio", original.code) : "bestaudio/best";
}

/**
 * `--format-sort` for that format: the extractor's language preference first (the original over a dub or an audio
 * description), then the lowest audio bitrate, size and resolution. Speech needs no more.
 */
export const LOCAL_AUDIO_SORT = "lang,+abr,+size,+res";

/** yt-dlp's exit when `--max-downloads` ended the run: it saved the one file asked for. */
const MAX_DOWNLOADS_EXIT = 101;

/**
 * yt-dlp arguments for the audio: one file of one video, into `outputTemplate`, with the caption path's settings.
 * `infoFile`: the details the caption path just read, saved as yt-dlp's info JSON, so the audio run asks the site for
 * the audio only (`--load-info-json`) instead of reading the page again; without it, the link. yt-dlp's configuration
 * file is always ignored here, whatever Advanced: Use yt-dlp Config File says: a `--download-archive` in it would
 * record the video (and a later real download would skip it), and a temporary path would put parts outside the job.
 */
export function buildLocalAudioArgs(o: {
  url: string;
  infoFile?: string;
  playlistIndex?: number | null;
  format: string;
  outputTemplate: string;
  ffmpegPath: string;
  denoPath?: string;
  forceIpv4?: boolean;
  cookiesFromBrowser?: string;
}): string[] {
  return [
    ...ytDlpLead(false),
    "--no-playlist",
    "--playlist-items",
    String(o.playlistIndex && Number.isSafeInteger(o.playlistIndex) && o.playlistIndex > 0 ? o.playlistIndex : 1),
    // One audio download, whatever the link turns out to be.
    "--max-downloads",
    "1",
    "--match-filter",
    "!is_live",
    "--format",
    o.format,
    "--format-sort",
    LOCAL_AUDIO_SORT,
    "--ffmpeg-location",
    o.ffmpegPath,
    ...(o.denoPath ? ["--js-runtimes", `deno:${o.denoPath}`] : []),
    ...(o.forceIpv4 ? ["--force-ipv4"] : []),
    ...(o.cookiesFromBrowser ? ["--cookies-from-browser", o.cookiesFromBrowser] : []),
    "--no-quiet",
    "--progress",
    "--newline",
    "--progress-template",
    PROGRESS_TEMPLATE,
    "-o",
    o.outputTemplate,
    ...(o.infoFile ? ["--load-info-json", o.infoFile] : [ytdlpTarget(o.url, o.cookiesFromBrowser)]),
  ];
}

/**
 * The caption path's details as an info JSON for `--load-info-json`, or undefined when they are not a whole yt-dlp
 * dump of one video (no extractor, no formats): then the link is read again.
 */
export function infoJsonOf(video: Video): string | undefined {
  const info = video as Video & { extractor?: unknown; _type?: unknown };
  if (typeof info.extractor !== "string" || !Array.isArray(video.formats) || video.formats.length === 0)
    return undefined;
  if (info._type !== undefined && info._type !== "video") return undefined;
  return JSON.stringify(video);
}

/**
 * ffmpeg arguments that make the downloaded audio what desertant reads well: its first audio stream, mono, 16 kHz,
 * AAC in an `.m4a` (it can't read WebM), with 2 s of silence after it (a last word is not cut off). Progress goes to
 * stdout, so the idle watchdog sees it working.
 */
export function buildConvertArgs(input: string, output: string): string[] {
  return [
    "-nostdin",
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-i",
    input,
    "-map",
    "0:a:0",
    "-vn",
    "-sn",
    "-dn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-af",
    "apad=pad_dur=2",
    "-c:a",
    "aac",
    "-b:a",
    "48k",
    "-progress",
    "pipe:1",
    "-nostats",
    output,
  ];
}

/** desertant's arguments: the speech model, no output but the text, one sentence per line. */
export function buildDesertantArgs(file: string): string[] {
  return ["voz", "--quiet", "--format", "txt", file];
}

/** Whether `desertant info voz --json` says its speech model is downloaded; undefined when it can't be told. */
export function parseModelInfo(stdout: string): boolean | undefined {
  try {
    const info: unknown = JSON.parse(stdout);
    const downloaded = (info as { downloaded?: unknown })?.downloaded;
    return typeof downloaded === "boolean" ? downloaded : undefined;
  } catch {
    return undefined;
  }
}

/** How long the speech model's download (`desertant pull voz`) may take: about 700 MB, over a slow connection too. */
export const MODEL_PULL_MS = 90 * 60_000;

/** The tool's own command that downloads its speech model to its cache (nothing when it is there). */
export function buildPullArgs(): string[] {
  return ["pull", "voz", "--no-color"];
}

/** The least time desertant is given, the model loaded. */
export const TRANSCRIBE_BASE_MS = 10 * 60_000;
/** What a first run adds: the model is about 700 MB, downloaded once. */
export const MODEL_DOWNLOAD_MS = 60 * 60_000;

/**
 * How long desertant may run before it is ended: it prints nothing while it works, so it gets this wall-clock limit
 * instead of the idle watchdog. Ten minutes, a tenth of the audio's length (the trial took 7 s for 65 minutes), and an
 * hour more when the model is not known to be downloaded.
 */
export function transcribeLimitMs(seconds: number | undefined, modelReady: boolean | undefined): number {
  const audio = typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? (seconds * 1000) / 10 : 0;
  return TRANSCRIBE_BASE_MS + Math.round(audio) + (modelReady === true ? 0 : MODEL_DOWNLOAD_MS);
}

/** The saved file's text: the note, an empty line, and the tool's sentences one per line. Undefined when it gave none. */
export function localTranscriptText(stdout: string): string | undefined {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return undefined;
  return `${LOCAL_TRANSCRIPT_NOTE}\n\n${lines.join("\n")}\n`;
}

/** The last line a tool wrote to stderr, without any path in it (`/Users/…/audio.m4a` → `the audio`). */
export function withoutPaths(text: string, known: string[] = []): string {
  let out = text;
  for (const file of [...known].sort((a, b) => b.length - a.length)) if (file) out = out.split(file).join("the audio");
  // Any other path: a token that starts with `/`, `~/` or `./` (not the slash inside a word such as and/or, nor a
  // web address's).
  return out
    .replace(/(?<![\w/:])(?:~|\.{1,2})?\/[^\s'"`]+/g, "the audio")
    .replace(/\s+/g, " ")
    .trim();
}

function lastLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .at(-1) ?? ""
  );
}

/** True when desertant said the audio holds no speech (exit 1, `Error: no speech found in <file>`). */
export function isNoSpeech(stderr: string): boolean {
  return /no speech found/i.test(stderr);
}

/** desertant failing for another reason: its last stderr line, without paths. */
export function desertantFailure(stderr: string, known: string[] = []): string {
  const line = withoutPaths(lastLine(stderr).replace(/^error:\s*/i, ""), known);
  return line ? `desertant couldn't transcribe the audio: ${line}` : "desertant couldn't transcribe the audio.";
}

/**
 * Why the audio could not be downloaded. A site that refuses has the usual words (which start a YouTube cooldown);
 * nothing here suggests a login or cookies.
 */
export function audioFailureMessage(stderr: string): string {
  if (isSiteBlock(stderr)) return SITE_BLOCK_MESSAGE;
  if (needsLogin(stderr)) return "Couldn't download the audio to transcribe: the site wants a login for this video.";
  const said = errorSummary(stderr, 300, { loginHint: "" }).trim();
  return `Couldn't download the audio to transcribe${said ? `: ${said}` : "."}`;
}

/** The steps a local transcript goes through, in order (`model` only when the speech model is not there). */
export type LocalStage = "model" | "audio" | "convert" | "transcribe";

/** What the job says it is doing, step by step (`DownloadSession.working`). */
export function localStageText(stage: LocalStage, modelReady?: boolean): string {
  if (stage === "model") return "No captions: downloading desertant's speech model first (about 700 MB, once)";
  if (stage === "audio") return "No captions: downloading the audio to transcribe it on this Mac";
  if (stage === "convert") return "Preparing the audio for transcription";
  if (modelReady === false) return "Downloading desertant's speech model (about 700 MB, once), then transcribing";
  if (modelReady === undefined) return "Transcribing on this Mac (a first run also downloads a 700 MB speech model)";
  return "Transcribing on this Mac";
}

/** The tools a local transcript runs, with the caption path's settings. */
export type LocalTools = {
  ytdlPath: string;
  ffmpegPath: string;
  /** Deno for YouTube, as the caption path resolved it; undefined where none is needed. */
  denoPath?: string;
  forceIpv4: boolean;
  idleMs: number;
  desertantPath: string;
};

export type LocalRun = {
  url: string;
  /** The metadata the caption path fetched: duration, language, formats, the playlist entry. */
  video: Video;
  /** A folder of its own inside the job folder; removed whatever happens. */
  workDir: string;
  /** The cap in seconds (undefined: No Limit). */
  maxSeconds?: number;
  cookiesFromBrowser?: string;
  signal: AbortSignal;
  onSpawn: OnSpawn;
  /** A step began (`localStageText`); `modelReady` with `transcribe`. */
  onStage?: (stage: LocalStage, modelReady?: boolean) => void;
  /** yt-dlp's progress while the audio downloads. */
  onAudioEvent?: (event: YtdlpEvent) => void;
  /**
   * The files to remove should the worker die: yt-dlp's destinations (their `.part`, `.ytdl` and fragments go too)
   * and the other files by name. Called with empty lists once the folder is gone.
   */
  onFiles?: (destinations: string[], extras: string[]) => void;
  /** desertant's wall-clock limit, for tests; `transcribeLimitMs` otherwise. */
  transcribeLimitMs?: number;
  /** The speech model download's wall-clock limit, for tests; `MODEL_PULL_MS` otherwise. */
  pullLimitMs?: number;
};

const DESTINATION_RE = /^\[download\] Destination:\s*(.+)$/;
const OUT_TIME_RE = /^out_time_(?:us|ms)=(\d+)$/;

const inside = (folder: string, file: string) => path.dirname(path.resolve(file)) === path.resolve(folder);

/** The audio file yt-dlp left in the folder: the largest finished one named `audio.*`. */
function findAudio(folder: string): string | undefined {
  let best: { file: string; size: number } | undefined;
  for (const name of fs.readdirSync(folder)) {
    if (!name.startsWith("audio.") || /\.(?:part|ytdl|temp)$|\.part-Frag/.test(name)) continue;
    const file = path.join(folder, name);
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (stat?.isFile() && stat.size > 0 && (!best || stat.size > best.size)) best = { file, size: stat.size };
  }
  return best?.file;
}

/** Ask desertant whether its speech model is downloaded (`info voz --json`); undefined when it doesn't say. */
export async function desertantModelReady(
  desertantPath: string,
  o: { signal?: AbortSignal; onSpawn?: OnSpawn; timeoutMs?: number } = {},
): Promise<boolean | undefined> {
  try {
    const { code, stdout } = await runWithWatchdog(desertantPath, ["info", "voz", "--json"], {
      idleMs: o.timeoutMs ?? 15_000,
      abortSignal: o.signal,
      onSpawn: o.onSpawn,
    });
    return code === 0 ? parseModelInfo(stdout) : undefined;
  } catch (error) {
    if (error instanceof AbortError) throw error;
    return undefined;
  }
}

/** desertant's version line (`1.0.9 (desert-ant-core 7.0.3)`), or undefined when it doesn't answer. */
export async function desertantVersion(desertantPath: string, timeoutMs = 10_000): Promise<string | undefined> {
  try {
    const { code, stdout } = await runWithWatchdog(desertantPath, ["--version"], { idleMs: timeoutMs });
    const line = lastLine(stdout);
    return code === 0 && line ? line : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Run desertant under a wall-clock limit (it prints little or nothing while it works): a run past `limitMs` is ended
 * and rejects with a `LocalTranscriptError` of `step`; a stop rejects with `AbortError`.
 */
async function runTimed(
  binary: string,
  args: string[],
  o: { limitMs: number; signal: AbortSignal; onSpawn: OnSpawn; cwd?: string; step: LocalStep; tooLong: string },
) {
  const clock = new AbortController();
  const timer = setTimeout(() => clock.abort(), o.limitMs);
  try {
    return await runWithWatchdog(binary, args, {
      // The clock above is the limit; the idle watchdog only a backstop.
      idleMs: o.limitMs,
      idleKillMessage: o.tooLong,
      abortSignal: AbortSignal.any([o.signal, clock.signal]),
      onSpawn: o.onSpawn,
      cwd: o.cwd,
    });
  } catch (error) {
    if (error instanceof AbortError && !o.signal.aborted && clock.signal.aborted) {
      throw new LocalTranscriptError(o.tooLong, o.step);
    }
    if (!(error instanceof AbortError) && error instanceof Error && error.message === o.tooLong) {
      throw new LocalTranscriptError(o.tooLong, o.step);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000));

/**
 * Make the transcript: the cap and the tool are checked, and the speech model downloaded when it is not there yet,
 * before anything is asked of the site; then the audio is downloaded, converted and transcribed in `workDir`, which is
 * removed afterwards whatever happened. Resolves with the file's text (`localTranscriptText`); rejects with
 * `LocalTranscriptError`, `AbortError` on a stop, or a tool's error.
 */
export async function transcribeLocally(tools: LocalTools, o: LocalRun): Promise<string> {
  const cap = localCapReason(o.video.duration, o.maxSeconds);
  if (cap) throw new LocalTranscriptError(capMessage(cap), "cap");
  if (!fs.existsSync(tools.desertantPath)) throw new LocalTranscriptError(toolMissingMessage(), "tool");
  if (o.signal.aborted) throw new AbortError();

  // 0. The speech model, before the site is asked for anything: a first run's 700 MB must not run the audio download
  // into the transcription's time limit. Its state unknown, the run goes on, with time for the model as before.
  let modelReady = await desertantModelReady(tools.desertantPath, { signal: o.signal, onSpawn: o.onSpawn });
  if (modelReady === false) {
    o.onStage?.("model");
    const limitMs = o.pullLimitMs ?? MODEL_PULL_MS;
    const pull = await runTimed(tools.desertantPath, buildPullArgs(), {
      limitMs,
      signal: o.signal,
      onSpawn: o.onSpawn,
      step: "model",
      tooLong: `desertant's speech model didn't download within ${minutes(limitMs)} minutes, so it was stopped. Nothing was downloaded from the site.`,
    });
    if (pull.code !== 0) {
      const said = withoutPaths(lastLine(pull.stderr || pull.stdout).replace(/^error:\s*/i, ""));
      throw new LocalTranscriptError(
        `desertant couldn't download its speech model${said ? `: ${said.replace(/\.$/, "")}.` : "."} Nothing was downloaded from the site.`,
        "model",
      );
    }
    modelReady = true;
  }

  const { workDir } = o;
  fs.mkdirSync(workDir, { recursive: true, mode: 0o700 });
  const destinations: string[] = [];
  const speech = path.join(workDir, "speech.m4a");
  const infoFile = path.join(workDir, "info.json");
  const extras = () => [...destinations, speech, infoFile];
  try {
    o.onFiles?.([], extras());
    // 1. The audio: one download from the site, of the details the caption path just read when they are whole.
    const info = infoJsonOf(o.video);
    if (info) fs.writeFileSync(infoFile, info, { mode: 0o600 });
    o.onStage?.("audio");
    const download = await runWithWatchdog(
      tools.ytdlPath,
      buildLocalAudioArgs({
        url: o.url,
        infoFile: info ? infoFile : undefined,
        playlistIndex: o.video.playlist_index,
        format: localAudioFormat(o.video),
        outputTemplate: path.join(workDir, "audio.%(ext)s"),
        ffmpegPath: tools.ffmpegPath,
        denoPath: tools.denoPath,
        forceIpv4: tools.forceIpv4,
        cookiesFromBrowser: o.cookiesFromBrowser,
      }),
      {
        idleMs: tools.idleMs,
        abortSignal: o.signal,
        onSpawn: o.onSpawn,
        onStdoutLine: (line) => {
          const destination = DESTINATION_RE.exec(line.trim())?.[1];
          if (destination && inside(workDir, destination) && !destinations.includes(destination)) {
            destinations.push(destination);
            o.onFiles?.([...destinations], extras());
          }
          const event = parseYtdlpLine(line);
          if (event?.type === "progress") o.onAudioEvent?.(event);
        },
      },
    );
    if (download.code !== 0 && download.code !== MAX_DOWNLOADS_EXIT) {
      throw new LocalTranscriptError(audioFailureMessage(download.stderr || download.stdout), "audio");
    }
    const audio = findAudio(workDir);
    if (!audio) {
      throw new LocalTranscriptError(
        download.stderr.trim() ? audioFailureMessage(download.stderr) : "yt-dlp saved no audio for this video.",
        "audio",
      );
    }

    // 2. Mono 16 kHz AAC with silence after it.
    o.onStage?.("convert");
    let converted = 0;
    const convert = await runWithWatchdog(tools.ffmpegPath, buildConvertArgs(audio, speech), {
      idleMs: tools.idleMs,
      abortSignal: o.signal,
      onSpawn: o.onSpawn,
      onStdoutLine: (line) => {
        const out = OUT_TIME_RE.exec(line.trim());
        if (out) converted = Number(out[1]) / 1_000_000;
      },
    });
    if (convert.code !== 0 || !fs.existsSync(speech)) {
      const said = withoutPaths(lastLine(convert.stderr), [audio, speech]);
      throw new LocalTranscriptError(`ffmpeg couldn't prepare the audio${said ? `: ${said}` : "."}`, "convert");
    }
    // Only the converted file is needed from here on.
    fs.rmSync(audio, { force: true });
    fs.rmSync(infoFile, { force: true });

    // 3. The transcript, on this Mac.
    o.onStage?.("transcribe", modelReady);
    const seconds = o.video.duration > 0 ? o.video.duration : converted;
    const limitMs = o.transcribeLimitMs ?? transcribeLimitMs(seconds, modelReady);
    const result = await runTimed(tools.desertantPath, buildDesertantArgs(speech), {
      limitMs,
      signal: o.signal,
      onSpawn: o.onSpawn,
      cwd: workDir,
      step: "transcribe",
      tooLong: `desertant didn't finish within ${minutes(limitMs)} minutes, so it was ended.`,
    });
    if (result.code !== 0) {
      if (isNoSpeech(result.stderr)) throw new LocalTranscriptError(NO_SPEECH_MESSAGE, "speech");
      throw new LocalTranscriptError(desertantFailure(result.stderr, [speech, workDir]), "transcribe");
    }
    const text = localTranscriptText(result.stdout);
    if (!text) throw new LocalTranscriptError(NO_SPEECH_MESSAGE, "speech");
    return text;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
    o.onFiles?.([], []);
  }
}

/** What the Download form does with a Transcript: captions as always, a transcript made on this Mac, or a refusal. */
export type LocalPlan =
  | { kind: "captions" }
  | { kind: "local"; local: { desertantPath: string; maxSeconds?: number } }
  | { kind: "refuse"; title: string; message: string; install?: boolean };

/**
 * The form's choice for a Transcript. Only with the option on (on a Mac that can, see `localTranscriptOn`) and the
 * link's details in, showing a video without any captions that is not live: then the cap is checked and desertant
 * looked for, before anything is asked of the site. Everything else is today's caption transcript.
 */
export function localTranscriptPlan(o: {
  on: boolean;
  /** This link's probed details; undefined when they are not in. */
  video?: Pick<Video, "duration" | "subtitles" | "automatic_captions" | "live_status">;
  maxSeconds?: number;
  desertantPath: string;
  desertantFound: boolean;
}): LocalPlan {
  const { video } = o;
  if (!o.on || !video) return { kind: "captions" };
  // A stream has no transcript yet (the caption path refuses it).
  const live = ["is_live", "is_upcoming", "post_live"].includes(video.live_status ?? "");
  if (hasCaptions(video) || live) return { kind: "captions" };
  const cap = localCapReason(video.duration, o.maxSeconds);
  if (cap) return { kind: "refuse", title: "Transcript Unavailable", message: capMessage(cap) };
  if (!o.desertantFound) {
    return {
      kind: "refuse",
      title: "desertant Is Not Installed",
      message: `This video has no captions. To transcribe it on this Mac, install desertant: ${DESERTANT_INSTALL_COMMAND}`,
      install: true,
    };
  }
  return { kind: "local", local: { desertantPath: o.desertantPath, maxSeconds: o.maxSeconds } };
}
