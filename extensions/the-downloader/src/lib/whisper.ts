import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { withFileLock } from "./file-lock.js";
import { AbortError, OnSpawn, runWithWatchdog } from "./run.js";

// Speech recognition on Windows: whisper.cpp's own program and OpenAI's Whisper model, downloaded once into the
// extension's folder the first time they are needed. Every file is pinned to one version by its address and its
// checksum, so nothing else can ever be run or loaded. The audio never leaves the computer. No Raycast here: the
// worker runs it.

/** A file speech recognition needs: where it comes from, and what it must be. */
export type SpeechFile = { name: string; url: string; sha256: string; bytes: number };

const RELEASE = "b5907";
const releaseUrl = (name: string) => `https://github.com/ggml-org/whisper.cpp/releases/download/${RELEASE}/${name}`;

export const SPEECH_FILES = {
  /** The program for any 64-bit PC. */
  cpu: {
    name: "whisper-bin-x64.zip",
    url: releaseUrl("whisper-bin-x64.zip"),
    sha256: "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b",
    bytes: 9_168_428,
  },
  /** The program that uses an NVIDIA graphics card (and the processor without one). */
  cuda: {
    name: "whisper-bin-win-cuda-12.4.0-x64.zip",
    url: releaseUrl("whisper-bin-win-cuda-12.4.0-x64.zip"),
    sha256: "34f872ce724ca1ff0a4afca481853e5ee74250f8cb22153e499f953562846039",
    bytes: 735_571_214,
  },
  /** Whisper large-v3-turbo, about 100 languages. The smaller models misspell most languages but English. */
  model: {
    name: "ggml-large-v3-turbo-q5_0.bin",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-large-v3-turbo-q5_0.bin",
    sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
    bytes: 574_041_195,
  },
  /** Finds where somebody speaks. Without it, Whisper makes up words for music and silence. */
  vad: {
    name: "ggml-silero-v6.2.0.bin",
    url: "https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v6.2.0.bin",
    sha256: "2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987",
    bytes: 885_098,
  },
} as const satisfies Record<string, SpeechFile>;

const CLI = "whisper-cli.exe";

/** The folder of the program, by version and kind, so a later version is unpacked beside it and never into it. */
export function engineDirName(gpu: boolean): string {
  return `whisper-${RELEASE}-${gpu ? "nvidia" : "cpu"}`;
}

/** Where speech recognition is kept: in the extension's own folder, which goes when the extension is removed. */
export function speechRoot(supportPath: string): string {
  return path.join(supportPath, "speech");
}

export type InstalledSpeech = { cli: string; gpu: boolean };

/** The program found in `root`: the wanted one, or the graphics card's, which runs on the processor as well. */
function engineIn(root: string, gpu: boolean): InstalledSpeech | undefined {
  for (const kind of gpu ? [true] : [false, true]) {
    const cli = path.join(root, engineDirName(kind), CLI);
    if (fs.existsSync(cli)) return { cli, gpu };
  }
  return undefined;
}

/** Speech recognition that is ready to run, or undefined while something has to be downloaded. */
export function installedSpeech(root: string, gpu: boolean): InstalledSpeech | undefined {
  const models = [SPEECH_FILES.model, SPEECH_FILES.vad].every((file) => fs.existsSync(path.join(root, file.name)));
  return models ? engineIn(root, gpu) : undefined;
}

/** What still has to be downloaded, in the order it is. */
function filesToGet(root: string, gpu: boolean): SpeechFile[] {
  const files: SpeechFile[] = engineIn(root, gpu) ? [] : [gpu ? SPEECH_FILES.cuda : SPEECH_FILES.cpu];
  for (const file of [SPEECH_FILES.vad, SPEECH_FILES.model]) {
    if (!fs.existsSync(path.join(root, file.name))) files.push(file);
  }
  return files;
}

export function speechBytesToGet(root: string, gpu: boolean): number {
  return filesToGet(root, gpu).reduce((sum, file) => sum + file.bytes, 0);
}

/**
 * Whether this PC has an NVIDIA graphics card with a working driver: its own tool, which the driver puts into
 * System32, lists it.
 */
export async function hasNvidiaGpu(o: { signal?: AbortSignal; onSpawn?: OnSpawn } = {}): Promise<boolean> {
  const tool = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "nvidia-smi.exe");
  if (process.platform !== "win32" || !fs.existsSync(tool)) return false;
  try {
    const { code, stdout } = await runWithWatchdog(tool, ["-L"], {
      idleMs: 10_000,
      abortSignal: o.signal,
      onSpawn: o.onSpawn,
    });
    return code === 0 && /^GPU \d+:/m.test(stdout);
  } catch (error) {
    if (o.signal?.aborted) throw error;
    return false;
  }
}

