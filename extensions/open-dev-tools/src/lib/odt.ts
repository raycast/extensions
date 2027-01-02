import { getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const DOWNLOAD_URL =
  "https://github.com/jack2000-dev/open-dev-tools/releases";
export const HOMEBREW_INSTALL_CMD =
  "brew tap jack2000-dev/tap && brew install --cask open-dev-tools";
export const MAX_BUFFER_BYTES = 10 * 1024 * 1024;
export const EXEC_TIMEOUT_MS = 10_000;

export class OdtNotFoundError extends Error {
  constructor(message?: string) {
    super(
      message ??
        "Open Dev Tools CLI (`odt`) was not found. Install Open Dev Tools via Homebrew (`brew tap jack2000-dev/tap && brew install --cask open-dev-tools`), download the `.dmg` from GitHub Releases, or set a custom `odt` binary path in Extension Preferences.",
    );
    this.name = "OdtNotFoundError";
  }
}

export class OdtInvalidBinaryError extends OdtNotFoundError {
  constructor(path: string, reason: string) {
    super(
      `Custom \`odt\` binary path is invalid (\`${path}\`): ${reason}. Update **Custom odt Binary Path** in Extension Preferences or clear it to use the default Homebrew / Applications path.`,
    );
    this.name = "OdtInvalidBinaryError";
  }
}

function validateExecutableFile(candidate: string): string | null {
  let target = candidate;
  try {
    const st = statSync(target);
    if (st.isDirectory() && target.toLowerCase().endsWith(".app")) {
      target = join(target, "Contents", "MacOS", "odt");
    }
    const finalStat = statSync(target);
    if (!finalStat.isFile()) {
      return null;
    }
    accessSync(target, constants.X_OK);
    return target;
  } catch {
    return null;
  }
}

export function resolveOdtBinary(): { bin: string; isCustom: boolean } {
  const prefs = getPreferenceValues<Preferences>();
  const customPath = prefs.odtPath?.trim();

  if (customPath) {
    const resolved = validateExecutableFile(customPath);
    if (!resolved) {
      throw new OdtInvalidBinaryError(
        customPath,
        "file does not exist or is not executable",
      );
    }
    return { bin: resolved, isCustom: true };
  }

  const candidatePaths = [
    process.env.ODT_BIN?.trim(),
    "/opt/homebrew/bin/odt",
    "/usr/local/bin/odt",
    "/Applications/OpenDevTools.app/Contents/MacOS/odt",
    join(homedir(), "Applications/OpenDevTools.app/Contents/MacOS/odt"),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidatePaths) {
    const resolved = validateExecutableFile(candidate);
    if (resolved) {
      return { bin: resolved, isCustom: false };
    }
  }
  throw new OdtNotFoundError();
}

function describeExecFailure(err: NodeJS.ErrnoException): string {
  if (err.code === "ENOENT") return "binary not found";
  if (err.code === "EACCES") return "permission denied (not executable)";
  if (err.code === "EPERM") {
    return "blocked by macOS security policy (launch Open Dev Tools once from Applications)";
  }
  if (typeof err.code === "number") return `exited with status ${err.code}`;
  return "process execution failed";
}

export async function evalOdt<T extends { ok: boolean; error?: string }>(
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const { bin, isCustom } = resolveOdtBinary();
  const inputJson = JSON.stringify(payload);

  const stdout = await new Promise<string>((resolve, reject) => {
    const child = execFile(
      bin,
      ["eval"],
      {
        encoding: "utf8",
        maxBuffer: MAX_BUFFER_BYTES,
        timeout: EXEC_TIMEOUT_MS,
        signal,
      },
      (err, out) => {
        if (err) {
          const e = err as NodeJS.ErrnoException & { killed?: boolean };
          if (e.name === "AbortError" || e.code === "ABORT_ERR") {
            reject(e);
            return;
          }
          if (
            e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ||
            e.code === "ENOBUFS"
          ) {
            reject(
              new Error("Input is too large (>10 MB) to process in Raycast."),
            );
            return;
          }
          if (e.killed || e.code === "ETIMEDOUT") {
            reject(
              new Error(
                "Open Dev Tools CLI (`odt`) timed out while processing this input.",
              ),
            );
            return;
          }
          if (out && out.trim().startsWith("{")) {
            resolve(out);
            return;
          }
          const reason = describeExecFailure(e);
          reject(
            isCustom
              ? new OdtInvalidBinaryError(bin, reason)
              : new Error(
                  `Failed to run Open Dev Tools CLI (\`odt\`): ${reason}. Verify your Open Dev Tools installation or binary path in Extension Preferences.`,
                ),
          );
          return;
        }
        resolve(out ?? "");
      },
    );

    if (child.stdin) {
      child.stdin.on("error", () => {
        // Ignore EPIPE if child exited early
      });
      child.stdin.end(inputJson);
    }
  });

  const trimmed = stdout.trim();
  if (!trimmed) {
    if (isCustom) {
      throw new OdtInvalidBinaryError(bin, "returned empty output");
    }
    throw new Error(
      "Open Dev Tools CLI returned empty output. Try updating Open Dev Tools or verify your binary path in Extension Preferences.",
    );
  }

  let parsed: T;
  try {
    parsed = JSON.parse(trimmed) as T;
  } catch {
    if (isCustom) {
      throw new OdtInvalidBinaryError(
        bin,
        "returned unexpected non-JSON output",
      );
    }
    throw new Error(
      "Open Dev Tools CLI returned unexpected non-JSON output. Verify your `odt` binary in Extension Preferences.",
    );
  }

  if (!parsed.ok && parsed.error === "Unknown tool") {
    throw new Error(
      "Your installed Open Dev Tools CLI (`odt`) is outdated and does not support this command. Upgrade via `brew upgrade --cask open-dev-tools`.",
    );
  }

  return parsed;
}

export function codeBlock(content: string, lang = "text"): string {
  let maxRun = 2;
  const matches = content.match(/`+/g);
  if (matches) {
    for (const m of matches) {
      if (m.length > maxRun) {
        maxRun = m.length;
      }
    }
  }
  const fence = "`".repeat(maxRun + 1);
  return `${fence}${lang}\n${content}\n${fence}`;
}

export function truncatePreview(
  text: string,
  maxChars = 20_000,
): { text: string; truncated: boolean; totalKB: string } {
  const totalKB = (Buffer.byteLength(text, "utf8") / 1024).toFixed(1);
  if (text.length <= maxChars) {
    return { text, truncated: false, totalKB };
  }
  // Avoid splitting a UTF-16 surrogate pair
  let cut = maxChars;
  const code = text.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) {
    cut -= 1;
  }
  return {
    text: `${text.slice(0, cut)}\n\n… [preview truncated]`,
    truncated: true,
    totalKB,
  };
}

export function snippetPreview(
  text: string,
  maxLines = 10,
  maxChars = 600,
): { text: string; truncated: boolean } {
  const lines = text.split("\n");
  if (lines.length <= maxLines && text.length <= maxChars) {
    return { text, truncated: false };
  }
  const sliced = lines.slice(0, maxLines).join("\n");
  const capped =
    sliced.length > maxChars ? `${sliced.slice(0, maxChars)}…` : `${sliced}\n…`;
  return { text: capped, truncated: true };
}

export function formatRelativeExpiry(expEpoch: number): {
  expired: boolean;
  label: string;
  isoDate: string;
} {
  let sec = expEpoch;
  let msNote = "";
  if (Math.abs(expEpoch) >= 1e11 && Math.abs(expEpoch) < 1e15) {
    sec = Math.floor(expEpoch / 1000);
    msNote = " (ms)";
  }

  const ms = sec * 1000;
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) {
    return {
      expired: sec < 0,
      label: "Timestamp out of range",
      isoDate: String(expEpoch),
    };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const diff = sec - nowSec;
  const expired = diff < 0;
  const abs = Math.abs(diff);

  let unit: string;
  if (abs < 60) {
    unit = `${abs}s`;
  } else if (abs < 3600) {
    unit = `${Math.floor(abs / 60)}m`;
  } else if (abs < 86400) {
    const h = Math.floor(abs / 3600);
    const m = Math.floor((abs % 3600) / 60);
    unit = m > 0 ? `${h}h ${m}m` : `${h}h`;
  } else if (abs < 86400 * 365) {
    unit = `${Math.floor(abs / 86400)}d`;
  } else {
    unit = `${Math.floor(abs / (86400 * 365))}y`;
  }

  const isoDate = new Date(ms).toISOString().replace(".000Z", "Z");
  const label =
    (expired ? `Expired ${unit} ago` : `Valid · expires in ${unit}`) + msNote;
  return { expired, label, isoDate };
}
