import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { getApplications, getPreferenceValues } from "@raycast/api";

/** MightyBench's bundle identifier. */
export const BUNDLE_ID = "com.mightybench.MightyBench";
export const WEBSITE = "https://mightybench.com";

/** A tool, as `MightyBench cli list --json` describes it. */
export interface MBTool {
  name: string;
  title: string;
  description: string;
  /** files, text, filesOrText or optionsOnly. Missing in MightyBench 2.0.2 and earlier. */
  input?: "files" | "text" | "filesOrText" | "optionsOnly";
  /** The kinds of file the tool takes. Missing in MightyBench 2.0.2 and earlier. */
  accepts?: FileKind[];
  category?: string;
}

/** What a run prints with --json. */
export interface MBResult {
  summary?: string;
  text?: string;
  folder?: string;
  /** Sizes before and after, for tools that make files smaller. */
  inputBytes?: number;
  outputBytes?: number;
  outputs?: { path: string; bytes?: number }[];
  failures?: { file: string; reason: string }[];
  error?: string;
}

export type FileKind = "video" | "audio" | "image" | "pdf" | "text" | "subtitle" | "other";

/** Thrown when MightyBench can't be found, so commands can offer to get it. */
export class NotInstalledError extends Error {
  constructor() {
    super("MightyBench isn't installed. Get it at mightybench.com.");
  }
}

/** The MightyBench binary: the app chosen in preferences, the one Raycast knows by bundle ID, or the usual places. */
export async function findBinary(): Promise<string> {
  const candidates: string[] = [];
  const pref = getPreferenceValues<Preferences>().appPath;
  if (pref?.path) candidates.push(pref.path);
  const apps = await getApplications();
  const app = apps.find((a) => a.bundleId === BUNDLE_ID);
  if (app) candidates.push(app.path);
  candidates.push("/Applications/MightyBench.app", join(homedir(), "Applications/MightyBench.app"));
  for (const path of candidates) {
    const binary = join(path, "Contents/MacOS/MightyBench");
    if (existsSync(binary)) return binary;
  }
  throw new NotInstalledError();
}

function run(
  binary: string,
  args: string[],
  stdin?: string,
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, ["cli", ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (d) => (stdout += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (stderr += d));
    child.on("error", reject);
    // MightyBench may exit before reading all of the text; the result still comes from its output.
    child.stdin.on("error", () => {});
    child.on("close", (code) => resolve({ stdout, stderr, code: code ?? 1 }));
    if (stdin !== undefined) child.stdin.write(stdin);
    child.stdin.end();
  });
}

/** Every tool the installed MightyBench offers. */
export async function listTools(): Promise<MBTool[]> {
  const binary = await findBinary();
  return new Promise((resolve, reject) => {
    execFile(binary, ["cli", "list", "--json"], { maxBuffer: 10 * 1024 * 1024 }, (error, stdout) => {
      if (error) return reject(error);
      try {
        resolve(JSON.parse(stdout) as MBTool[]);
      } catch {
        reject(new Error("MightyBench gave an unexpected answer. Update MightyBench and try again."));
      }
    });
  });
}

/** Runs a tool on files, or on text through standard input. Throws with MightyBench's own message on failure. */
export async function runTool(
  tool: string,
  input: { files?: string[]; text?: string },
  options: string[] = [],
): Promise<MBResult> {
  const binary = await findBinary();
  const args = [tool, ...(input.files ?? []), ...(input.text !== undefined ? ["-"] : []), ...options, "--json"];
  const { stdout, stderr, code } = await run(binary, args, input.text);
  let result: MBResult | undefined;
  try {
    result = JSON.parse(stdout) as MBResult;
  } catch {
    result = undefined;
  }
  if (result?.error) throw new Error(result.error);
  if (!result) throw new Error(lastLine(stderr) || `MightyBench stopped with code ${code}.`);
  return result;
}

function lastLine(s: string): string {
  return (
    s
      .split("\n")
      .map((l) => l.replace(/^mightybench:\s*/, "").trim())
      .filter(Boolean)
      .pop() ?? ""
  );
}

