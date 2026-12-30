// Runs the calendar helper and turns its errors into exceptions. Its exit codes and errors are listed in
// swift/Sources/CalendarHelper/Output.swift. No Raycast APIs here, so the tests run in plain Node.
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { stopChild } from "./stop-child";

const execFileAsync = promisify(execFile);

/**
 * Raised when the helper ran but has no calendar access, rather than returning no calendars.
 * "notAsked": macOS hasn't asked yet, and the helper was told not to.
 */
export class CalendarAccessError extends Error {
  readonly kind: "denied" | "timeout" | "notAsked";
  constructor(kind: CalendarAccessError["kind"], message: string) {
    super(message);
    this.name = "CalendarAccessError";
    this.kind = kind;
  }
}

type Failed = { ok: false; error: "denied" | "timeout" | "notAsked" | "usage" | "internal"; message?: string };

const ACCESS_MESSAGES = {
  denied: "Grant Raycast calendar access in System Settings › Privacy & Security › Calendars.",
  timeout: "EventKit did not respond in time.",
  notAsked: "Raycast hasn't asked for calendar access yet.",
};

/** Runs one of the helper's functions and returns what it printed. Throws what went wrong. */
export async function readHelper<T extends object>(bin: string, args: string[], timeout: number): Promise<T> {
  let stdout: string;
  try {
    // A long search's events can pass Node's own limit of 1 MB.
    ({ stdout } = await execFileAsync(bin, args, { timeout, maxBuffer: 32 * 1024 * 1024 }));
  } catch (e) {
    // Non-zero exit still carries the JSON envelope on stdout.
    const payload = (e as { stdout?: string }).stdout;
    if (!payload) throw e;
    stdout = payload;
  }
  const parsed = JSON.parse(stdout) as ({ ok: true } & T) | Failed;
  if (parsed.ok) return parsed;
  const { error, message } = parsed as Failed;
  if (error === "denied" || error === "timeout" || error === "notAsked") {
    throw new CalendarAccessError(error, message ?? ACCESS_MESSAGES[error]);
  }
  throw new Error(message ?? `The calendar helper failed (${error})`);
}

/**
 * Asks for calendar access: macOS shows its dialog if it hasn't yet. Resolves once access is given, and
 * throws a CalendarAccessError if it's refused ("denied") or not answered within `seconds` ("timeout").
 */
export async function askForAccess(bin: string, seconds: number): Promise<void> {
  try {
    await readHelper(bin, ["requestAccess", String(seconds)], (seconds + 2) * 1000);
  } catch (e) {
    if ((e as { killed?: boolean }).killed) throw new CalendarAccessError("timeout", ACCESS_MESSAGES.timeout);
    throw e;
  }
}

/**
 * Runs the helper's `watch` and calls `onChange` whenever the calendar database changes. Returns a
 * stop function. The helper also exits by itself when this process goes away (its stdin closes), and
 * right away when it has no access.
 */
export function watchHelper(bin: string, mayAsk: boolean, onChange: () => void): () => void {
  let child: ChildProcess;
  try {
    // A binary that exists but can't run (ENOEXEC) throws here rather than emitting "error".
    child = spawn(bin, ["watch", String(mayAsk)], { stdio: ["pipe", "pipe", "ignore"] });
  } catch {
    return () => undefined;
  }
  child.on("error", () => undefined);
  child.stdout?.on("data", (d: Buffer) => {
    if (d.toString().includes("changed")) onChange();
  });
  return () => {
    child.stdin?.end();
    stopChild(child);
  };
}
