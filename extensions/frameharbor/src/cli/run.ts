import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { DecodeError, Decoder } from "./decode";
import { errorDocument } from "./documents";
import { CliError } from "./errors";

// `show` lists every file of an ingest, which passes Node's 1 MB default at a few thousand files.
const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;

export async function runJson<T>(
  binary: string,
  args: string[],
  decoder: Decoder<T>,
  signal?: AbortSignal,
): Promise<T> {
  const { stdout, stderr, failure } = await capture(binary, args, signal);
  // `plan` and `verify` exit 1 when they find problems and still print a full
  // document, so stdout decides and the exit code only matters without one.
  if (stdout.trim() === "") throw failureWithoutOutput(failure, stderr);
  return decodeOutput(stdout, decoder);
}

export async function streamJson<T>(
  binary: string,
  args: string[],
  decoder: Decoder<T>,
  onEvent: (event: T) => void,
  signal?: AbortSignal,
): Promise<void> {
  const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"], signal });
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
  const closed = new Promise<Error | null>((resolve) => {
    let failure: Error | null = null;
    child.once("error", (error) => (failure = error));
    child.once("close", () => resolve(failure));
  });

  let events = 0;
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      if (line.trim() === "") continue;
      onEvent(decodeOutput(line, decoder));
      events += 1;
    }
  } catch (error) {
    child.kill();
    throw error;
  }
  const failure = await closed;
  signal?.throwIfAborted();
  if (failure || events === 0) throw failureWithoutOutput(failure, stderr);
}

export function decodeOutput<T>(text: string, decoder: Decoder<T>): T {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new CliError("bad_output", "The output was not JSON.");
  }
  try {
    if (isErrorDocument(value)) {
      const { error } = errorDocument(value, "");
      throw new CliError(error.code, error.message, error.problems ?? []);
    }
    return decoder(value, "");
  } catch (error) {
    if (error instanceof DecodeError) throw new CliError("bad_output", `${error.message}.`);
    throw error;
  }
}

// Reports and layout checks also have an `error` field, but theirs is text or null.
function isErrorDocument(value: unknown): boolean {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  return typeof value.error === "object" && value.error !== null;
}

interface Captured {
  stdout: string;
  stderr: string;
  failure: Error | null;
}

function capture(binary: string, args: string[], signal?: AbortSignal): Promise<Captured> {
  return new Promise((resolve, reject) => {
    execFile(binary, args, { signal, maxBuffer: MAX_OUTPUT_BYTES, encoding: "utf8" }, (failure, stdout, stderr) => {
      if (failure?.name === "AbortError") reject(failure);
      else resolve({ stdout, stderr, failure });
    });
  });
}

function failureWithoutOutput(failure: Error | null, stderr: string): CliError {
  const code = failure && "code" in failure ? failure.code : undefined;
  if (typeof code === "string") return new CliError("not_runnable", failure?.message ?? code);
  const message = stderr.trim().replace(/^error: /, "");
  return new CliError("bad_output", message || "The command ended without any output.");
}
