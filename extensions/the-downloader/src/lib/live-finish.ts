import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { AbortError, DEFAULT_IDLE_MS, OnSpawn, runWithWatchdog } from "./run.js";
import { uniqueFilePath } from "./unique-path.js";

/** What a finished recording is: a video container, or an audio file of the asked format. */
export type FinishTarget =
  | { kind: "video"; container: "mp4" | "mkv" | "webm" }
  | { kind: "audio"; format: "mp3" | "m4a" | "opus" | "flac" | "wav" };

/** A recording that could not be finished. Nothing was deleted: `kept` names the files that hold it. */
export class FinishError extends Error {
  kept: string[];
  constructor(reason: string, kept: string[]) {
    super(
      kept.length
        ? `The recording couldn't be finished (${reason}). What was recorded is kept in ${kept.join(", ")}.`
        : `The recording couldn't be finished (${reason}).`,
    );
    this.name = "FinishError";
    this.kept = kept;
  }
}

type Stream = { input: number; type: "video" | "audio" | "other"; codec: string };
type Probed = { formats: string[]; streams: Stream[] }[];

/** Codecs each container takes as they are. Anything else asked into MP4 or WebM goes to MKV, which takes all. */
const HOLDS: Record<"mp4" | "webm", Set<string>> = {
  mp4: new Set(["h264", "hevc", "av1", "vp9", "aac", "mp3", "opus", "ac3", "eac3", "alac", "flac"]),
  webm: new Set(["vp8", "vp9", "av1", "vorbis", "opus"]),
};
const MUXER = { mp4: "mp4", mkv: "matroska", webm: "webm" } as const;

/**
 * Per audio format: the codecs copied as they are, what is encoded otherwise (the quality yt-dlp's
 * `--audio-quality 0` asks for where there is one), the muxer, and the demuxer a file already of the format reads as.
 */
const AUDIO: Record<
  "mp3" | "m4a" | "opus" | "flac" | "wav",
  { copies: (codec: string) => boolean; encode: string[]; muxer: string; demuxer: string }
> = {
  mp3: { copies: (c) => c === "mp3", encode: ["-c:a", "libmp3lame", "-q:a", "0"], muxer: "mp3", demuxer: "mp3" },
  m4a: {
    copies: (c) => c === "aac" || c === "alac",
    encode: ["-c:a", "aac", "-b:a", "256k"],
    muxer: "ipod",
    demuxer: "mp4",
  },
  opus: { copies: (c) => c === "opus", encode: ["-c:a", "libopus", "-b:a", "160k"], muxer: "opus", demuxer: "ogg" },
  flac: { copies: (c) => c === "flac", encode: ["-c:a", "flac"], muxer: "flac", demuxer: "flac" },
  wav: { copies: (c) => c.startsWith("pcm_"), encode: ["-c:a", "pcm_s16le"], muxer: "wav", demuxer: "wav" },
};

/** The last lines of ffmpeg's error output, which say why it failed. */
function reasonFrom(stderr: string, fallback: string): string {
  const lines = stderr
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.slice(-2).join(" ") || fallback;
}

/**
 * What ffmpeg reads in each input: its container (`mov,mp4,…`, `mpegts`) and its streams. `ffmpeg -i` with no
 * output prints exactly that and exits 1; no ffprobe is needed, which the worker is not given. An input ffmpeg
 * cannot open has no entry, and the whole is undefined.
 */
