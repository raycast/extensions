import { FileKitError, type ErrorCode } from "../errors";
import { OSASCRIPT, spawnFile } from "../shell/run";

/**
 * Shared JXA helpers. A script body defines `main(input)`; its return value comes back as JSON.
 * Input goes in on stdin, so passwords and long path lists never show up in the process list.
 */
const PRELUDE = `ObjC.import("Foundation");
function readInput() {
  const data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  return JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding)));
}
function fail(code, message) { throw new Error("FK[" + code + "]" + message); }
function progress(fraction) {
  const line = $.NSString.stringWithString("\\u0001" + fraction + "\\n");
  $.NSFileHandle.fileHandleWithStandardOutput.writeData(line.dataUsingEncoding($.NSUTF8StringEncoding));
}
function str(value) { return value && !value.isNil() ? ObjC.unwrap(value) : ""; }
function fileURL(path) { return $.NSURL.fileURLWithPath(path); }
`;

const RUN = `
function run() {
  const result = main(readInput());
  return JSON.stringify(result === undefined ? null : result);
}`;

const CODES: readonly ErrorCode[] = ["password-required", "wrong-password", "not-supported", "command-failed"];

export interface JxaOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  onProgress?: (fraction: number) => void;
}

/** Turns osascript's "execution error: Error: FK[code]message (-2700)" into a FileKitError. */
export function jxaError(stderr: string): FileKitError {
  const match = /FK\[([a-z-]+)\](.*?)(?: \(-?\d+\))?\s*$/s.exec(stderr.trim());
  if (match) {
    const code = (CODES as readonly string[]).includes(match[1]) ? (match[1] as ErrorCode) : "command-failed";
    return new FileKitError(code, match[2].trim());
  }
  const plain = stderr
    .replace(/^.*execution error: (Error: )?/s, "")
    .replace(/ \(-?\d+\)\s*$/, "")
    .trim();
  return new FileKitError("command-failed", plain || "The macOS helper failed");
}

export async function runJxa<T>(body: string, input: unknown, options: JxaOptions = {}): Promise<T> {
  const lines: string[] = [];
  try {
    await spawnFile(OSASCRIPT, ["-l", "JavaScript", "-e", PRELUDE + body + RUN], {
      input: JSON.stringify(input),
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? 10 * 60 * 1000,
      onLine: (line) => {
        if (line.startsWith("\u0001")) {
          const f = Number(line.slice(1));
          if (Number.isFinite(f)) options.onProgress?.(Math.min(1, Math.max(0, f)));
        } else if (line.trim()) {
          lines.push(line);
        }
      },
    });
  } catch (error) {
    if (error instanceof FileKitError && (error.code === "aborted" || error.code === "timeout")) throw error;
    const stderr = (error as { stderr?: string }).stderr ?? (error instanceof Error ? error.message : String(error));
    throw jxaError(stderr);
  }
  const last = lines[lines.length - 1];
  if (last === undefined) throw new FileKitError("command-failed", "The macOS helper returned nothing");
  return JSON.parse(last) as T;
}
