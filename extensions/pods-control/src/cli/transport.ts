import { execFile, type ExecFileOptions } from "child_process";
import { findCliPath } from "./discovery";
import { CliError, ERROR_MESSAGES, toErrorCode, type CliDiagnostics, type CliProcessFailureKind } from "./errors";
import { parseCliPayload } from "./protocol";
import type { CliPayload } from "./types";

// Allow time for the device to settle before the CLI confirms a change.
const CLI_TIMEOUT_MS = 15000;
const CLI_KILL_GRACE_MS = 2000;
const CLI_MAX_BUFFER_BYTES = 64 * 1024;
const CLI_DIAGNOSTIC_LIMIT = 4096;
const CLI_TOKEN_LIMIT = 80;

interface ExecError extends Error {
  code?: number | string | null;
  killed?: boolean;
  signal?: string | number | null;
}

interface ExecFileResult {
  stdout: string;
  stderr: string;
  error: ExecError | null;
  timedOut: boolean;
}

function outputString(output: unknown): string {
  return typeof output === "string" ? output : String(output ?? "");
}

function execFileAsync(file: string, args: string[], options: ExecFileOptions): Promise<ExecFileResult> {
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
    let killTimer: ReturnType<typeof setTimeout> | undefined;

    const finish = (error: ExecError | null, stdout: unknown, stderr: unknown) => {
      if (settled) return;
      settled = true;
      if (timeoutTimer) clearTimeout(timeoutTimer);
      if (killTimer) clearTimeout(killTimer);
      resolve({ stdout: outputString(stdout), stderr: outputString(stderr), error, timedOut });
    };

    try {
      const { timeout, ...execOptions } = options;
      const child = execFile(file, args, { ...execOptions, encoding: "utf-8" }, (error, stdout, stderr) => {
        finish(error as ExecError | null, stdout, stderr);
      });

      // Track our own timeout to distinguish it from an external signal.
      if (!settled && typeof timeout === "number" && timeout > 0) {
        timeoutTimer = setTimeout(() => {
          timedOut = true;
          child?.kill("SIGTERM");
          killTimer = setTimeout(() => {
            if (!settled) child?.kill("SIGKILL");
          }, CLI_KILL_GRACE_MS);
        }, timeout);
      }
    } catch (error) {
      finish(error as ExecError, "", "");
    }
  });
}

function boundedText(value: string, limit: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit)}…`;
}

function isMaxBufferError(error: ExecError): boolean {
  return error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" || /maxbuffer/i.test(error.message);
}

function processFailureKind(error: ExecError, timedOut: boolean): CliProcessFailureKind {
  if (isMaxBufferError(error)) return "max-buffer";
  if (timedOut) return "timeout";
  if (error.killed === true || (error.signal !== null && error.signal !== undefined)) return "killed";
  return "process";
}

function diagnosticsFor(
  error: ExecError,
  stderr: string,
  timedOut: boolean,
  payload: CliPayload | null,
): CliDiagnostics {
  return {
    kind: processFailureKind(error, timedOut),
    stderr: boundedText(stderr, CLI_DIAGNOSTIC_LIMIT),
    exitCode: typeof error.code === "number" || typeof error.code === "string" ? error.code : null,
    signal:
      typeof error.signal === "number" || typeof error.signal === "string"
        ? error.signal
        : payload?.result === "interrupted"
          ? payload.signal
          : null,
  };
}

function diagnosticsMessage(diagnostics: CliDiagnostics): string {
  const details: string[] = [];
  if (diagnostics.exitCode !== null) details.push(`Exit status: ${diagnostics.exitCode}`);
  if (diagnostics.signal !== null) details.push(`Signal: ${diagnostics.signal}`);
  if (diagnostics.stderr) details.push(`stderr: ${diagnostics.stderr}`);
  return details.join("\n");
}

function withDiagnostics(lead: string, diagnostics: CliDiagnostics | null): string {
  const details = diagnostics ? diagnosticsMessage(diagnostics) : "";
  return details ? `${lead}\n\nCLI diagnostics:\n${details}` : lead;
}

function processFailureMessage(diagnostics: CliDiagnostics): string {
  const base =
    diagnostics.kind === "timeout"
      ? "The pods-control CLI timed out."
      : diagnostics.kind === "max-buffer"
        ? "The pods-control CLI produced too much output."
        : diagnostics.kind === "killed"
          ? `The pods-control CLI was terminated${diagnostics.signal === null ? "" : ` by ${diagnostics.signal}`}.`
          : ERROR_MESSAGES.unknown;
  return withDiagnostics(base, diagnostics);
}

function unknownTokenMessage(payloadError: string | undefined, diagnostics: CliDiagnostics | null): string {
  const token = payloadError ? boundedText(payloadError, CLI_TOKEN_LIMIT) : "";
  const lead = token ? `The pods-control CLI reported "${token}".` : ERROR_MESSAGES.unknown;
  return withDiagnostics(lead, diagnostics);
}

function invalidResponse(payload: CliPayload | null = null, diagnostics: CliDiagnostics | null = null): never {
  const message = withDiagnostics(ERROR_MESSAGES["invalid-response"], diagnostics);
  throw new CliError("invalid-response", payload, message, diagnostics);
}

export async function runCli(args: string[]): Promise<CliPayload> {
  const cliPath = findCliPath();
  if (!cliPath) {
    throw new CliError("not-installed");
  }

  const { stdout, stderr, error, timedOut } = await execFileAsync(cliPath, [...args, "--json"], {
    timeout: CLI_TIMEOUT_MS,
    maxBuffer: CLI_MAX_BUFFER_BYTES,
  });
  const rawResponse = stdout.trim();
  const payload = parseCliPayload(stdout, args);

  if (error) {
    const diagnostics = diagnosticsFor(error, stderr, timedOut, payload);

    // Partial output from an interrupted process cannot confirm a result.
    if (diagnostics.kind === "timeout" || diagnostics.kind === "max-buffer" || diagnostics.kind === "killed") {
      throw new CliError("unknown", payload, processFailureMessage(diagnostics), diagnostics);
    }

    if (rawResponse && !payload) invalidResponse(null, diagnostics);

    if (payload?.result === "no-op") {
      throw new CliError("no-op", payload, undefined, diagnostics);
    }
    if (payload?.result === "interrupted") {
      throw new CliError("unknown", payload, processFailureMessage({ ...diagnostics, kind: "killed" }), diagnostics);
    }
    if (payload?.result === "error") {
      const code = toErrorCode(payload.error);
      if (code === "unknown") {
        throw new CliError(code, payload, unknownTokenMessage(payload.error, diagnostics), diagnostics);
      }
      const message = ERROR_MESSAGES[code];
      throw new CliError(code, payload, message, diagnostics, withDiagnostics(message, diagnostics));
    }

    throw new CliError("unknown", null, processFailureMessage(diagnostics), diagnostics);
  }

  if (!payload) invalidResponse();
  if (payload.result === "no-op") {
    throw new CliError("no-op", payload);
  }
  if (payload.result === "interrupted") {
    throw new CliError("unknown", payload, `The pods-control CLI was interrupted by signal ${payload.signal}.`);
  }
  if (payload.result !== "ok") {
    const code = toErrorCode(payload.error);
    throw new CliError(code, payload, code === "unknown" ? unknownTokenMessage(payload.error, null) : undefined);
  }

  return payload;
}