async function probe(ffmpegPath: string, inputs: string[], run: RunExtras): Promise<Probed | undefined> {
  const { stderr } = await runWithWatchdog(
    ffmpegPath,
    ["-hide_banner", "-nostdin", ...inputs.flatMap((i) => ["-i", i])],
    run,
  );
  const probed: Probed = inputs.map(() => ({ formats: [], streams: [] }));
  const seen = new Set<number>();
  for (const line of stderr.split(/\r?\n/)) {
    const input = /^Input #(\d+), (.+?), from '/.exec(line);
    if (input) {
      const i = Number(input[1]);
      if (probed[i]) {
        probed[i].formats = input[2].split(",");
        seen.add(i);
      }
      continue;
    }
    const stream = /^\s*Stream #(\d+):\d+\S*: (Video|Audio|Subtitle|Data|Attachment): (\w+)/.exec(line);
    if (stream && probed[Number(stream[1])]) {
      const type = stream[2] === "Video" ? "video" : stream[2] === "Audio" ? "audio" : "other";
      probed[Number(stream[1])].streams.push({ input: Number(stream[1]), type, codec: stream[3] });
    }
  }
  return seen.size === inputs.length ? probed : undefined;
}

type RunExtras = { idleMs: number; abortSignal?: AbortSignal; onSpawn?: OnSpawn };

/** The plan for one finish: the final extension, ffmpeg's stream arguments and muxer, and whether the input already is it. */
type Plan = { ext: string; streams: string[]; muxer: string; asIs: boolean } | { error: string };

function planVideo(container: "mp4" | "mkv" | "webm", inputs: string[], probed: Probed): Plan {
  const streams = probed.flatMap((p) => p.streams).filter((s) => s.type !== "other");
  if (streams.length === 0) return { error: "no video or audio in it" };
  // WebM takes only VP8/VP9/AV1 with Vorbis/Opus, MP4 most of what a stream carries; MKV takes anything.
  const chosen = container !== "mkv" && streams.some((s) => !HOLDS[container].has(s.codec)) ? "mkv" : container;
  const family = chosen === "mp4" ? "mp4" : "matroska";
  const asIs =
    inputs.length === 1 &&
    !inputs[0].endsWith(".part") &&
    path.extname(inputs[0]).slice(1).toLowerCase() === chosen &&
    probed[0].formats.includes(family);
  // Video and audio only: a stream's ID3 or caption track would make MP4 refuse the whole file.
  const maps = inputs.flatMap((_, i) => ["-map", `${i}:v?`, "-map", `${i}:a?`]);
  return { ext: chosen, asIs, streams: [...maps, "-c", "copy"], muxer: MUXER[chosen] };
}

function planAudio(format: keyof typeof AUDIO, inputs: string[], probed: Probed): Plan {
  const spec = AUDIO[format];
  const audio = probed.flatMap((p) => p.streams).find((s) => s.type === "audio");
  if (!audio) return { error: "no audio in it" };
  const copy = spec.copies(audio.codec);
  const asIs =
    inputs.length === 1 &&
    !inputs[0].endsWith(".part") &&
    path.extname(inputs[0]).slice(1).toLowerCase() === format &&
    probed[0].formats.includes(spec.demuxer) &&
    copy &&
    !probed[0].streams.some((s) => s.type === "video");
  return {
    ext: format,
    asIs,
    streams: ["-map", `${audio.input}:a:0`, "-vn", "-sn", "-dn", ...(copy ? ["-c:a", "copy"] : spec.encode)],
    muxer: spec.muxer,
  };
}

const removeQuietly = (file: string) => {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    /* a temporary file that stays is junk, not a loss */
  }
};

/**
 * Move `from` to a free name `folder/base.ext` (`base (2).ext`, …), chosen at the moment of the move and never one
 * that exists then: a hard link is made at the name, which fails rather than replaces, and only then is `from`
 * removed. A name in `replaceable` (the recording being finished, under its own name) is taken over by a rename. A
 * disk without hard links (FAT, some network shares) gets a check right before the rename instead, which leaves a
 * window of a moment, not of the minutes ffmpeg ran.
 */