// File kinds, matching MightyBench's own FileKind.of.

const VIDEO = new Set([
  "mov",
  "mp4",
  "m4v",
  "mkv",
  "webm",
  "avi",
  "mts",
  "m2ts",
  "ts",
  "3gp",
  "flv",
  "wmv",
  "mpg",
  "mpeg",
  "ogv",
]);
const AUDIO = new Set([
  "mp3",
  "m4a",
  "wav",
  "aiff",
  "aif",
  "aifc",
  "flac",
  "ogg",
  "oga",
  "opus",
  "aac",
  "caf",
  "wma",
  "m4b",
  "amr",
]);
const SUBTITLE = new Set(["srt", "vtt"]);
const TEXT = new Set([
  "txt",
  "text",
  "md",
  "markdown",
  "rtf",
  "rtfd",
  "docx",
  "doc",
  "odt",
  "html",
  "htm",
  "csv",
  "tsv",
  "json",
  "log",
]);
const IMAGE = new Set([
  "jpg",
  "jpeg",
  "png",
  "heic",
  "heif",
  "gif",
  "tif",
  "tiff",
  "bmp",
  "webp",
  "avif",
  "jp2",
  "ico",
  "psd",
  "dng",
  "cr2",
  "cr3",
  "nef",
  "arw",
  "raf",
  "orf",
  "rw2",
]);

export function kindOf(path: string): FileKind {
  if (path.endsWith("/")) return "other";
  const ext = extname(path).slice(1).toLowerCase();
  if (VIDEO.has(ext)) return "video";
  if (AUDIO.has(ext)) return "audio";
  if (SUBTITLE.has(ext)) return "subtitle";
  if (ext === "pdf") return "pdf";
  if (TEXT.has(ext)) return "text";
  if (IMAGE.has(ext)) return "image";
  return "other";
}

/**
 * The tools that take every kind of file selected: the most specific first (a video tool before one that
 * takes anything), then MightyBench's own order. Older MightyBench versions don't say what a tool takes,
 * so then every file tool is offered.
 */
export function toolsForFiles(tools: MBTool[], paths: string[]): MBTool[] {
  if (paths.length === 0) return [];
  const kinds = new Set(paths.map(kindOf));
  const fileTools = tools.filter((t) => (t.input ? t.input === "files" || t.input === "filesOrText" : true));
  if (!fileTools.some((t) => t.accepts)) return fileTools;
  return fileTools
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.accepts && t.accepts.length > 0 && [...kinds].every((k) => t.accepts!.includes(k)))
    .sort((a, b) => a.t.accepts!.length - b.t.accepts!.length || a.i - b.i)
    .map(({ t }) => t);
}

/** The tools that work on text alone, for the clipboard. */
export function textTools(tools: MBTool[]): MBTool[] {
  return tools.filter((t) => t.input === "text" || t.input === "filesOrText");
}

/** "3 videos", "1 PDF", "4 files". */
export function describeFiles(paths: string[]): string {
  const kinds = new Set(paths.map(kindOf));
  const kind = kinds.size === 1 ? [...kinds][0] : "other";
  const names: Record<FileKind, [string, string]> = {
    video: ["video", "videos"],
    audio: ["audio file", "audio files"],
    image: ["image", "images"],
    pdf: ["PDF", "PDFs"],
    text: ["document", "documents"],
    subtitle: ["subtitle file", "subtitle files"],
    other: ["file", "files"],
  };
  const [one, many] = names[kind];
  return `${paths.length} ${paths.length === 1 ? one : many}`;
}

/** The compress tool for each kind of file; others are skipped. */
export const COMPRESS_TOOL: Partial<Record<FileKind, string>> = {
  video: "compress-video",
  image: "compress-images",
  pdf: "compress-pdf",
};

/** Opens files in MightyBench itself, where its Smart Drop suggests tools for them. */
export function openInMightyBench(files: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/open", ["-b", BUNDLE_ID, ...files], (error) => (error ? reject(error) : resolve()));
  });
}

export function isNotActivated(message: string): boolean {
  return /activate mightybench/i.test(message);
}
