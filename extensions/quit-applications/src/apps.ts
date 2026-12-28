import { runAppleScript } from "@raycast/utils";
import { execFile, execFileSync } from "child_process";
import { promisify } from "util";

export type RunningApp = {
  name: string;
  path: string;
};

/**
 * - `quit`: every matching process exited.
 * - `not-running`: no matching process was running, so there was nothing to quit.
 * - `timeout`: the app is still running, often because it shows a "save changes?" dialog.
 */
export type QuitResult = "quit" | "not-running" | "timeout";

const LIST_TIMEOUT_MS = 5000;
const QUIT_WAIT_MS = 5000;
// The script waits QUIT_WAIT_MS itself, so give osascript some room on top of it.
const QUIT_SCRIPT_TIMEOUT_MS = QUIT_WAIT_MS + 3000;

const execFileAsync = promisify(execFile);

// Raycast's own process shows up as a regular app while its Settings window is open.
// Quitting it from inside Raycast is never what the user wants, so hide it (and any
// other Raycast build, such as a beta, which share the "com.raycast" bundle id prefix).
const RAYCAST_PATH_PATTERN = /\/Raycast[^/]*\.app$/i;

function applicationNameFromPath(path: string): string {
  // '/Applications/Visual Studio Code.app' -> 'Visual Studio Code'
  return (path.split("/").pop() ?? path).replace(/\.app$/, "");
}

function listRunningAppsWithPs(): RunningApp[] {
  const output = execFileSync("/bin/ps", ["-axo", "comm"]).toString();
  const paths = new Set<string>();
  for (const line of output.split("\n")) {
    // Lazy match: take the outermost bundle, so helpers nested inside an app
    // (".../Google Chrome.app/Contents/Frameworks/.../Helper.app/...") map to the app itself.
    const match = line.match(/^(.+?\.app)\/Contents\/MacOS\//);
    if (match?.[1] && !RAYCAST_PATH_PATTERN.test(match[1])) {
      paths.add(match[1]);
    }
  }
  return Array.from(paths, (path) => ({ name: applicationNameFromPath(path), path }));
}

async function listRunningAppsWithWorkspace(): Promise<RunningApp[]> {
  // NSWorkspace is a local Cocoa API, so it needs no Automation permission. Unlike System
  // Events' `background only is false`, it includes menu bar (LSUIElement) apps. Keep the
  // apps a user would want to quit:
  //   - drop prohibited apps (background daemons, XPC services, bare binaries)
  //   - drop nested helper bundles (e.g. "Google Chrome Helper.app")
  //   - drop Raycast itself
  //   - regular apps: always keep (Dock apps, including /System/Applications/*)
  //   - accessory apps: keep only those under /Applications or ~/Applications, so third-party
  //     menu bar utilities show up while Apple's UI agents (Dock, Spotlight, …) stay hidden
  const result = await runAppleScript(
    `ObjC.import('AppKit');
    const home = ObjC.unwrap($.NSHomeDirectory());
    const apps = $.NSWorkspace.sharedWorkspace.runningApplications;
    const out = [];
    for (let i = 0; i < apps.count; i++) {
      const a = apps.objectAtIndex(i);
      const policy = Number(a.activationPolicy); // 0 regular, 1 accessory, 2 prohibited
      if (policy === 2) continue;
      const url = a.bundleURL;
      if (!url || url.isNil()) continue;
      const path = ObjC.unwrap(url.path);
      if (!path.endsWith('.app')) continue;
      if (path.indexOf('.app/') !== -1) continue;
      const bundleId = ObjC.unwrap(a.bundleIdentifier) || '';
      if (bundleId.startsWith('com.raycast')) continue;
      if (policy === 1 && !(path.startsWith('/Applications/') || path.startsWith(home + '/Applications/'))) continue;
      out.push({ name: ObjC.unwrap(a.localizedName) || '', path });
    }
    JSON.stringify(out);`,
    { language: "JavaScript", timeout: LIST_TIMEOUT_MS },
  );

  return (JSON.parse(result) as RunningApp[]).map((app) => ({
    path: app.path,
    name: app.name || applicationNameFromPath(app.path),
  }));
}

export async function listRunningApps(): Promise<RunningApp[]> {
  let apps: RunningApp[];
  try {
    apps = await listRunningAppsWithWorkspace();
    if (apps.length === 0) {
      // An empty result is unexpected. Try ps before giving up.
      apps = listRunningAppsWithPs();
    }
  } catch (error) {
    apps = listRunningAppsWithPs();
    if (apps.length === 0) {
      throw error;
    }
  }

  const seen = new Set<string>();
  return apps.filter((app) => !seen.has(app.path) && seen.add(app.path));
}

/**
 * Quits every running instance of the app and waits until they exit.
 *
 * This uses NSRunningApplication.terminate() rather than AppleScript's
 * `tell application "X" to quit`. AppleScript launches the app when it is not running,
 * and some apps (VLC, for example) bring themselves to the front when they get the
 * AppleScript quit event. That focus change closes the Raycast window.
 */
export async function quitApp(app: { name: string; path?: string }, options: { force?: boolean } = {}) {
  // The app name and path can come from a quicklink, so pass them as script arguments
  // and never splice them into the script source.
  const result = await runAppleScript(
    `function run(argv) {
      ObjC.import('AppKit');
      const [targetPath, targetName, mode, waitMs] = argv;
      const all = $.NSWorkspace.sharedWorkspace.runningApplications;
      let alive = [];
      for (let i = 0; i < all.count; i++) {
        const a = all.objectAtIndex(i);
        if (targetPath) {
          const url = a.bundleURL;
          if (url && !url.isNil() && ObjC.unwrap(url.path) === targetPath) alive.push(a);
        } else if (ObjC.unwrap(a.localizedName) === targetName) {
          alive.push(a);
        }
      }
      if (alive.length === 0) return 'not-running';
      for (const a of alive) {
        if (mode === 'force') a.forceTerminate;
        else a.terminate;
      }
      const deadline = Date.now() + Number(waitMs);
      // NSRunningApplication updates 'terminated' on the run loop, so spin it while we wait.
      while (alive.length > 0 && Date.now() < deadline) {
        $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05));
        alive = alive.filter((a) => !a.terminated);
      }
      return alive.length === 0 ? 'quit' : 'timeout';
    }`,
    [app.path ?? "", app.name, options.force ? "force" : "normal", String(QUIT_WAIT_MS)],
    { language: "JavaScript", timeout: QUIT_SCRIPT_TIMEOUT_MS },
  );

  return result.trim() as QuitResult;
}

/** Quits the app (if it runs) and opens it again. */
export async function restartApp(app: { name: string; path?: string }): Promise<QuitResult> {
  const result = await quitApp(app);
  if (result === "timeout") {
    return result;
  }
  await execFileAsync("/usr/bin/open", app.path ? [app.path] : ["-a", app.name]);
  return result;
}