/** The waits before a download that lost its connection goes on. */
const RETRY_MS = [2_000, 5_000, 15_000, 30_000, 60_000];
/** A server that sends nothing for this long has lost the connection. */
const STALL_MS = 60_000;

/** A download no other try would change: a refusal, or a file that isn't the one expected. */
class PinnedFileError extends Error {}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new AbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop, { once: true });
  });
}

/** One request for what `part` lacks of the file. */
async function fetchRest(
  file: SpeechFile,
  part: string,
  signal: AbortSignal | undefined,
  onBytes?: (n: number) => void,
) {
  const have = fs.statSync(part, { throwIfNoEntry: false })?.size ?? 0;
  if (have >= file.bytes) return;
  const stalled = new AbortController();
  let timer = setTimeout(() => stalled.abort(), STALL_MS);
  const response = await fetch(file.url, {
    headers: have > 0 ? { range: `bytes=${have}-` } : {},
    signal: signal ? AbortSignal.any([signal, stalled.signal]) : stalled.signal,
  }).finally(() => clearTimeout(timer));
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    const message = `Couldn't download ${file.name}: the server answered HTTP ${response.status}.`;
    throw response.status >= 500 || response.status === 429 ? new Error(message) : new PinnedFileError(message);
  }
  // 200 to a request for the rest is the whole file from its start.
  const goesOn = have > 0 && response.status === 206;
  const out = await fs.promises.open(part, goesOn ? "a" : "w", 0o600);
  let size = goesOn ? have : 0;
  try {
    timer = setTimeout(() => stalled.abort(), STALL_MS);
    for await (const chunk of response.body) {
      timer.refresh();
      size += chunk.byteLength;
      if (size > file.bytes) throw new PinnedFileError(`${file.name} is larger than expected, so it wasn't kept.`);
      await out.write(chunk);
      onBytes?.(size);
    }
  } finally {
    clearTimeout(timer);
    await out.close();
  }
  if (size < file.bytes) throw new Error(`The connection was lost while ${file.name} downloaded.`);
}

async function checksumOf(file: string, signal?: AbortSignal): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file, { signal })) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/**
 * Download `file` to `target`: through a `.part` that a lost connection, a stop and a restart go on from, and only
 * under its own name once its checksum is the pinned one.
 */
export async function downloadPinned(
  file: SpeechFile,
  target: string,
  o: { signal?: AbortSignal; onBytes?: (bytes: number) => void; retryMs?: number[] },
): Promise<void> {
  const part = `${target}.part`;
  const retries = o.retryMs ?? RETRY_MS;
  for (let attempt = 0; ; attempt++) {
    try {
      await fetchRest(file, part, o.signal, o.onBytes);
      break;
    } catch (error) {
      if (o.signal?.aborted) throw new AbortError();
      if (error instanceof PinnedFileError) {
        fs.rmSync(part, { force: true });
        throw error;
      }
      if (attempt >= retries.length) {
        const code = (error as { cause?: { code?: string } }).cause?.code;
        throw new Error(
          `Couldn't download ${file.name}${code ? ` (${code})` : ""}. Check your connection and try again.`,
          {
            cause: error,
          },
        );
      }
      await wait(retries[attempt], o.signal);
    }
  }
  const sum = await checksumOf(part, o.signal).catch((error: unknown) => {
    throw o.signal?.aborted ? new AbortError() : error;
  });
  if (sum !== file.sha256) {
    fs.rmSync(part, { force: true });
    throw new Error(`${file.name} didn't have the expected checksum, so it was deleted. Try again.`);
  }
  fs.renameSync(part, target);
}

/** The parts of the archive that transcribing needs: its other programs, tests and demos stay out. */
const ENGINE_PARTS = [
  "whisper-cli.exe",
  "whisper.dll",
  "ggml*.dll",
  "cu*.dll",
  "nvrtc*.dll",
  "libomp*.dll",
  "vcomp*.dll",
];

