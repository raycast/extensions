import { environment } from "@raycast/api";
import { spawn } from "node:child_process";
import path from "node:path";

export interface OverlayConfig {
  breakId: string;
  title: string;
  message: string;
  durationSeconds: number;
  startDelaySeconds: number;
  resultPath: string;
  snoozeLabel: string | null;
  skipLabel: string | null;
  playSound: boolean;
  opacity: number;
}

/**
 * The overlay gets killed this long after it should have ended at the latest, so a misbehaving
 * break screen can never lock the user out of their Mac.
 */
const WATCHDOG_GRACE_SECONDS = 60;

/**
 * Starts the fullscreen break overlay as a detached process group that outlives the Raycast command which
 * launched it. Returns the process group id.
 */
export function launchOverlay(config: OverlayConfig): number {
  const script = path.join(environment.assetsPath, "overlay.js");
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
