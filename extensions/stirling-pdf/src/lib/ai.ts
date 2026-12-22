import { getPreferenceValues, type Tool } from "@raycast/api";
import { existsSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, extname, isAbsolute, join } from "node:path";
import { resolveBackend, type Backend } from "./backend";
import { runBatch, summarize } from "./batch";
import { resolveOutputFolder } from "./output";
import { assertToolAvailable, runTool } from "./client";
import { FILE_MANAGER } from "./platform";
import { RequestError } from "./errors";
import type { ToolRequest } from "./tools";

const MAX_TEXT_LENGTH = 100_000;
const SCANNED_NOTE = "No text found: the PDF is probably scanned. Run ocr-pdf on it, then read the OCR result.";

type Confirmation = Awaited<ReturnType<Tool.Confirmation<unknown>>>;

/** Files the AI named. The Finder selection goes through get-finder-selection, so a confirmation covers exactly the files sent. */
export interface ResolvedFiles {
  files: string[];
  problem?: string;
}

export async function resolveFiles(paths: string[] | undefined, extensions: string[]): Promise<ResolvedFiles> {
  const named = (paths ?? []).map((path) => path.trim()).filter(Boolean);
  if (named.length === 0) {
    return {
      files: [],
      problem: `No file given. Call get-finder-selection to get the files selected in ${FILE_MANAGER}.`,
    };
  }
  const files = named.map(expandHome);
  const missing = files.filter((file) => !isAbsolute(file) || !existsSync(file) || !statSync(file).isFile());
  if (missing.length > 0) return { files: [], problem: `These files do not exist: ${missing.join(", ")}` };
  const unsupported = files.filter((file) => !extensions.includes(extname(file).toLowerCase()));
  if (unsupported.length > 0) {
    return { files: [], problem: `Unsupported files (expected ${extensions.join(", ")}): ${unsupported.join(", ")}` };
  }
  return { files };
}

/** Expands `~`, `~/…` and, on Windows, `~\…`. */
export function expandHome(path: string): string {
  if (path === "~") return homedir();
  return /^~[/\\]/.test(path) ? join(homedir(), path.slice(2)) : path;
}

function currentBackend(): Backend | undefined {
  try {
    return resolveBackend(getPreferenceValues<Preferences>());
  } catch {
    return undefined;
  }
}

/** Asks before sending files to Stirling Cloud, where they leave the computer and use credits. */
export async function cloudConfirmation(
  paths: string[] | undefined,
  extensions: string[],
  action: string,
): Promise<Confirmation> {
  if (currentBackend()?.kind !== "cloud") return undefined;
  const { files } = await resolveFiles(paths, extensions);
  if (files.length === 0) return undefined;
  return {
    message: `Send ${files.length === 1 ? "this file" : `these ${files.length} files`} to Stirling Cloud to ${action}? Each file uses at least one credit.`,
    info: [{ name: "Files", value: files.map((file) => basename(file)).join(", ") }],
  };
}

/** Runs the requests and describes the outcome for the AI. */
export async function runForAI(requests: ToolRequest[]) {
  let backend: Backend;
  let outputFolder: string | undefined;
  try {
    const preferences = getPreferenceValues<Preferences>();
    backend = resolveBackend(preferences);
    outputFolder = resolveOutputFolder(preferences);
  } catch (error) {
    return { error: (error as Error).message };
  }
  const outcome = await runBatch(backend, requests, { outputFolder });
  const summary = summarize(outcome);
  return {
    savedFiles: outcome.results.map((result) => result.path),
    ...(summary.success ? {} : { problem: summary.message ?? summary.title }),
  };
}

/** Runs one request into a temporary folder and returns the text of the result. */
export async function readResultText(request: ToolRequest) {
  let backend: Backend;
  try {
    backend = resolveBackend(getPreferenceValues<Preferences>());
  } catch (error) {
    return { error: (error as Error).message };
  }
  const folder = await mkdtemp(join(tmpdir(), "stirling-text-"));
  try {
    await assertToolAvailable(backend, request.endpoint);
    const { path } = await runTool(backend, request, { outputFolder: folder });
    const text = await readFile(path, "utf8");
    // Stirling writes `<image ...>` placeholders for page images, so a scanned PDF is not empty.
    if (!text.replace(/<image[^>]*>/g, "").trim()) return { text: "", note: SCANNED_NOTE };
    return text.length > MAX_TEXT_LENGTH
      ? { text: text.slice(0, MAX_TEXT_LENGTH), truncated: true, totalLength: text.length }
      : { text };
  } catch (error) {
    if (error instanceof RequestError && error.message.includes("empty file")) return { text: "", note: SCANNED_NOTE };
    return { error: (error as Error).message };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