/** Unpack the program with the tar that Windows has had since 2018, into a folder that appears once it is whole. */
async function unpackEngine(
  zip: string,
  target: string,
  o: { signal?: AbortSignal; onSpawn?: OnSpawn },
): Promise<void> {
  const tar = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
  const temp = `${target}.unpacking`;
  fs.rmSync(temp, { recursive: true, force: true });
  fs.mkdirSync(temp, { recursive: true });
  try {
    // Names only, from the archive's own folder: tar reads its arguments in the PC's old code page.
    const listing = await runWithWatchdog(tar, ["-tf", path.basename(zip)], {
      idleMs: 120_000,
      cwd: path.dirname(zip),
      abortSignal: o.signal,
      onSpawn: o.onSpawn,
    });
    const wanted = ENGINE_PARTS.map(
      (p) => new RegExp(`^Release/${p.replace(/\./g, "\\.").replace(/\*/g, "[^/]*")}$`, "i"),
    );
    const names = listing.stdout
      .split(/\r?\n/)
      .map((name) => name.trim())
      .filter((name) => wanted.some((re) => re.test(name)));
    const { code, stderr } = await runWithWatchdog(
      tar,
      ["-xf", path.basename(zip), "-C", path.basename(temp), "--strip-components", "1", ...names],
      { idleMs: 10 * 60_000, cwd: path.dirname(zip), abortSignal: o.signal, onSpawn: o.onSpawn },
    );
    if (code !== 0 || !fs.existsSync(path.join(temp, CLI))) {
      throw new Error(`Couldn't unpack speech recognition${stderr.trim() ? `: ${stderr.trim().slice(0, 200)}` : "."}`);
    }
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(temp, target);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

/** Run `work` while no other process installs into `root`: two transcripts started together download once. */
async function whileInstalling<T>(root: string, signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
  try {
    // It waits for as long as the other takes, so it always gets the lock.
    return (await withFileLock(path.join(root, "install.lock"), { signal, pollMs: 1_000 }, work)) as T;
  } catch (error) {
    throw signal?.aborted ? new AbortError() : error;
  }
}

/**
 * Speech recognition ready to run: what is missing is downloaded, checked and unpacked first. `onProgress` tells how
 * much of it all has arrived.
 */
export async function ensureSpeech(
  root: string,
  o: { gpu: boolean; signal?: AbortSignal; onSpawn?: OnSpawn; onProgress?: (done: number, total: number) => void },
): Promise<InstalledSpeech> {
  const there = installedSpeech(root, o.gpu);
  if (there) return there;
  fs.mkdirSync(root, { recursive: true });
  return whileInstalling(root, o.signal, async () => {
    const files = filesToGet(root, o.gpu);
    const total = files.reduce((sum, file) => sum + file.bytes, 0);
    const free = await freeBytesOf(root);
    // The archive and what it unpacks to are there together for a moment.
    const needed = total * 2 + 500_000_000;
    if (free !== undefined && free < needed) {
      throw new Error(`Speech recognition needs ${Math.ceil(needed / 1e9)} GB of free space for its first download.`);
    }
    let done = 0;
    for (const file of files) {
      const target = path.join(root, file.name);
      await downloadPinned(file, target, {
        signal: o.signal,
        onBytes: (bytes) => o.onProgress?.(done + bytes, total),
      });
      if (file.name.endsWith(".zip")) {
        await unpackEngine(target, path.join(root, engineDirName(o.gpu)), o);
        fs.rmSync(target, { force: true });
      }
      done += file.bytes;
    }
    const ready = installedSpeech(root, o.gpu);
    if (!ready) throw new Error("Speech recognition couldn't be set up. Try again.");
    return ready;
  });
}

async function freeBytesOf(folder: string): Promise<number | undefined> {
  try {
    const { bavail, bsize } = await fs.promises.statfs(folder);
    return bavail * bsize;
  } catch {
    return undefined;
  }
}

/** Something said: from when to when, in seconds. */
export type SpokenLine = { start: number; end: number; text: string };
export type SpokenText = { language?: string; segments: SpokenLine[] };

/**
 * whisper-cli's arguments, run from the speech folder with every path relative to it: the program reads its arguments
 * in the PC's old code page, where a user name with accents would not survive.
 */
export function buildWhisperArgs(o: { audio: string; output: string; gpu: boolean; language?: string }): string[] {
  return [
    "-m",
    SPEECH_FILES.model.name,
    "--vad",
    "-vm",
    SPEECH_FILES.vad.name,
    "-l",
    o.language ?? "auto",
    // On the processor every core counts, and one careful guess is worth more than five.
    ...(o.gpu ? [] : ["-ng", "-t", String(Math.max(1, threads())), "-bs", "1", "-bo", "1"]),
    "-pp",
    "-oj",
    "-of",
    o.output,
    "-f",
    o.audio,
  ];
}

function threads(): number {
  // Physical cores, about: a second thread on a busy core only slows it down.
  return Math.min(16, Math.ceil((Number(process.env.NUMBER_OF_PROCESSORS) || 8) / 2) + 1);
}

/** The lines whisper-cli wrote with `-oj`. */
export function parseWhisperJson(json: string): SpokenText {
  const read = JSON.parse(json) as {
    result?: { language?: unknown };
    transcription?: { offsets?: { from?: unknown; to?: unknown }; text?: unknown }[];
  };
  const segments: SpokenLine[] = [];
  for (const line of read.transcription ?? []) {
    const text = typeof line.text === "string" ? line.text.replace(/\s+/g, " ").trim() : "";
    const { from, to } = line.offsets ?? {};
    if (!text || typeof from !== "number") continue;
    // The same line again and again is the model going round in circles, not the speaker.
    const last = segments.at(-1);
    if (last?.text === text) {
      last.end = typeof to === "number" ? to / 1000 : last.end;
      continue;
    }
    segments.push({ start: from / 1000, end: typeof to === "number" ? to / 1000 : from / 1000, text });
  }
  const language = read.result?.language;
  return { ...(typeof language === "string" && language ? { language } : {}), segments };
}

/** Lines joined to passages of about `seconds`, each with the time its first line starts. */
export function joinSegments(lines: SpokenLine[], seconds = 30): { start: number; text: string }[] {
  const joined: { start: number; text: string }[] = [];
  for (const line of lines) {
    const last = joined.at(-1);
    if (last && line.start - last.start < seconds) last.text += ` ${line.text}`;
    else joined.push({ start: line.start, text: line.text });
  }
  return joined;
}

/** Windows's "a DLL is missing" (0xC0000135), as Node reports it and signed. */
const MISSING_DLL = new Set([3221225781, -1073741515]);

/** Why whisper-cli failed, in words, without any path of this computer. */
export function whisperFailure(code: number | null, stderr: string): string {
  if (code !== null && MISSING_DLL.has(code)) {
    return "Speech recognition needs the Microsoft Visual C++ Redistributable. Install it with: winget install Microsoft.VCRedist.2015+.x64";
  }
  const said = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /error|failed|unable/i.test(line))
    .at(-1)
    ?.replace(/^error:\s*/i, "")
    .replace(/(['"])(?:[A-Za-z]:|\.{1,2})?[\\/][^'"]*\1/g, "the audio")
    .replace(/(?:[A-Za-z]:|\.{1,2})[\\/]\S+/g, "the audio");
  return `Speech recognition couldn't read the audio${said ? `: ${said.slice(0, 200)}` : ` (exit code ${code ?? "none"})`}`;
}

/** How long whisper-cli may say nothing: it tells of every few percent, which on a slow PC and a long video takes a while. */
const SILENT_MS = 20 * 60_000;

/** ffmpeg arguments that make any audio or video file what whisper-cli reads: its first sound track, mono, 16 kHz, FLAC. */
export function buildSpeechAudioArgs(input: string, output: string): string[] {
  return [
    ...["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", input],
    ...["-map", "0:a:0", "-vn", "-sn", "-dn", "-ac", "1", "-ar", "16000", "-c:a", "flac"],
    ...["-progress", "pipe:1", "-nostats", output],
  ];
}

/**
 * What is said in `audio` (made by `buildSpeechAudioArgs`). A run on the graphics card that fails (its memory may be
 * taken by a game) is made again on the processor.
 */
export async function transcribeWithWhisper(
  root: string,
  audio: string,
  o: {
    speech: InstalledSpeech;
    signal: AbortSignal;
    onSpawn?: OnSpawn;
    onProgress?: (percent: number) => void;
    language?: string;
  },
): Promise<SpokenText> {
  const output = audio.replace(/\.[^.\\/]+$/, "");
  const json = `${output}.json`;
  const run = async (gpu: boolean) => {
    fs.rmSync(json, { force: true });
    const result = await runWithWatchdog(
      o.speech.cli,
      buildWhisperArgs({
        audio: path.relative(root, audio),
        output: path.relative(root, output),
        gpu,
        language: o.language,
      }),
      {
        idleMs: SILENT_MS,
        idleKillMessage: "Speech recognition stopped responding, so it was ended.",
        cwd: root,
        abortSignal: o.signal,
        onSpawn: o.onSpawn,
        onStderrChunk: (chunk) => {
          const percent = [...chunk.matchAll(/progress\s*=\s*(\d+)%/g)].at(-1)?.[1];
          if (percent) o.onProgress?.(Math.min(100, Number(percent)));
        },
      },
    );
    return { ...result, ok: result.code === 0 && fs.existsSync(json) };
  };
  let result = await run(o.speech.gpu);
  if (!result.ok && o.speech.gpu && !(result.code !== null && MISSING_DLL.has(result.code))) result = await run(false);
  // No speech at all writes no file, or one without lines.
  if (result.code === 0 && !fs.existsSync(json)) return { segments: [] };
  if (!result.ok) throw new Error(whisperFailure(result.code, result.stderr));
  try {
    return parseWhisperJson(fs.readFileSync(json, "utf8"));
  } finally {
    fs.rmSync(json, { force: true });
  }
}
