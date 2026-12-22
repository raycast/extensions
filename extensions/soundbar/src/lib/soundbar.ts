import { Cache, getPreferenceValues, open, openExtensionPreferences, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Done } from "./types";

/**
 * Where SoundBar keeps a link to its command (pointed at the running copy each time it starts),
 * where Homebrew and Settings → Integrations put it, and the command inside the app itself. The
 * app's own copy answers with what to turn on when the command is off, so the extension can say
 * that instead of saying SoundBar isn't installed.
 */
const KNOWN_PATHS = [
  join(homedir(), "Library/Application Support/SoundBar/soundbar"),
  "/opt/homebrew/bin/soundbar",
  "/usr/local/bin/soundbar",
  "/Applications/SoundBar.app/Contents/Helpers/soundbar",
  join(homedir(), "Applications/SoundBar.app/Contents/Helpers/soundbar"),
];

export const SOUNDBAR_SITE = "https://soundbarmac.com";
export const SOUNDBAR_DOWNLOAD = "https://soundbarmac.com/download";

/** SoundBar isn't installed, or its command can't be found. */
export class SoundBarMissingError extends Error {
  constructor() {
    super("SoundBar isn't installed");
    this.name = "SoundBarMissingError";
  }
}

/** The soundbar Command preference names a file that isn't there: the fix is in the preferences, not a download. */
export class SoundBarPathError extends Error {
  constructor(readonly path: string) {
    super(`No soundbar command at ${path}`);
    this.name = "SoundBarPathError";
  }
}

/** The command ran and said why it couldn't do it: not running, switched off, no license, no such app. */
export class SoundBarAnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SoundBarAnswerError";
  }
}

export function soundbarPath(): string {
  const { soundbarPath } = getPreferenceValues<Preferences>();
  const chosen = soundbarPath?.trim().replace(/^~(?=\/)/, homedir());
  if (chosen) {
    if (existsSync(chosen)) return chosen;
    throw new SoundBarPathError(chosen);
  }
  const found = KNOWN_PATHS.find((path) => existsSync(path));
  if (!found) throw new SoundBarMissingError();
  return found;
}

/**
 * Asks `soundbar <args> --json` and parses the answer. The command prints `{"error": "…"}` and
 * exits 1 when SoundBar said no, and a line on stderr with exit 2 when the words were wrong.
 */
export function soundbar<T>(args: string[], timeoutMs = 20_000): Promise<T> {
  const path = soundbarPath();
  return new Promise((resolve, reject) => {
    execFile(path, [...args, "--json"], { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error && (error as NodeJS.ErrnoException).code === "ENOENT") return reject(new SoundBarMissingError());
      let value: (T & { error?: string }) | undefined;
      try {
        value = stdout.trim() ? (JSON.parse(stdout) as T & { error?: string }) : undefined;
      } catch {
        value = undefined;
      }
      if (value && typeof value === "object" && typeof value.error === "string") {
        return reject(new SoundBarAnswerError(value.error));
      }
      if (error || value === undefined) {
        const said = (stderr || stdout || "").trim().split("\n").filter(Boolean).pop();
        return reject(new SoundBarAnswerError(said || error?.message || "SoundBar gave no answer."));
      }
      resolve(value);
    });
  });
}

/** Asks SoundBar to change something and says in a HUD what it did, in SoundBar's own sentence. */
export async function change(args: string[], failed: string): Promise<boolean> {
  try {
    const done = await soundbar<Done>(args);
    await showHUD(done.message ?? "Done");
    return true;
  } catch (error) {
    await showFailure(error, failed);
    return false;
  }
}

export async function showFailure(error: unknown, title: string) {
  if (error instanceof SoundBarPathError) {
    await showFailureToast(error, {
      title: "The soundbar Command preference points to nothing",
      message: error.path,
      primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
    });
    return;
  }
  if (error instanceof SoundBarMissingError) {
    await showFailureToast(error, {
      title: "SoundBar isn't installed",
      message: "Get it from soundbarmac.com",
      primaryAction: { title: "Download Free Trial", onAction: () => open(SOUNDBAR_DOWNLOAD) },
    });
    return;
  }
  const off = error instanceof Error && /command is off|Settings → Integrations/.test(error.message);
  await showFailureToast(error, {
    title,
    primaryAction: off
      ? { title: "Open Integrations Settings", onAction: () => open("soundbar://settings?page=integrations") }
      : undefined,
  });
}

/** Opens SoundBar's mixer, in the notch or the menu bar. */
export function openMixer() {
  return open("soundbar://open");
}

/**
 * Minutes or a percent typed as an argument, within what SoundBar takes; undefined when it isn't a
 * whole number in range. The whole of what was typed is checked, so "1e2" or "40abc" is refused
 * rather than read as 1 or 40. A trailing % is allowed.
 */
export function wholeNumber(text: string | undefined, min: number, max: number): number | undefined {
  const typed = (text ?? "").trim();
  if (!/^\d{1,4}%?$/.test(typed)) return undefined;
  const value = Number(typed.replace("%", ""));
  return value >= min && value <= max ? value : undefined;
}

// MARK: - The sleep timer's length

// SoundBar says how many minutes a sleep timer has left, not how long it was set for. A timer
// started from Raycast is remembered here, so the card can draw how much of it has gone.
const cache = new Cache();
const TIMER_KEY = "sleep-timer";

/** The words that start a sleep timer of this many minutes, or cancel one with "off". */
export function sleepWords(minutes: number | "off"): string[] {
  return ["sleep", String(minutes)];
}

/** Remembers the timer SoundBar just accepted, or forgets it once one was cancelled. */
export function rememberSleep(minutes: number | "off") {
  if (minutes === "off") cache.remove(TIMER_KEY);
  else cache.set(TIMER_KEY, JSON.stringify({ minutes, at: Date.now() }));
}

/** The length in milliseconds of the timer that ends at `endsAt`, if Raycast started it. */
export function sleepLength(endsAt: number): number | undefined {
  try {
    const kept = JSON.parse(cache.get(TIMER_KEY) ?? "null") as { minutes: number; at: number } | null;
    if (!kept) return undefined;
    const length = kept.minutes * 60_000;
    // SoundBar counts in whole minutes, so the two can be most of a minute apart.
    return Math.abs(kept.at + length - endsAt) < 90_000 ? length : undefined;
  } catch {
    return undefined;
  }
}
