import fs from "node:fs";
import path from "node:path";
import type { Video } from "../types.js";
import { audioLanguages, withAudioLanguage } from "./audio-language.js";
import { formatBytes, formatClock, plural } from "./format.js";
import { LOCAL_TRANSCRIPT_MAX_HOURS } from "./limit-constants.js";
import { captionsUnlisted } from "./loom.js";
import { PROGRESS_TEMPLATE, YtdlpEvent, parseYtdlpLine } from "./progress.js";
import { AbortError, OnSpawn, errorSummary, needsLogin, refusesGuest, runWithWatchdog } from "./run.js";
import { SITE_BLOCK_MESSAGE, isSiteBlock } from "./site-block.js";
import { ytdlpTarget } from "./url.js";
import {
  type InstalledSpeech,
  type SpokenLine,
  buildSpeechAudioArgs,
  ensureSpeech,
  hasNvidiaGpu,
  joinSegments,
  transcribeWithWhisper,
} from "./whisper.js";
import { ytDlpLead } from "./ytdlp.js";

// A transcript for a video without any captions, made on this computer: the smallest audio track in the video's own
// language is downloaded with yt-dlp, made into mono 16 kHz audio with ffmpeg, and transcribed: on a Mac with Apple
// Silicon by the third-party tool desertant (`desertant voz`), on Windows by Whisper (see `whisper.ts`). Only when the
// person turned it on (see `TranscriptJobSpec.local`). No Raycast here: the worker runs it.

/** The tool's executable name, as `resolveBinary` looks for it. */
export const DESERTANT = "desertant";
/** How the person installs it: a third-party Homebrew tap, never installed by the extension. */
export const DESERTANT_INSTALL_COMMAND = "brew install desert-ant-labs/tap/desertant";
/** What transcribes on this computer: desertant (Apple Silicon only), or Whisper (64-bit Windows). */
export type LocalEngine = "desertant" | "whisper";

/** Neither has a build for an Intel Mac, and Windows on ARM would run Whisper far too slowly. */
export function localTranscriptEngine(
  platform: string = process.platform,
  arch: string = process.arch,
): LocalEngine | undefined {
  if (platform === "darwin" && arch === "arm64") return "desertant";
  return platform === "win32" && arch === "x64" ? "whisper" : undefined;
}

/** `this Mac`, or `this PC` where Whisper does it. */
export function thisComputer(engine: LocalEngine | undefined = localTranscriptEngine()): string {
  return engine === "whisper" ? "this PC" : "this Mac";
}

/** The first line of a transcript made this way, before an empty line and the text. */
export function localTranscriptNote(engine?: LocalEngine): string {
  return `[Transcribed on ${thisComputer(engine)} from the audio, in the language spoken. Not from captions.]`;
}
/** The history row's format for such a transcript. */
export const LOCAL_TRANSCRIPT_FORMAT = "Plain text · transcribed locally";
export const LOCAL_PREFERENCE = "Transcript: Transcribe Locally Without Captions";
export const LONGEST_PREFERENCE = "Transcript: Longest Video Transcribed Locally";
export const NO_SPEECH_MESSAGE = "No speech was found in this video.";

