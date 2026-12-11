import { Alert, confirmAlert, environment, getPreferenceValues } from "@raycast/api";
import { writeFile } from "fs/promises";
import { homedir } from "os";
import { basename, join } from "path";
import type { ScanOptions } from "./escl";

export function getPrefs(): Preferences {
  return getPreferenceValues<Preferences>();
}

/** Logs to the `npm run dev` terminal in development; silent in production builds. */
export function debug(...args: unknown[]): void {
  if (environment.isDevelopment) console.log("[flipside]", ...args);
}

export function scanOptions(prefs: Preferences): ScanOptions {
  return {
    resolution: parseInt(prefs.resolution, 10) || 300,
    colorMode: prefs.colorMode || "RGB24",
  };
}

export function defaultSaveDir(prefs: Preferences): string {
  return prefs.saveDirectory?.trim() ? prefs.saveDirectory : join(homedir(), "Downloads");
}

function isFileExistsError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as NodeJS.ErrnoException).code === "EEXIST";
}

/**
 * Write a file exclusively, asking the user before replacing an existing file.
 * Returns `true` if the file was written, or `false` if the user cancelled.
 */
export async function writeFileWithOverwritePrompt(filePath: string, data: Uint8Array): Promise<boolean> {
  try {
    await writeFile(filePath, data, { flag: "wx" });
    return true;
  } catch (err) {
    if (!isFileExistsError(err)) throw err;
  }

  const replace = await confirmAlert({
    title: "File Already Exists",
    message: `"${basename(filePath)}" already exists in this folder. Do you want to replace it?`,
    primaryAction: {
      title: "Replace",
      style: Alert.ActionStyle.Destructive,
    },
  });
  if (!replace) return false;

  await writeFile(filePath, data);
  return true;
}

/**
 * Write a file exclusively under `folder`, appending `-2`, `-3`, … if the
 * target filename already exists. Returns the path that was written.
 */
export async function writeFileUnique(folder: string, stem: string, ext: string, data: Uint8Array): Promise<string> {
  for (let i = 1; i <= 1000; i++) {
    const suffix = i === 1 ? "" : `-${i}`;
    const candidate = join(folder, `${stem}${suffix}${ext}`);
    try {
      await writeFile(candidate, data, { flag: "wx" });
      return candidate;
    } catch (err) {
      if (!isFileExistsError(err)) throw err;
    }
  }
  throw new Error(`Could not find an available filename for ${stem}${ext} in ${folder}.`);
}

/** A delay that rejects promptly when the signal aborts. */
export function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("Cancelled."));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Cancelled."));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort);
  });
}

export function timestampName(prefix = "scan"): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.pdf`;
}