export function moveToFreeName(
  from: string,
  folder: string,
  base: string,
  ext: string,
  replaceable: string[] = [],
): string {
  const replace = new Set(replaceable.map((file) => path.resolve(file)));
  const taken = (candidate: string) => !replace.has(path.resolve(candidate)) && fs.existsSync(candidate);
  for (let attempt = 0; attempt < 1000; attempt++) {
    const final = uniqueFilePath(folder, base, ext, taken);
    if (path.resolve(final) === path.resolve(from)) return final;
    if (replace.has(path.resolve(final))) {
      fs.renameSync(from, final);
      return final;
    }
    try {
      fs.linkSync(from, final);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      // Taken since it was checked: the next free name.
      if (code === "EEXIST") continue;
      if (code !== "EPERM" && code !== "ENOTSUP" && code !== "EOPNOTSUPP" && code !== "ENOSYS" && code !== "EXDEV") {
        throw error;
      }
      if (fs.existsSync(final)) continue;
      fs.renameSync(from, final);
      return final;
    }
    // The file is under its final name now. A temporary name that cannot be removed is junk beside it, not a reason
    // to call the finish failed.
    try {
      fs.unlinkSync(from);
    } catch {
      /* left behind */
    }
    return final;
  }
  throw new Error(`No free name for ${base}.${ext} in ${folder}`);
}

/**
 * The name a finished recording gets, without its extension: the file's own, less `.part` and the format a
 * from-start stream was fetched as (`….f394.mp4.part`). A recording's name ends with the time it started
 * (`liveTemplateIn`), so no title is cut by this.
 */
export function finishedBase(file: string): string {
  const name = file.endsWith(".part") ? file.slice(0, -".part".length) : file;
  const ext = path.extname(name);
  return (ext ? name.slice(0, -ext.length) : name).replace(/\.f[\w-]+$/, "");
}

const FINISHING_RE = /\.finishing-[0-9a-f]{8}\.[A-Za-z0-9]+$/;

/** A finish's temporary file (`<base>.finishing-<random>.<ext>`): junk once that finish is gone, never the recording. */
export function isFinishingTemp(file: string): boolean {
  return FINISHING_RE.test(path.basename(file));
}

/**
 * Remove what a finish into `outputBase` that died part way left: its temporary files. Only that recording's own,
 * by name; nothing else in the folder is touched.
 */
export function removeFinishingTemps(outputBase: string): void {
  const folder = path.dirname(outputBase);
  const prefix = `${path.basename(outputBase)}.finishing-`;
  let names: string[];
  try {
    names = fs.readdirSync(folder);
  } catch {
    return;
  }
  for (const name of names) {
    if (name.startsWith(prefix) && /^[0-9a-f]{8}\.[A-Za-z0-9]+$/.test(name.slice(prefix.length))) {
      removeQuietly(path.join(folder, name));
    }
  }
}

/**
 * Remove the temporary files that finishes of a recording held in `files` left (see `removeFinishingTemps`). For a
 * recording nobody is finishing any more: one that was discarded, or whose files are only named.
 */
export function removeRecordingTemps(files: string[]): void {
  for (const base of new Set(files.filter((file) => !isFinishingTemp(file)).map(finishedBase))) {
    removeFinishingTemps(base);
  }
}

/**
 * The recording as a real file of the asked kind. `inputs` is the file yt-dlp reported, or its `.part` leftovers
 * (one, or a video and an audio stream of a from-start recording). A from-now recording is MPEG-TS whatever its
 * name says, so it is copied into the container; nothing is re-encoded but audio that the asked format cannot
 * hold. H.264 or AAC asked into WebM goes to MKV. An input that already is the asked container (a from-start
 * recording yt-dlp merged) is returned as it is, renamed to the final name if needed.
 *
 * Hours of recording are gigabytes: ffmpeg streams it, and writes under a temporary name in the final folder so
 * the rename is a move within one disk. **The inputs are removed only after the finished file exists and is not
 * empty.** On any failure they stay where they are and `FinishError.kept` names them; on an abort (`signal`) they
 * stay too and the `AbortError` goes to the caller, who decides what a cancel deletes.
 */