/** True on a computer that can transcribe (see `localTranscriptEngine`). */
export function localTranscriptPlatform(platform?: string, arch?: string): boolean {
  return localTranscriptEngine(platform, arch) !== undefined;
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
    return `its length is unknown, so it isn't transcribed on ${thisComputer()} while ${LONGEST_PREFERENCE} is set`;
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
 * yt-dlp's configuration file is always ignored here, whatever Advanced: Use yt-dlp Config File says: a `--download-archive` in it would
 * record the video (and a later real download would skip it), and a temporary path would put parts outside the job.
 */
export function buildLocalAudioArgs(o: {
  url: string;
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
    // The link, read afresh: not the details the caption path read (`--load-info-json`). YouTube refuses stream
    // addresses from an earlier read (a real probe: HTTP Error 403 two minutes after the read, the link itself fine),
    // and trying the link after such a failure would be a second request for the same audio.
    ytdlpTarget(o.url, o.cookiesFromBrowser),
  ];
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
export function localTranscriptText(stdout: string, engine: LocalEngine = "desertant"): string | undefined {
  const lines = linesOf(stdout);
  if (lines.length === 0) return undefined;
  return `${localTranscriptNote(engine)}\n\n${lines.join("\n")}\n`;
}

const linesOf = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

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

/** How far a step is: a percentage, or the bytes that arrived. */
export type LocalProgress = { percent?: number; bytes?: { done: number; total: number } };

/** What the job says it is doing, step by step (`DownloadSession.working`). */
export function localStageText(
  stage: LocalStage,
  modelReady?: boolean,
  engine: LocalEngine = "desertant",
  progress: LocalProgress = {},
): string {
  if (stage === "audio") return `No captions: downloading the audio to transcribe it on ${thisComputer(engine)}`;
  if (stage === "convert") return "Preparing the audio for transcription";
  if (engine === "whisper") {
    const { percent, bytes } = progress;
    if (stage === "transcribe") {
      return `Transcribing on ${thisComputer(engine)}${percent === undefined ? "" : ` · ${percent}%`}`;
    }
    return bytes
      ? `Downloading speech recognition, once: ${formatBytes(bytes.done)} of ${formatBytes(bytes.total)}`
      : "Downloading speech recognition first, once";
  }
  if (stage === "model") return "No captions: downloading desertant's speech model first (about 700 MB, once)";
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
  /** desertant, on a Mac. */
  desertantPath?: string;
  /** Whisper's folder (see `speechRoot`), on Windows: what is missing of it is downloaded first. */
  whisperRoot?: string;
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
  /** The browser whose login is used once the site has refused a guest (see `orWithLogin`). */
  loginIfRefused?: string;
  /** The audio is asked for with that login. */
  onLogin?: (cookiesFromBrowser: string) => void;
  signal: AbortSignal;
  onSpawn: OnSpawn;
  /** A step began, or is further along (`localStageText`); `modelReady` with `transcribe`. */
  onStage?: (stage: LocalStage, modelReady?: boolean, progress?: LocalProgress) => void;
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

/** What was said: the saved file's text, with Whisper when and in what language, with desertant only its sentences. */
export type LocalTranscript = {
  text: string;
  segments?: { start: number; text: string }[];
  /** Instead of `segments`, from a tool that gives no times. */
  sentences?: string[];
  language?: string;
};

/** The transcript as a file's text (see `transcribeWithTimes`). */
export async function transcribeLocally(tools: LocalTools, o: LocalRun): Promise<string> {
  return (await transcribeWithTimes(tools, o)).text;
}

/**
 * Make the transcript: the cap and the tool are checked, and the speech model downloaded when it is not there yet,
 * before anything is asked of the site; then the audio is downloaded, converted and transcribed in `workDir`, which is
 * removed afterwards whatever happened. Rejects with `LocalTranscriptError`, `AbortError` on a stop, or a tool's error.
 */
export async function transcribeWithTimes(tools: LocalTools, o: LocalRun): Promise<LocalTranscript> {
  const cap = localCapReason(o.video.duration, o.maxSeconds);
  if (cap) throw new LocalTranscriptError(capMessage(cap), "cap");
  if (tools.whisperRoot) return transcribeOnWindows(tools, tools.whisperRoot, o);
  const desertant = await desertantReady(tools, o);
  const speech = path.join(o.workDir, "speech.m4a");
  return withAudio(tools, o, speech, (audio) => heardByDesertant(tools, desertant, o, audio, speech, o.video.duration));
}

/** What a transcription needs of its run, wherever the audio is from. */
type Hearing = Pick<LocalRun, "workDir" | "signal" | "onSpawn" | "onStage" | "transcribeLimitMs" | "pullLimitMs"> & {
  /** The audio is the person's own file: it stays. */
  keepAudio?: boolean;
  /** Longest passage with one time, in seconds. */
  partSeconds?: number;
};

/**
 * What is said in a file on this computer, which is left as it is. `workDir` is a folder of its own for what is made on
 * the way (on Windows on the drive of `whisperRoot`); the caller removes it.
 */
export async function transcribeFile(
  tools: Pick<LocalTools, "ffmpegPath" | "idleMs" | "desertantPath" | "whisperRoot">,
  file: string,
  o: Omit<Hearing, "keepAudio"> & { seconds?: number },
): Promise<LocalTranscript> {
  if (tools.whisperRoot) {
    const ready = await whisperReady(tools.whisperRoot, o);
    const speech = path.join(o.workDir, "speech.flac");
    return heardByWhisper(tools, tools.whisperRoot, ready, { ...o, keepAudio: true }, file, speech);
  }
  const ready = await desertantReady(tools, o);
  const speech = path.join(o.workDir, "speech.m4a");
  return heardByDesertant(tools, ready, { ...o, keepAudio: true }, file, speech, o.seconds ?? 0);
}

type Desertant = { desertantPath: string; modelReady: boolean | undefined };

async function desertantReady(tools: Pick<LocalTools, "desertantPath">, o: Hearing): Promise<Desertant> {
  const { desertantPath } = tools;
  if (!desertantPath || !fs.existsSync(desertantPath)) throw new LocalTranscriptError(toolMissingMessage(), "tool");
  if (o.signal.aborted) throw new AbortError();

  // 0. The speech model, before the site is asked for anything: a first run's 700 MB must not run the audio download
  // into the transcription's time limit. Its state unknown, the run goes on, with time for the model as before.
  let modelReady = await desertantModelReady(desertantPath, { signal: o.signal, onSpawn: o.onSpawn });
  if (modelReady === false) {
    o.onStage?.("model");
    const limitMs = o.pullLimitMs ?? MODEL_PULL_MS;
    const pull = await runTimed(desertantPath, buildPullArgs(), {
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
  return { desertantPath, modelReady };
}

async function heardByDesertant(
  tools: Pick<LocalTools, "ffmpegPath" | "idleMs">,
  { desertantPath, modelReady }: Desertant,
  o: Hearing,
  audio: string,
  speech: string,
  known: number,
): Promise<LocalTranscript> {
  // 2. Mono 16 kHz AAC with silence after it.
  const converted = await convertAudio(tools, o, audio, speech, buildConvertArgs(audio, speech));

  // 3. The transcript, on this Mac.
  o.onStage?.("transcribe", modelReady);
  const limitMs = o.transcribeLimitMs ?? transcribeLimitMs(known > 0 ? known : converted, modelReady);
  const result = await runTimed(desertantPath, buildDesertantArgs(speech), {
    limitMs,
    signal: o.signal,
    onSpawn: o.onSpawn,
    cwd: o.workDir,
    step: "transcribe",
    tooLong: `desertant didn't finish within ${minutes(limitMs)} minutes, so it was ended.`,
  });
  if (result.code !== 0) {
    if (isNoSpeech(result.stderr)) throw new LocalTranscriptError(NO_SPEECH_MESSAGE, "speech");
    throw new LocalTranscriptError(desertantFailure(result.stderr, [speech, o.workDir]), "transcribe");
  }
  const text = localTranscriptText(result.stdout);
  if (!text) throw new LocalTranscriptError(NO_SPEECH_MESSAGE, "speech");
  return { text, sentences: linesOf(result.stdout) };
}

/** The words of a failure that isn't a stop, under the step it ended at. */
function failedAt(step: LocalStep, error: unknown): unknown {
  if (error instanceof AbortError || error instanceof LocalTranscriptError) return error;
  return new LocalTranscriptError(error instanceof Error ? error.message : String(error), step);
}

/** The same with Whisper: it is downloaded first when it isn't there, before anything is asked of the site. */
async function transcribeOnWindows(tools: LocalTools, root: string, o: LocalRun): Promise<LocalTranscript> {
  const ready = await whisperReady(root, o);
  const speech = path.join(o.workDir, "speech.flac");
  return withAudio(tools, o, speech, (audio) => heardByWhisper(tools, root, ready, o, audio, speech));
}

async function whisperReady(root: string, o: Hearing): Promise<InstalledSpeech> {
  if (o.signal.aborted) throw new AbortError();
  const gpu = await hasNvidiaGpu({ signal: o.signal, onSpawn: o.onSpawn });
  return ensureSpeech(root, {
    gpu,
    signal: o.signal,
    onSpawn: o.onSpawn,
    onProgress: (done, total) => o.onStage?.("model", false, { bytes: { done, total } }),
  }).catch((error: unknown) => {
    throw failedAt("model", error);
  });
}

async function heardByWhisper(
  tools: Pick<LocalTools, "ffmpegPath" | "idleMs">,
  root: string,
  ready: InstalledSpeech,
  o: Hearing,
  audio: string,
  speech: string,
): Promise<LocalTranscript> {
  await convertAudio(tools, o, audio, speech, buildSpeechAudioArgs(audio, speech));
  o.onStage?.("transcribe", true);
  const said = await transcribeWithWhisper(root, speech, {
    speech: ready,
    signal: o.signal,
    onSpawn: o.onSpawn,
    onProgress: (percent) => o.onStage?.("transcribe", true, { percent }),
  }).catch((error: unknown) => {
    throw failedAt("transcribe", error);
  });
  const text = localTranscriptText(sentences(said.segments).join("\n"), "whisper");
  if (!text) throw new LocalTranscriptError(NO_SPEECH_MESSAGE, "speech");
  return { text, segments: joinSegments(said.segments, o.partSeconds), language: said.language };
}

/** Whisper's lines as one sentence per line: a line that doesn't end one goes on in the next. */
export function sentences(lines: SpokenLine[]): string[] {
  const out: string[] = [];
  for (const { text } of lines) {
    const last = out.at(-1);
    if (last !== undefined && !/[.!?…。！？]["'“”’»)]?$/.test(last) && last.length < 400)
      out[out.length - 1] = `${last} ${text}`;
    else out.push(text);
  }
  return out;
}

/** The audio as the transcribing tool reads it, by ffmpeg; the download goes once it is converted. Resolves with its length. */
async function convertAudio(
  tools: Pick<LocalTools, "ffmpegPath" | "idleMs">,
  o: Hearing,
  audio: string,
  speech: string,
  args: string[],
): Promise<number> {
  o.onStage?.("convert");
  let converted = 0;
  const convert = await runWithWatchdog(tools.ffmpegPath, args, {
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
  if (!o.keepAudio) fs.rmSync(audio, { force: true });
  return converted;
}

/** Download the video's audio into `workDir` and give it to `use`; the folder is removed whatever happens. */
async function withAudio<T>(
  tools: LocalTools,
  o: LocalRun,
  speech: string,
  use: (audio: string) => Promise<T>,
): Promise<T> {
  const { workDir } = o;
  fs.mkdirSync(workDir, { recursive: true, mode: 0o700 });
  const destinations: string[] = [];
  const extras = () => [...destinations, speech];
  try {
    o.onFiles?.([], extras());
    // 1. The audio: one download from the site.
    o.onStage?.("audio");
    const from = (cookiesFromBrowser?: string) =>
      runWithWatchdog(
        tools.ytdlPath,
        buildLocalAudioArgs({
          url: o.url,
          playlistIndex: o.video.playlist_index,
          format: localAudioFormat(o.video),
          outputTemplate: path.join(workDir, "audio.%(ext)s"),
          ffmpegPath: tools.ffmpegPath,
          denoPath: tools.denoPath,
          forceIpv4: tools.forceIpv4,
          cookiesFromBrowser,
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
    const failed = ({ code }: { code: number | null }) => code !== 0 && code !== MAX_DOWNLOADS_EXIT;
    let download = await from(o.cookiesFromBrowser);
    // Some sites tell a guest about a video and keep the file itself for who is signed in.
    if (
      failed(download) &&
      !o.cookiesFromBrowser &&
      o.loginIfRefused &&
      refusesGuest(download.stderr || download.stdout)
    ) {
      o.onLogin?.(o.loginIfRefused);
      download = await from(o.loginIfRefused);
    }
    if (failed(download)) {
      throw new LocalTranscriptError(audioFailureMessage(download.stderr || download.stdout), "audio");
    }
    const audio = findAudio(workDir);
    if (!audio) {
      throw new LocalTranscriptError(
        download.stderr.trim() ? audioFailureMessage(download.stderr) : "yt-dlp saved no audio for this video.",
        "audio",
      );
    }

    return await use(audio);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
    o.onFiles?.([], []);
  }
}

/** What a transcript made on this computer runs, as a job carries it: one of the two tools. */
export type LocalOrder = { desertantPath?: string; whisperRoot?: string; maxSeconds?: number };

/** What the Download form does with a Transcript: captions as always, a transcript made on this computer, or a refusal. */
export type LocalPlan =
  | { kind: "captions" }
  | { kind: "local"; local: LocalOrder }
  | { kind: "refuse"; title: string; message: string; install?: boolean };

/**
 * The form's choice for a Transcript. Only with the option on (on a Mac that can, see `localTranscriptOn`) and the
 * link's details in, showing a video without any captions that is not live: then the cap is checked and desertant
 * looked for, before anything is asked of the site. Everything else is today's caption transcript.
 */
export function localTranscriptPlan(o: {
  on: boolean;
  /** This link's probed details; undefined when they are not in. */
  video?: Pick<Video, "duration" | "subtitles" | "automatic_captions" | "live_status" | "extractor_key">;
  maxSeconds?: number;
  desertantPath: string;
  desertantFound: boolean;
  /** On Windows: Whisper's folder. It downloads itself, so there is nothing to find or install. */
  whisperRoot?: string;
}): LocalPlan {
  const { video } = o;
  const found = o.whisperRoot !== undefined || o.desertantFound;
  if (!o.on || !video) return { kind: "captions" };
  // A stream has no transcript yet (the caption path refuses it).
  const live = ["is_live", "is_upcoming", "post_live"].includes(video.live_status ?? "");
  if (hasCaptions(video) || live) return { kind: "captions" };
  const cap = localCapReason(video.duration, o.maxSeconds);
  // It may have a transcript all the same: looked for first, and only a video without one is transcribed here.
  if (captionsUnlisted(video) && (cap || !found)) return { kind: "captions" };
  if (cap) return { kind: "refuse", title: "Transcript Unavailable", message: capMessage(cap) };
  if (o.whisperRoot !== undefined) {
    return { kind: "local", local: { whisperRoot: o.whisperRoot, maxSeconds: o.maxSeconds } };
  }
  if (!found) {
    return {
      kind: "refuse",
      title: "desertant Is Not Installed",
      message: `This video has no captions. To transcribe it on this Mac, install desertant: ${DESERTANT_INSTALL_COMMAND}`,
      install: true,
    };
  }
  return { kind: "local", local: { desertantPath: o.desertantPath, maxSeconds: o.maxSeconds } };
}
