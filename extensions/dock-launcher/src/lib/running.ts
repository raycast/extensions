import { runAppleScript } from "@raycast/utils";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { useCallback, useEffect, useRef, useState } from "react";

const execFileAsync = promisify(execFile);

const POLL_INTERVAL_MS = 2000;

type AppRef = { path: string; bundleId?: string };

/** Bundle ids and bundle paths of the apps the Dock would mark as running. */
export type RunningApps = ReadonlySet<string>;

/**
 * Lists the running apps that show up in the Dock ("Foreground" apps; menu bar agents and
 * background helpers are left out). `lsappinfo` needs no permissions and answers in a few ms.
 */
export async function readRunningApps(): Promise<Set<string>> {
  const { stdout } = await execFileAsync("/usr/bin/lsappinfo", ["list"], { maxBuffer: 16 * 1024 * 1024 });
  const running = new Set<string>();
  // Each app is a block that starts with `<n>) "<name>" ASN:…`.
  for (const block of stdout.split(/^\s*\d+\) /m)) {
    if (!block.includes('type="Foreground"')) continue;
    const bundleId = block.match(/^\s*bundleID="(.*)"\s*$/m)?.[1];
    const path = block.match(/^\s*bundle path="(.*)"\s*$/m)?.[1];
    if (bundleId) running.add(bundleId);
    if (path) running.add(path);
  }
  return running;
}

export function isRunning(running: RunningApps, app: AppRef): boolean {
  return running.has(app.path) || (!!app.bundleId && running.has(app.bundleId));
}

// NSRunningApplication.terminate is the same polite quit as ⌘Q (the app may still ask to save),
// and unlike `tell application … to quit` it does not need an Automation permission per app.
const QUIT_SCRIPT = `
ObjC.import("AppKit");
function run(argv) {
  const path = argv[0], bundleId = argv[1];
  const apps = $.NSWorkspace.sharedWorkspace.runningApplications.js.filter((app) => {
    if (bundleId && ObjC.unwrap(app.bundleIdentifier) === bundleId) return true;
    return !app.bundleURL.isNil() && ObjC.unwrap(app.bundleURL.path) === path;
  });
  return apps.filter((app) => app.terminate).length;
}`;

/** Asks the app to quit. Resolves to false when no running instance accepted the request. */
export async function quitApp(app: AppRef): Promise<boolean> {
  const accepted = await runAppleScript(QUIT_SCRIPT, [app.path, app.bundleId ?? ""], { language: "JavaScript" });
  return Number(accepted.trim()) > 0;
}

function sameSet(a: RunningApps, b: RunningApps): boolean {
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
}

/** The running apps, refreshed while the command is open. */
export function useRunningApps() {
  const [running, setRunning] = useState<RunningApps>(new Set());
  const latest = useRef<RunningApps>(running);

  const refresh = useCallback(async (): Promise<RunningApps> => {
    try {
      const next = await readRunningApps();
      // Keep the same object when nothing changed, so the poll does not re-render the list.
      if (!sameSet(latest.current, next)) {
        latest.current = next;
        setRunning(next);
      }
    } catch {
      // Keep the last known state; the indicator is only a hint.
    }
    return latest.current;
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return { running, refresh };
}
