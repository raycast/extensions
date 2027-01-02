import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { SummaryResult, localDateString, parseSummary } from "./summary";

/**
 * The private socket PeakTock serves while it runs. PeakTock creates it with
 * mode 0600 in a 0700 folder and answers only processes of the same user. It
 * holds no data, and PeakTock removes it on quit. The extension keeps no stats
 * and no sharing decision on disk: the running PeakTock owns that decision in
 * memory. See docs/specs/2026-12-10-raycast-widget-plan.md.
 */
export const SOCKET_PATH = join(homedir(), "Library", "Application Support", "PeakTock Raycast", "peaktock.sock");

/**
 * The three requests of protocol version 2, one line each. Version 2 is the
 * first with app-owned sharing. An earlier draft PeakTock answered version 1
 * `today` without Connect; it rejects these lines with `unsupportedVersion`.
 */
export const REQUEST_LINES = {
  today: '{"v":2,"op":"today"}\n',
  connect: '{"v":2,"op":"connect"}\n',
  disconnect: '{"v":2,"op":"disconnect"}\n',
} as const;
export type Operation = keyof typeof REQUEST_LINES;

/** Total time for connect, request and reply. */
export const REQUEST_TIMEOUT_MS = 2_000;

/** A real reply is under 400 bytes. A much longer one is not from PeakTock. */
const MAX_REPLY_BYTES = 16 * 1024;

type LineResult = { kind: "line"; line: string } | { kind: "notRunning" } | { kind: "unavailable" };

/**
 * Sends one request and resolves with the first reply line. Never rejects.
 * An abort closes the socket at once and resolves `unavailable`; a reply that
 * arrives later is never read.
 */
function requestLine(path: string, operation: Operation, timeoutMs: number, signal?: AbortSignal): Promise<LineResult> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ kind: "unavailable" });
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const socket = createConnection({ path });

    const onAbort = () => finish({ kind: "unavailable" });
    const finish = (result: LineResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      socket.destroy();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ kind: "unavailable" }), timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });

    socket.once("connect", () => socket.write(REQUEST_LINES[operation]));
    socket.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
      size += chunk.length;
      const received = Buffer.concat(chunks);
      const newline = received.indexOf(0x0a);
      // The cap holds even when the newline arrives in the chunk that crosses it.
      if (newline >= MAX_REPLY_BYTES || (newline < 0 && size > MAX_REPLY_BYTES)) {
        finish({ kind: "unavailable" });
      } else if (newline >= 0) {
        finish({ kind: "line", line: received.subarray(0, newline).toString("utf8") });
      }
    });
    // Closed before a complete line.
    socket.on("close", () => finish({ kind: "unavailable" }));
    socket.on("error", (error: NodeJS.ErrnoException) => {
      // No socket, or a socket nothing answers on: PeakTock is not running.
      const notRunning = error.code === "ENOENT" || error.code === "ECONNREFUSED";
      finish(notRunning ? { kind: "notRunning" } : { kind: "unavailable" });
    });
  });
}

/** Longest reply line accepted, newline excluded. Exported for tests. */
export const MAX_REPLY_LINE_BYTES = MAX_REPLY_BYTES;

/** PeakTock's answer to `today`: stats, an empty state, or sharing is off. */
export type TodayReply = SummaryResult | { kind: "notConnected" };

function errorReply(line: string): { error: unknown; v: unknown } | undefined {
  try {
    const json: unknown = JSON.parse(line);
    if (typeof json === "object" && json !== null && !Array.isArray(json) && "error" in json) {
      return json as { error: unknown; v: unknown };
    }
  } catch {
    // parseSummary reports invalid JSON.
  }
  return undefined;
}

/** An older PeakTock answers `{"error":"unsupportedVersion","v":1}`; a current one would say `"v":2`. */
function isUnsupportedVersion(failure: { error: unknown; v: unknown }): boolean {
  return failure.error === "unsupportedVersion" && (failure.v === 1 || failure.v === 2);
}

/**
 * Reads one reply line to `today`. An error line is never read as stats.
 * `{"error":"notConnected","v":2}` means PeakTock's sharing is off. Only a
 * versioned `unsupportedVersion` error means PeakTock speaks a different
 * protocol version ("Update needed"); every other error line is "unavailable".
 */
export function parseReply(line: string, today: string): TodayReply {
  const failure = errorReply(line);
  if (failure) {
    if (failure.v === 2 && failure.error === "notConnected") return { kind: "notConnected" };
    return { kind: "empty", reason: isUnsupportedVersion(failure) ? "unknownSchema" : "unavailable" };
  }
  return parseSummary(line, today);
}

/** Asks PeakTock for today's stats over its socket. Never throws. */
export async function requestToday(
  path: string = SOCKET_PATH,
  now: () => Date = () => new Date(),
  timeoutMs: number = REQUEST_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<TodayReply> {
  const result = await requestLine(path, "today", timeoutMs, signal);
  if (result.kind === "notRunning") return { kind: "empty", reason: "notRunning" };
  if (result.kind === "unavailable") return { kind: "empty", reason: "unavailable" };
  return parseReply(result.line, localDateString(now()));
}

/**
 * PeakTock's answer to Connect or Disconnect. `confirmed` only when PeakTock
 * replied with exactly the sharing state that was asked for. `updateNeeded`
 * when PeakTock speaks another protocol version.
 */
export type SharingReply = "confirmed" | "notRunning" | "updateNeeded" | "failed";

/** Asks PeakTock to turn sharing on (`connect`) or off (`disconnect`). Never throws. */
export async function requestSharing(
  operation: "connect" | "disconnect",
  path: string = SOCKET_PATH,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<SharingReply> {
  const result = await requestLine(path, operation, timeoutMs);
  if (result.kind === "notRunning") return "notRunning";
  if (result.kind === "unavailable") return "failed";
  const expected = `{"sharing":"${operation === "connect" ? "on" : "off"}","v":2}`;
  if (result.line === expected) return "confirmed";
  const failure = errorReply(result.line);
  return failure && isUnsupportedVersion(failure) ? "updateNeeded" : "failed";
}
