import { environment } from "@raycast/api";
import { getErrorString } from "~/utils/errors";
import { captureException as captureExceptionRaycast } from "@raycast/api";

type Log = {
  message: string;
  error: unknown;
};

const _exceptions = {
  logs: new Map<Date, Log>(),
  set: (message: string, error?: unknown): void => {
    capturedExceptions.logs.set(new Date(), { message, error });
  },
  clear: (): void => capturedExceptions.logs.clear(),
  toString: (): string => {
    let str = "";
    capturedExceptions.logs.forEach((log, date) => {
      if (str.length > 0) str += "\n\n";
      str += `[${date.toISOString()}] ${log.message}`;
      if (log.error) str += `: ${getErrorString(log.error)}`;
    });

    return str;
  },
};

export const capturedExceptions = Object.freeze(_exceptions);

type CaptureExceptionOptions = {
  captureToRaycast?: boolean;
};

export const captureException = (
  description: string | Falsy | (string | Falsy)[],
  error: unknown,
  options?: CaptureExceptionOptions
) => {
  const { captureToRaycast = false } = options ?? {};
  const desc = Array.isArray(description) ? description.filter(Boolean).join(" ") : description || "Captured exception";
  // CLI failures include command arguments and captured streams. Keep those out of shared diagnostics.
  const diagnostic = error instanceof Error && error.name === "ExecaError" ? new Error("Bitwarden CLI failed") : error;
  capturedExceptions.set(desc, diagnostic);
  if (environment.isDevelopment) {
    console.error(desc, diagnostic);
  } else if (captureToRaycast) {
    captureExceptionRaycast(diagnostic);
  }
};

export const debugLog = (...args: any[]) => {
  if (!environment.isDevelopment) return;
  console.debug(...args);
};
