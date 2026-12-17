import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import type { ChildProcess } from "node:child_process";

export type ProcessRequest = {
  promise: Promise<string>;
  cancel: () => void;
};

export type Capture = {
  htmlPath: string;
  pngPath: string;
  capturedAt: string;
  app?: string;
  windowTitle?: string;
  url?: string;
  agent?: { name?: string };
  note?: string;
  tags?: string[];
  text: string;
  excerpt?: string;
};

export type SearchReply = {
  captures: Capture[];
  totalMatches: number;
};

const SEARCH_LIMIT = 20;
const PROCESS_TIMEOUT_MS = 10_000;

export function searchArguments(query: string): string[] {
  return ["search", "--json", "--limit", String(SEARCH_LIMIT), "--", query];
}

export function requireSnaplog(exists: (path: string) => boolean = existsSync, home = homedir()): string {
  const candidates = [
    "/Applications/Snaplog.app/Contents/Resources/bin/snaplog",
    join(home, "Applications/Snaplog.app/Contents/Resources/bin/snaplog"),
  ];
  const executable = candidates.find(exists);
  if (!executable) throw new Error("Snaplog wasn't found in /Applications or ~/Applications.");
  return executable;
}

function errorFromStderr(stderr: string, fallback: string): string {
  const trimmed = stderr.trim();
  if (!trimmed) return fallback;
  try {
    const value: unknown = JSON.parse(trimmed);
    if (typeof value === "object" && value !== null && "error" in value) {
      const message = (value as { error?: unknown }).error;
      if (typeof message === "string" && message.length > 0) return message;
    }
  } catch {
    // Plain stderr is still useful when Snaplog could not return JSON.
  }
  return trimmed;
}

export function runProcess(executable: string, args: string[], execute: typeof execFile = execFile): ProcessRequest {
  let child: ChildProcess | undefined;
  let cancelled = false;
  const promise = new Promise<string>((resolve, reject) => {
    child = execute(
      executable,
      args,
      { encoding: "utf8", maxBuffer: 2 * 1024 * 1024, timeout: PROCESS_TIMEOUT_MS },
      (error, stdout, stderr) => {
        if (cancelled) {
          reject(new Error("Search cancelled."));
        } else if (error) {
          reject(new Error(errorFromStderr(String(stderr), error.message)));
        } else {
          resolve(String(stdout));
        }
      },
    );
  });
  return {
    promise,
    cancel: () => {
      cancelled = true;
      child?.kill("SIGTERM");
    },
  };
}

export function createLatestSearch(start: (query: string) => ProcessRequest) {
  let sequence = 0;
  let active: ProcessRequest | undefined;

  return {
    async run(query: string): Promise<SearchReply | undefined> {
      const current = ++sequence;
      active?.cancel();
      const request = start(query);
      active = request;
      try {
        const result = decodeSearch(await request.promise);
        return current === sequence ? result : undefined;
      } catch (error) {
        if (current !== sequence) return undefined;
        throw error;
      } finally {
        if (current === sequence) active = undefined;
      }
    },
    cancel(): void {
      sequence += 1;
      active?.cancel();
      active = undefined;
    },
  };
}

function parseJSON(output: string, message: string): unknown {
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(message);
  }
}

function objectValue(value: unknown, message: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(message);
  }
  return value as Record<string, unknown>;
}

function throwReplyError(value: Record<string, unknown>): void {
  if (typeof value.error === "string") throw new Error(value.error);
}

export function decodeSearch(output: string): SearchReply {
  const message = "Snaplog returned unreadable search results.";
  const value = objectValue(parseJSON(output, message), message);
  throwReplyError(value);
  if (!Array.isArray(value.captures) || !value.captures.every(isCapture)) {
    throw new Error(message);
  }
  const captures = value.captures;
  const totalMatches = typeof value.totalMatches === "number" ? value.totalMatches : captures.length;
  if (!Number.isInteger(totalMatches) || totalMatches < captures.length) throw new Error(message);
  return { captures, totalMatches };
}

function isCapture(value: unknown): value is Capture {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const capture = value as Record<string, unknown>;
  return (
    typeof capture.htmlPath === "string" &&
    typeof capture.pngPath === "string" &&
    typeof capture.capturedAt === "string" &&
    typeof capture.text === "string" &&
    optionalString(capture.app) &&
    optionalString(capture.windowTitle) &&
    optionalString(capture.url) &&
    optionalString(capture.note) &&
    optionalString(capture.excerpt) &&
    (capture.tags === undefined ||
      (Array.isArray(capture.tags) && capture.tags.every((tag) => typeof tag === "string"))) &&
    (capture.agent === undefined || isAgent(capture.agent))
  );
}

function optionalString(value: unknown): boolean {
  return value === undefined || typeof value === "string";
}

function isAgent(value: unknown): value is { name?: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return optionalString((value as Record<string, unknown>).name);
}

function availableCapturePath(capture: Capture, exists: (path: string) => boolean): string | undefined {
  if (exists(capture.pngPath)) return capture.pngPath;
  return exists(capture.htmlPath) ? capture.htmlPath : undefined;
}

export function quickLookPath(capture: Capture, exists: (path: string) => boolean = existsSync): string | undefined {
  return availableCapturePath(capture, exists);
}

export async function openSavedCapture(
  capture: Capture,
  exists: (path: string) => boolean,
  openPath: (path: string) => Promise<void>,
): Promise<void> {
  if (!exists(capture.htmlPath)) throw new Error("The saved screenshot page could not be found.");
  await openPath(capture.htmlPath);
}

export async function revealCapture(
  capture: Capture,
  exists: (path: string) => boolean,
  reveal: (path: string) => Promise<void>,
): Promise<void> {
  const path = availableCapturePath(capture, exists);
  if (!path) throw new Error("The saved screenshot could not be found.");
  await reveal(path);
}

export async function copyScreenshot(htmlPath: string, run: (args: string[]) => Promise<string>): Promise<void> {
  await run(["copy", "--json", "--", htmlPath]);
}

export async function copyCaptureText(
  htmlPath: string,
  run: (args: string[]) => Promise<string>,
  copy: (text: string) => Promise<void>,
): Promise<boolean> {
  const message = "Snaplog returned unreadable screenshot text.";
  const value = objectValue(parseJSON(await run(["show", "--json", "--", htmlPath]), message), message);
  throwReplyError(value);
  const capture = objectValue(value.capture, message);
  if (typeof capture.text !== "string") throw new Error(message);
  if (capture.text.length === 0) return false;
  await copy(capture.text);
  return true;
}
