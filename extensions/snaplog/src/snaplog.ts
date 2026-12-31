import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { execFile, spawn } from "node:child_process";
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
const MCP_PROTOCOL_VERSION = "2025-11-25";
const MAX_STDOUT_BUFFER_BYTES = 4 * 1024 * 1024;

export type SearchSession = {
  search: (query: string) => Promise<SearchReply | undefined>;
  close: () => void;
};

type SpawnLike = (command: string, args: string[], options: { stdio: ["pipe", "pipe", "ignore"] }) => ChildProcess;

export type SearchSessionOptions = {
  spawnProcess?: SpawnLike;
  resolveExecutable?: () => string;
  timeoutMs?: number;
};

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

export function requireSnaplogAppExecutable(exists: (path: string) => boolean = existsSync, home = homedir()): string {
  const candidates = [
    "/Applications/Snaplog.app/Contents/MacOS/Snaplog",
    join(home, "Applications/Snaplog.app/Contents/MacOS/Snaplog"),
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

export function createPersistentSearchSession(options: SearchSessionOptions = {}): SearchSession {
  const spawnProcess: SpawnLike = options.spawnProcess ?? ((command, args, opts) => spawn(command, args, opts));
  const resolveExecutable = options.resolveExecutable ?? (() => requireSnaplogAppExecutable());
  const timeoutMs = options.timeoutMs ?? PROCESS_TIMEOUT_MS;

  type PendingRPC = {
    timer: ReturnType<typeof setTimeout>;
    resolve: (reply: Record<string, unknown>) => void;
    reject: (error: Error) => void;
  };
  type QueuedSearch = {
    sequence: number;
    query: string;
    resolve: (reply: SearchReply | undefined) => void;
    reject: (error: Error) => void;
  };

  let closed = false;
  let latestSequence = 0;
  let nextId = 1;
  let child: ChildProcess | undefined;
  let initialized = false;
  let initializing = false;
  let inFlightSearch = false;
  let waiting: QueuedSearch | undefined;
  let activeSearch: QueuedSearch | undefined;
  let stdoutBuffer = "";
  const pending = new Map<number, PendingRPC>();

  function clearPending(settle: (entry: PendingRPC) => void): void {
    const entries = [...pending.values()];
    pending.clear();
    for (const entry of entries) {
      clearTimeout(entry.timer);
      settle(entry);
    }
  }

  function resetChild(kill: boolean): void {
    const current = child;
    child = undefined;
    initialized = false;
    initializing = false;
    inFlightSearch = false;
    stdoutBuffer = "";
    if (current) {
      if (kill) {
        current.stdin?.removeAllListeners?.();
        current.stdin?.on?.("error", () => {});
        current.stdin?.end();
        current.kill("SIGTERM");
      }
      current.removeAllListeners?.();
      current.stdout?.removeAllListeners?.();
      // Spawn and pipe errors can arrive after the session has moved on.
      current.on("error", () => {});
      current.stdout?.on("error", () => {});
    }
  }

  function failChild(error: Error): void {
    const wasInitialized = initialized;
    const failedSearch = activeSearch;
    activeSearch = undefined;
    resetChild(true);
    clearPending((entry) => entry.reject(error));
    if (closed) return;
    if (waiting) {
      if (wasInitialized) {
        dispatchNext();
      } else {
        const next = waiting;
        waiting = undefined;
        next.reject(error);
      }
    } else if (failedSearch && failedSearch.sequence === latestSequence) {
      failedSearch.reject(error);
    }
  }

  function writeMessage(message: Record<string, unknown>): void {
    const stdin = child?.stdin;
    if (!stdin) throw new Error("Snaplog search process is unavailable.");
    stdin.write(`${JSON.stringify(message)}\n`);
  }

  function sendRequest(method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        failChild(new Error("Snaplog search timed out."));
      }, timeoutMs);
      pending.set(id, { timer, resolve, reject });
      try {
        writeMessage({ jsonrpc: "2.0", id, method, params });
      } catch (error) {
        const failure = error instanceof Error ? error : new Error(String(error));
        clearTimeout(timer);
        pending.delete(id);
        failChild(failure);
        reject(failure);
      }
    });
  }

  function handleLine(rawLine: string): void {
    const line = rawLine.trim();
    if (!line) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return;
    const message = parsed as Record<string, unknown>;
    if (typeof message.id !== "number") return;
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    entry.resolve(message);
  }

  function startChild(): boolean {
    if (child) return true;
    let executable: string;
    try {
      executable = resolveExecutable();
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      const next = waiting;
      waiting = undefined;
      if (next) next.reject(failure);
      return false;
    }
    const spawned = spawnProcess(executable, ["--mcp"], { stdio: ["pipe", "pipe", "ignore"] });
    child = spawned;
    initialized = false;
    initializing = false;
    stdoutBuffer = "";

    const onError = (error: Error) => {
      if (child === spawned && !closed) {
        failChild(error);
      }
    };
    spawned.on("error", onError);
    spawned.stdin?.on?.("error", onError);
    spawned.stdout?.on("error", onError);
    spawned.stdout?.setEncoding?.("utf8");
    spawned.stdout?.on("data", (chunk: string | Buffer) => {
      if (child !== spawned) return;
      stdoutBuffer += String(chunk);
      if (stdoutBuffer.length > MAX_STDOUT_BUFFER_BYTES) {
        failChild(new Error("Snaplog returned unreadable search results."));
        return;
      }
      let newlineIndex = stdoutBuffer.indexOf("\n");
      while (newlineIndex !== -1) {
        const line = stdoutBuffer.slice(0, newlineIndex);
        stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
        handleLine(line);
        if (child !== spawned) return;
        newlineIndex = stdoutBuffer.indexOf("\n");
      }
    });
    spawned.stdout?.on("end", () => {
      if (child === spawned && !closed) {
        failChild(new Error("Snaplog search exited unexpectedly."));
      }
    });
    spawned.on("exit", () => {
      if (child === spawned && !closed) {
        failChild(new Error("Snaplog search exited unexpectedly."));
      }
    });
    return true;
  }

  function decodeMCPResult(message: Record<string, unknown>): SearchReply {
    if (typeof message.error === "object" && message.error !== null) {
      const text = (message.error as { message?: unknown }).message;
      throw new Error(typeof text === "string" && text.length > 0 ? text : "Snaplog search failed.");
    }
    const fallback = "Snaplog returned unreadable search results.";
    const result = objectValue(message.result, fallback);
    const firstContent = Array.isArray(result.content) ? result.content[0] : undefined;
    const textContent =
      typeof firstContent === "object" &&
      firstContent !== null &&
      typeof (firstContent as { text?: unknown }).text === "string"
        ? (firstContent as { text: string }).text
        : undefined;
    if (result.isError === true) {
      throw new Error(textContent?.trim() || "Snaplog search failed.");
    }
    if (result.structuredContent !== undefined) {
      return decodeSearchObject(result.structuredContent);
    }
    if (textContent !== undefined) {
      return decodeSearch(textContent);
    }
    throw new Error(fallback);
  }

  function dispatchNext(): void {
    if (closed || initializing || inFlightSearch || !waiting) return;
    if (!startChild()) return;

    if (!initialized) {
      initializing = true;
      const spawningChild = child;
      void sendRequest("initialize", {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "raycast", title: "Raycast" },
      })
        .then((reply) => {
          if (closed || child !== spawningChild) return;
          if (typeof reply.error === "object" && reply.error !== null) {
            const text = (reply.error as { message?: unknown }).message;
            throw new Error(typeof text === "string" && text.length > 0 ? text : "Snaplog search failed.");
          }
          writeMessage({ jsonrpc: "2.0", method: "notifications/initialized" });
          initialized = true;
          initializing = false;
          dispatchNext();
        })
        .catch((error: unknown) => {
          if (closed || child !== spawningChild) return;
          failChild(error instanceof Error ? error : new Error(String(error)));
        });
      return;
    }

    const request = waiting;
    waiting = undefined;
    if (request.sequence !== latestSequence) {
      request.resolve(undefined);
      return;
    }
    inFlightSearch = true;
    activeSearch = request;
    const args: Record<string, unknown> = { limit: SEARCH_LIMIT };
    if (request.query.length > 0) args.query = request.query;
    const currentChild = child;

    void sendRequest("tools/call", { name: "search_captures", arguments: args })
      .then((reply) => {
        if (closed || child !== currentChild) return;
        const decoded = decodeMCPResult(reply);
        inFlightSearch = false;
        if (activeSearch === request) activeSearch = undefined;
        if (request.sequence === latestSequence) {
          request.resolve(decoded);
        } else {
          request.resolve(undefined);
        }
        dispatchNext();
      })
      .catch((error: unknown) => {
        if (closed || child !== currentChild) return;
        inFlightSearch = false;
        if (activeSearch === request) activeSearch = undefined;
        if (request.sequence === latestSequence) {
          request.reject(error instanceof Error ? error : new Error(String(error)));
        } else {
          request.resolve(undefined);
        }
        dispatchNext();
      });
  }

  return {
    search(query: string): Promise<SearchReply | undefined> {
      if (closed) return Promise.resolve(undefined);
      const sequence = ++latestSequence;
      if (waiting) {
        waiting.resolve(undefined);
        waiting = undefined;
      }
      if (activeSearch) {
        const superseded = activeSearch;
        activeSearch = undefined;
        superseded.resolve(undefined);
      }
      return new Promise<SearchReply | undefined>((resolve, reject) => {
        waiting = { sequence, query, resolve, reject };
        dispatchNext();
      });
    },
    close(): void {
      if (closed) return;
      closed = true;
      latestSequence += 1;
      if (waiting) {
        waiting.resolve(undefined);
        waiting = undefined;
      }
      if (activeSearch) {
        const current = activeSearch;
        activeSearch = undefined;
        current.resolve(undefined);
      }
      clearPending(() => {});
      resetChild(true);
    },
  };
}

function decodeSearchObject(raw: unknown): SearchReply {
  const message = "Snaplog returned unreadable search results.";
  const value = objectValue(raw, message);
  throwReplyError(value);
  if (!Array.isArray(value.captures) || !value.captures.every(isCapture)) {
    throw new Error(message);
  }
  const captures = value.captures;
  const totalMatches = typeof value.totalMatches === "number" ? value.totalMatches : captures.length;
  if (!Number.isInteger(totalMatches) || totalMatches < captures.length) throw new Error(message);
  return { captures, totalMatches };
}

export function decodeSearch(output: string): SearchReply {
  const message = "Snaplog returned unreadable search results.";
  return decodeSearchObject(parseJSON(output, message));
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
