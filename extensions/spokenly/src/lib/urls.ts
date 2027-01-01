import { closeMainWindow, open } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { BUNDLE_ID } from "./constants";

const execFileAsync = promisify(execFile);

export const SPOKENLY_MODES_URL = "spokenly://tab/modes";
export const SPOKENLY_MODELS_URL = "spokenly://tab/models";
export const SPOKENLY_SETTINGS_URL = "spokenly://tab/settings";
export const WORD_REPLACEMENTS_URL = "spokenly://word-replacements";

export function recordingURL(
  action: "start" | "stop" | "toggle" | "switch",
  modeId?: string,
): string {
  return `spokenly://${action}${modeId ? `?mode_id=${encodeURIComponent(modeId)}` : ""}`;
}

export function legacyStartURL(promptId: string): string {
  return `spokenly://start?prompt_id=${encodeURIComponent(promptId)}`;
}

export async function openSpokenlyURL(url: string): Promise<void> {
  await open(url);
}

export async function startFromRaycast(url: string): Promise<void> {
  // Return focus to the user's editor before Spokenly captures the paste target.
  await closeMainWindow();
  await execFileAsync("/usr/bin/open", ["-g", "-b", BUNDLE_ID, url]);
}

export function replacementFormURL(
  original: string,
  replacement: string,
): string {
  return `${WORD_REPLACEMENTS_URL}/add?from=${encodeURIComponent(original)}&to=${encodeURIComponent(replacement)}`;
}

// macOS NSEvent modifier flag bits
const MOD_FLAGS = {
  SHIFT: 0x020000,
  CONTROL: 0x040000,
  OPTION: 0x080000,
  COMMAND: 0x100000,
} as const;

export interface ShortcutKeys {
  keyCode: number;
  rawFlags: number;
}

export function readShortcutKeys(
  value: unknown,
  compact = false,
): ShortcutKeys | undefined {
  const keys = value as Partial<ShortcutKeys> | undefined;
  if (
    typeof keys?.keyCode !== "number" ||
    !Number.isInteger(keys.keyCode) ||
    keys.keyCode < 0 ||
    keys.keyCode > 127 ||
    typeof keys.rawFlags !== "number" ||
    !Number.isInteger(keys.rawFlags) ||
    keys.rawFlags < 0
  ) {
    return undefined;
  }
  // Compact modifier flags encode left/right variants. Only use key combinations
  // whose NSEvent flags can be replayed by System Events.
  if (compact && keys.rawFlags !== 0 && keys.rawFlags < MOD_FLAGS.SHIFT)
    return undefined;
  return { keyCode: keys.keyCode, rawFlags: keys.rawFlags };
}

export function describeShortcut(keys: ShortcutKeys): string[] {
  const mods: string[] = [];
  if (keys.rawFlags & MOD_FLAGS.CONTROL) mods.push("control");
  if (keys.rawFlags & MOD_FLAGS.OPTION) mods.push("option");
  if (keys.rawFlags & MOD_FLAGS.SHIFT) mods.push("shift");
  if (keys.rawFlags & MOD_FLAGS.COMMAND) mods.push("command");
  return mods;
}

export async function simulateShortcut(keys: ShortcutKeys): Promise<void> {
  const mods = describeShortcut(keys);
  const using =
    mods.length > 0
      ? ` using {${mods.map((m) => `${m} down`).join(", ")}}`
      : "";
  const script = `tell application "System Events" to key code ${keys.keyCode}${using}`;
  await runAppleScript(script);
}
