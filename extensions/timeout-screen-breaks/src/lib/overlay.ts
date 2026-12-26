import { environment } from "@raycast/api";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ScreenSpec } from "./break-screen";
import { OVERLAY_SCRIPT } from "./overlay-script";

export interface OverlayConfig {
  breakId: string;
  durationSeconds: number;
  startDelaySeconds: number;
  /** Where the overlay reports what the user did; null when nobody needs to know, as for previews. */
  resultPath: string | null;
  snoozeLabel: string | null;
  skipLabel: string | null;
  playSound: boolean;
  screen: ScreenSpec;
}

/**
 * The overlay gets killed this long after it should have ended at the latest, so a misbehaving
 * break screen can never lock the user out of their Mac.
 */
const WATCHDOG_GRACE_SECONDS = 60;

/**
 * Writes the break screen script into the support folder (only when it changed, e.g. after an update) and returns
 * its path.
 */
function ensureOverlayScript(): string {
  const file = path.join(environment.supportPath, "overlay.js");
  let current: string | undefined;
  try {
    current = fs.readFileSync(file, "utf8");
  } catch {
    // Not written yet.
  }
  if (current !== OVERLAY_SCRIPT) {
    fs.mkdirSync(environment.supportPath, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, OVERLAY_SCRIPT);
    fs.renameSync(tmp, file);
  }
  return file;
}

/**
 * Starts the fullscreen break overlay as a detached process group that outlives the Raycast command which
 * launched it. Returns the process group id.
 */
export function launchOverlay(config: OverlayConfig): number {
  const script = ensureOverlayScript();
  const watchdogSeconds = Math.ceil(config.startDelaySeconds + config.durationSeconds + WATCHDOG_GRACE_SECONDS);

  const shell = [
    '/usr/bin/osascript -l JavaScript "$0" "$1" &',
    "overlay=$!",
    '( sleep "$2"; kill "$overlay" 2>/dev/null ) &',
    "watchdog=$!",
    'wait "$overlay"',
    'kill "$watchdog" 2>/dev/null',
  ].join("\n");

  const child = spawn("/bin/sh", ["-c", shell, script, JSON.stringify(config), String(watchdogSeconds)], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  if (child.pid === undefined) throw new Error("Could not start the break screen");
  return child.pid;
}
