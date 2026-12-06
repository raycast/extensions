import { getPreferenceValues } from "@raycast/api";
import { homedir } from "node:os";
import path from "node:path";

export type PasteMode = "file" | "image";
export type AfterPaste = "save" | "discard";

export type ScreenshotPreferences = {
  screenshotDirectory: string;
  pasteMode: PasteMode;
  afterPaste: AfterPaste;
  captureDelayMs: number;
};

const DEFAULT_SCREENSHOT_DIRECTORY = "~/Pictures/RaycastScreenshots";

function expandHome(directory: string): string {
  if (directory === "~") {
    return homedir();
  }

  if (directory.startsWith("~/")) {
    return path.join(homedir(), directory.slice(2));
  }

  return directory;
}

function parseCaptureDelay(value: string): number {
  const delay = Number(value);
  return Number.isFinite(delay) && delay >= 0 ? Math.floor(delay) : 200;
}

export function getScreenshotPreferences(): ScreenshotPreferences {
  const preferences = getPreferenceValues<Preferences>();
  const screenshotDirectory = preferences.screenshotDirectory?.trim() || DEFAULT_SCREENSHOT_DIRECTORY;
  const pasteMode: PasteMode = preferences.pasteMode === "image" ? "image" : "file";
  const afterPaste: AfterPaste = preferences.afterPaste === "discard" ? "discard" : "save";

  return {
    screenshotDirectory: expandHome(screenshotDirectory),
    pasteMode,
    afterPaste,
    captureDelayMs: parseCaptureDelay(preferences.captureDelayMs ?? "200"),
  };
}

export function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
