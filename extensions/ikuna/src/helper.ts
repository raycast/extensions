import { access, constants as fsConstants } from "node:fs/promises";
import { join } from "node:path";

export const REQUEST_TIMEOUT_MS = 30_000;
export const TIMEOUT_CODE = "timeout";
export const TIMEOUT_TITLE = "Ikuna Didn't Respond";
export const TIMEOUT_MESSAGE =
  "Ikuna didn't respond within 30 seconds. Make sure Ikuna is open, then try again. If it keeps happening, the details below can help us find the cause.";
export const MAX_STDOUT_LINE_BYTES = 1_048_576;
export const OVERSIZE_CODE = "stdout_line_too_large";
export const HELPER_MISSING_CODE = "helper_missing";
export const HELPER_MISSING_TITLE = "Ikuna Helper Missing";
export const HELPER_MISSING_MESSAGE =
  "This extension's Ikuna helper is missing. Reinstall the extension from the Raycast Store, then try again.";

export function resolveHelperPath(assetsPath: string): string {
  return join(assetsPath, "ikuna-mcp", "bin", "ikuna-mcp.mjs");
}

export function helperLaunchArgs(execPath: string, helperPath: string): { command: string; args: string[] } {
  return { command: execPath, args: [helperPath] };
}

export function formatTimeoutMessage(errorOutput = ""): string {
  const detail = prefixStripHelperOutput(errorOutput);
  return detail ? `${TIMEOUT_MESSAGE}\n${detail}` : TIMEOUT_MESSAGE;
}

export function controlSuccessTitle(message?: string, fallback = "Done."): string {
  return message ? message : fallback;
}

export function controlResultPresentation(
  result: { status?: string; message?: string; warnings?: string[] },
  fallbackSuccessTitle = "Done.",
): {
  failure: boolean;
  title: string;
  message?: string;
} {
  if (result.status === "failed") {
    return {
      failure: true,
      title: "Ikuna could not complete the command",
      message: result.message,
    };
  }
  const warning = result.warnings?.filter(Boolean).join(" ");
  return {
    failure: Boolean(warning),
    title: controlSuccessTitle(result.message, fallbackSuccessTitle),
    message: warning || undefined,
  };
}

export function prefixStripHelperOutput(text = ""): string {
  return text
    .split(/\r?\n/)
    .filter((line) => !/started;\s*bridging/i.test(line))
    .map((line) => line.replace(/^\[ikuna-mcp]\s*/, ""))
    .join("\n")
    .trim();
}

export async function assertHelperReadable(
  helperPath: string,
  accessFn: (path: string, mode?: number) => Promise<void> = access,
): Promise<void> {
  try {
    await accessFn(helperPath, fsConstants.R_OK);
  } catch {
    throw Object.assign(new Error(HELPER_MISSING_MESSAGE), { code: HELPER_MISSING_CODE });
  }
}

export function attachCappedLineReader(
  readable: NodeJS.ReadableStream,
  onLine: (line: string) => void,
  onOversize: () => void,
): void {
  let buffer = "";
  let stopped = false;
  readable.setEncoding("utf8");
  readable.on("data", (chunk: string) => {
    if (stopped) return;
    buffer += chunk;
    while (!stopped) {
      const newline = buffer.indexOf("\n");
      if (newline === -1) {
        if (Buffer.byteLength(buffer, "utf8") > MAX_STDOUT_LINE_BYTES) {
          buffer = "";
          stopped = true;
          onOversize();
        }
        break;
      }
      const rawLine = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
      if (Buffer.byteLength(line, "utf8") > MAX_STDOUT_LINE_BYTES) {
        buffer = "";
        stopped = true;
        onOversize();
        break;
      }
      onLine(line);
    }
  });
  readable.on("end", () => {
    if (stopped || buffer.length === 0) return;
    if (Buffer.byteLength(buffer, "utf8") > MAX_STDOUT_LINE_BYTES) {
      buffer = "";
      onOversize();
      return;
    }
    const line = buffer.endsWith("\r") ? buffer.slice(0, -1) : buffer;
    buffer = "";
    onLine(line);
  });
}