export async function finishRecording(o: {
  ffmpegPath: string;
  inputs: string[];
  target: FinishTarget;
  /** Path without extension the finished file gets; made unique, never overwrites. */
  outputBase: string;
  segment?: boolean;
  title?: string;
  url?: string;
  signal?: AbortSignal;
  onSpawn?: OnSpawn;
  idleMs?: number;
}): Promise<{ filePath: string }> {
  const inputs = [...new Set(o.inputs)];
  const existing = inputs.filter((file) => {
    try {
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  });
  if (existing.length === 0) throw new FinishError("nothing of it was found on disk", []);
  if (existing.length < inputs.length) throw new FinishError("a part of it is missing", existing);

  const run: RunExtras = { idleMs: o.idleMs ?? DEFAULT_IDLE_MS, abortSignal: o.signal, onSpawn: o.onSpawn };
  let probed: Probed | undefined;
  try {
    probed = await probe(o.ffmpegPath, inputs, run);
  } catch (error) {
    if (error instanceof AbortError) throw error;
    throw new FinishError(error instanceof Error ? error.message : String(error), inputs);
  }
  if (!probed) throw new FinishError("ffmpeg can't read it", inputs);
  const plan =
    o.target.kind === "video"
      ? planVideo(o.target.container, inputs, probed)
      : planAudio(o.target.format, inputs, probed);
  if ("error" in plan) throw new FinishError(plan.error, inputs);

  const folder = path.dirname(o.outputBase);
  const base = path.basename(o.outputBase);

  if (plan.asIs && !o.segment) {
    const input = inputs[0];
    if (path.resolve(input) === path.resolve(`${o.outputBase}.${plan.ext}`)) return { filePath: input };
    try {
      return { filePath: moveToFreeName(input, folder, base, plan.ext) };
    } catch (error) {
      throw new FinishError(error instanceof Error ? error.message : String(error), inputs);
    }
  }

  const temporary = path.join(folder, `${base}.finishing-${randomBytes(4).toString("hex")}.${plan.ext}`);
  const metadata = [
    ...(o.title ? ["-metadata", `title=${o.title}`] : []),
    ...(o.url ? ["-metadata", `comment=${o.url}`] : []),
  ];
  let result: { code: number | null; stderr: string };
  try {
    result = await runWithWatchdog(
      o.ffmpegPath,
      [
        "-hide_banner",
        "-nostdin",
        // Errors only on stderr, so they are the reason when it fails; the progress on stdout keeps the idle
        // watchdog quiet through hours of copying.
        "-loglevel",
        "error",
        "-nostats",
        "-progress",
        "pipe:1",
        ...inputs.flatMap((i) => ["-i", i]),
        ...plan.streams,
        ...(o.segment && plan.ext === "mp4" ? ["-avoid_negative_ts", "make_non_negative"] : []),
        // The stream's own tags (MPEG-TS service names) say nothing; the title and the link do.
        "-map_metadata",
        "-1",
        ...metadata,
        "-f",
        plan.muxer,
        "-y",
        temporary,
      ],
      run,
    );
  } catch (error) {
    removeQuietly(temporary);
    if (error instanceof AbortError) throw error;
    throw new FinishError(error instanceof Error ? error.message : String(error), inputs);
  }
  let size = 0;
  try {
    size = fs.statSync(temporary).size;
  } catch {
    /* not written */
  }
  if (result.code !== 0 || size === 0) {
    removeQuietly(temporary);
    throw new FinishError(reasonFrom(result.stderr, `ffmpeg exited with code ${result.code}`), inputs);
  }
  // The name is chosen now, not before ffmpeg ran: a file that appeared at it meanwhile is never replaced. An input
  // at the final name is the recording being finished: the finished file takes its place.
  let final: string;
  try {
    final = moveToFreeName(temporary, folder, base, plan.ext, inputs);
  } catch (error) {
    removeQuietly(temporary);
    throw new FinishError(error instanceof Error ? error.message : String(error), inputs);
  }
  // Only now, with the finished file in place and not empty, is what it was made from let go.
  for (const input of inputs) if (path.resolve(input) !== path.resolve(final)) removeQuietly(input);
  return { filePath: final };
}
