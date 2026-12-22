import { execBinary, OSA_TIMEOUT_MS, runAppleScript } from "./helpers/applescript";
import { runDesktopSession } from "./helpers/desktop-session";
import { runNativeHelper } from "./helpers/native-helper";
import { BaseWindow, WindowState, sortWindows } from "./helpers/window-utils";
import { createTaskQueue } from "./helpers/task-queue";

export interface Window extends BaseWindow {
  "has-ax-reference"?: boolean;
  subrole?: string;
  documentUrl?: string;
  bundlePath?: string;
  localizedName?: string;
}

export interface AXWindow extends WindowState {
  pid: number;
  /** Position in System Events' complete window collection (1-based). */
  index: number;
  title: string;
  subrole: string;
  /** Duplicate title/subrole in the original snapshot cannot be safely raised by index. */
  isAmbiguous?: boolean;
}

export interface RunningAppMetadata {
  pid: number;
  bundlePath?: string;
  localizedName?: string;
  isHidden?: boolean;
  launchTimeMs?: number;
}

export interface AppGroup {
  id: string;
  name: string;
  bundlePath?: string;
  pids: number[];
  /** Only regular apps reported by NSWorkspace, excluding window-only helper processes. */
  instances?: RunningAppMetadata[];
  isHidden?: boolean;
  windows: Window[];
}

const FIELD_SEPARATOR = "\u001f";
const RECORD_SEPARATOR = "\u001e";
const enqueueAXQuery = createTaskQueue(2);

export function sameWindow(a: Window, b: Window): boolean {
  return a.id === b.id && a.pid === b.pid && a.app === b.app;
}

export async function focusNativeWindowById(
  id: number,
  pid?: number,
  application?: { appName: string; appPath?: string },
): Promise<void> {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Invalid window ID");
  }
  const args = ["focus", String(id)];
  if (pid !== undefined && Number.isSafeInteger(pid) && pid > 0) {
    args.push(String(pid));
  }
  if (application) {
    if (args.length === 2) args.push("");
    args.push(application.appName, application.appPath ?? "");
  }
  await runNativeHelper("macos-windows", args);
}

/** Activates an existing process without reopening it or choosing one of its windows. */
export async function activateRunningApplication(pid: number): Promise<void> {
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error("Invalid application PID");
  await runAppleScript(
    `
      ObjC.import("AppKit");
      function run(argv) {
        var app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(argv[0]));
        if (!app || app.terminated) throw new Error("Application is no longer running. Refresh the list.");
        if (app.hidden) app.unhide;
        app.activateWithOptions($.NSApplicationActivateIgnoringOtherApps);
        var deadline = $.NSProcessInfo.processInfo.systemUptime + 1.5;
        while (!app.active && $.NSProcessInfo.processInfo.systemUptime < deadline) {
          $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.03));
        }
        if (!app.active) throw new Error("Application did not become focused. Try again.");
      }
    `,
    [String(pid)],
    "JavaScript",
  );
}

/**
 * Fetches the native macOS window snapshot via CoreGraphics + Accessibility.
 * Windows without an Accessibility reference are marked with `has-ax-reference: false`.
 */
export async function queryWindows(
  signal?: AbortSignal,
  application?: { appName?: string; appPath?: string; pids?: number[] },
): Promise<Window[]> {
  let helper = "macos-windows";
  let args: string[];
  if (application?.appName) {
    args = ["list", application.appName, application.appPath ?? ""];
  } else if (application && (application.appPath || application.pids?.length)) {
    helper = "macos-scoped-windows";
    args = [
      application.appPath ?? "",
      ...(application.pids ?? []).filter((pid) => Number.isSafeInteger(pid) && pid > 0).map(String),
    ];
  } else {
    args = ["list"];
  }
  const stdout = await runNativeHelper(helper, args, signal);
  const data: unknown = JSON.parse(stdout || "[]");
  if (!Array.isArray(data)) {
    throw new Error("Invalid native window response");
  }
  return sortWindows(data as Window[]);
}

/** Fetches both native windows and regular running applications in one request to the desktop session. */
export async function queryDesktopSnapshot(
  signal?: AbortSignal,
): Promise<{ windows: Window[]; applications: RunningAppMetadata[] }> {
  const stdout = await runDesktopSession(["desktop"], signal);
  const parsed: unknown = JSON.parse(stdout || "{}");
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid desktop snapshot response");
  }
  const record = parsed as { windows?: unknown; applications?: unknown };
  if (!Array.isArray(record.windows) || !Array.isArray(record.applications)) {
    throw new Error("Invalid desktop snapshot response");
  }
  const applications = record.applications.filter(
    (app): app is RunningAppMetadata =>
      Boolean(app) && Number.isSafeInteger(app.pid) && app.pid > 0 && typeof app.localizedName === "string",
  );
  return {
    windows: sortWindows(record.windows as Window[]),
    applications,
  };
}

/** Regular running apps remain selectable even after their last window is closed. */
export async function getRunningApplications(signal?: AbortSignal): Promise<RunningAppMetadata[]> {
  const stdout = await runNativeHelper("macos-windows", ["applications"], signal);
  const data: unknown = JSON.parse(stdout || "[]");
  if (!Array.isArray(data)) throw new Error("Invalid running application response");
  return data.filter(
    (app): app is RunningAppMetadata =>
      app && Number.isSafeInteger(app.pid) && app.pid > 0 && typeof app.localizedName === "string",
  );
}

export type ApplicationAction = "hide" | "quit" | "force-quit";

/** Act only on the instances observed in the selected row. */
export async function runApplicationAction(
  action: ApplicationAction,
  instances: RunningAppMetadata[],
): Promise<"hidden" | "quit" | "pending"> {
  const targets = instances.map(({ pid, bundlePath, launchTimeMs }) => ({ pid, bundlePath, launchTimeMs }));
  const result = await runNativeHelper("macos-application", [action, JSON.stringify(targets)]);
  if (action === "hide" && result === "hidden") return result;
  if (action !== "hide" && (result === "quit" || result === "pending")) return result;
  throw new Error("Invalid application action response.");
}

/**
 * Reads AXWindow objects for multiple PIDs in one concurrent native call,
 * avoiding per-process osascript / System Events spawns during initial loading.
 * The desktop session has already reached these processes for its snapshot.
 */
export async function queryAXWindowsBatch(
  pids: number[],
  signal?: AbortSignal,
): Promise<Record<number, AXWindow[] | null>> {
  const validPids = [...new Set(pids.filter((pid) => Number.isSafeInteger(pid) && pid > 0))];
  if (validPids.length === 0) return {};
  const stdout = await runDesktopSession(["ax-windows", ...validPids.map(String)], signal);
  const parsed: unknown = JSON.parse(stdout || "{}");
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid Accessibility batch window response");
  }
  const result: Record<number, AXWindow[] | null> = {};
  for (const pid of validPids) {
    const entry = (parsed as Record<string, unknown>)[String(pid)];
    if (entry === null || !Array.isArray(entry)) {
      result[pid] = null;
      continue;
    }
    result[pid] = entry.map((raw) => {
      if (
        !raw ||
        typeof raw !== "object" ||
        !Number.isSafeInteger(raw.index) ||
        raw.index <= 0 ||
        typeof raw.subrole !== "string" ||
        typeof raw.title !== "string"
      ) {
        throw new Error("Invalid Accessibility window response");
      }
      return {
        pid,
        index: raw.index,
        subrole: raw.subrole,
        title: raw.title,
        ...(typeof raw.isMinimized === "boolean" ? { isMinimized: raw.isMinimized } : {}),
        ...(typeof raw.isHidden === "boolean" ? { isHidden: raw.isHidden } : {}),
        ...(typeof raw.isAmbiguous === "boolean" ? { isAmbiguous: raw.isAmbiguous } : {}),
      };
    });
  }
  return result;
}

/**
 * Resolves app metadata for all PIDs in one JXA process.
 * Bundle paths distinguish nested apps reliably.
 */
export async function getRunningApplicationMetadata(
  pids: number[],
  signal?: AbortSignal,
): Promise<Record<number, RunningAppMetadata>> {
  const validPids = pids.filter((pid) => Number.isSafeInteger(pid) && pid > 0);
  if (validPids.length === 0) return {};

  const script = `
    ObjC.import("AppKit");

    function toString(value) {
      if (value === null || value === undefined) return null;
      try {
        var text = ObjC.unwrap(value);
        return typeof text === "string" ? text : null;
      } catch (error) {
        return null;
      }
    }

    function run(argv) {
      var pids = argv.map(Number);
      var result = [];

      for (var i = 0; i < pids.length; i++) {
        var pid = pids[i];
        try {
          var app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
          if (!app) continue;

          var url = app.bundleURL;
          result.push({
            pid: pid,
            bundlePath: url ? toString(url.path) : null,
            localizedName: toString(app.localizedName)
          });
        } catch (error) {
          // One missing process must not break the entire query.
        }
      }

      return JSON.stringify(result);
    }
  `;

  const stdout = await runAppleScript(script, validPids.map(String), "JavaScript", signal);
  const parsed: unknown = JSON.parse(stdout);
  if (!Array.isArray(parsed)) {
    throw new Error("Invalid application metadata response");
  }

  const metadata: Record<number, RunningAppMetadata> = {};
  for (const value of parsed) {
    if (!value || typeof value !== "object") continue;

    const item = value as Partial<RunningAppMetadata>;
    if (typeof item.pid !== "number" || !Number.isSafeInteger(item.pid)) continue;

    metadata[item.pid] = {
      pid: item.pid,
      bundlePath: typeof item.bundlePath === "string" ? item.bundlePath : undefined,
      localizedName: typeof item.localizedName === "string" ? item.localizedName : undefined,
    };
  }

  return metadata;
}

/**
 * Reads real AXWindow objects from System Events.
 * Used as a fallback when a process has windows without direct AX references.
 */
export async function queryAXWindows(pid: number, signal?: AbortSignal): Promise<AXWindow[]> {
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    throw new Error("Invalid application PID");
  }

  return enqueueAXQuery(() => readAXWindows(pid, signal), signal);
}

async function readAXWindows(pid: number, signal?: AbortSignal): Promise<AXWindow[]> {
  const script = `
    use scripting additions
    on run argv
      set targetPid to (item 1 of argv) as integer
      tell application "System Events"
        set targetProcess to first application process whose unix id is targetPid

        tell targetProcess
          set allWindows to every window
          set outputText to ""
          set hiddenFlag to ""
          try
            set hiddenFlag to ((not (visible of targetProcess)) as text)
          end try

          repeat with i from 1 to (count of allWindows)
            set targetWindow to item i of allWindows
            set windowRole to ""
            set windowSubrole to ""
            set windowTitle to ""
            set minimizedFlag to ""

            try
              set windowRole to (role of targetWindow) as text
            end try
            try
              set windowSubrole to (subrole of targetWindow) as text
            end try
            try
              set windowTitle to (name of targetWindow) as text
            end try
            try
              set minimizedFlag to ((value of attribute "AXMinimized" of targetWindow) as text)
            end try

            if windowRole is "AXWindow" then
              set outputText to outputText & "v2" & (ASCII character 31) & (i as text) & (ASCII character 31) & windowSubrole & (ASCII character 31) & minimizedFlag & (ASCII character 31) & hiddenFlag & (ASCII character 31) & windowTitle & (ASCII character 30)
            end if
          end repeat

          return outputText
        end tell
      end tell
    end run
  `;

  const stdout = await runAppleScript(script, [String(pid)], "AppleScript", signal);
  if (!stdout) return [];

  const windows = stdout
    .split(RECORD_SEPARATOR)
    .filter(Boolean)
    .map((record) => {
      const rawFields = record.split(FIELD_SEPARATOR);
      const hasState = rawFields[0] === "v2";
      const fields = hasState ? rawFields.slice(1) : rawFields;
      if (fields.length < (hasState ? 5 : 3)) {
        throw new Error("Invalid Accessibility window response");
      }

      const index = Number(fields[0]);
      if (!Number.isSafeInteger(index) || index <= 0) {
        throw new Error("Invalid Accessibility window index");
      }

      return {
        pid,
        index,
        subrole: fields[1],
        title: fields.slice(hasState ? 4 : 2).join(FIELD_SEPARATOR),
        ...(hasState
          ? {
              isMinimized: fields[2] === "true" ? true : fields[2] === "false" ? false : undefined,
              isHidden: fields[3] === "true" ? true : fields[3] === "false" ? false : undefined,
            }
          : {}),
      };
    });
  return windows.map((window) => ({
    ...window,
    isAmbiguous: windows.filter((other) => other.title === window.title && other.subrole === window.subrole).length > 1,
  }));
}

/**
 * Raises an existing AXWindow; this never calls `open -a` and does not
 * recreate a Tauri WebView. A stale index/title causes a safe failure.
 */
export async function raiseAXWindow(target: AXWindow): Promise<void> {
  if (
    !Number.isSafeInteger(target.pid) ||
    target.pid <= 0 ||
    !Number.isSafeInteger(target.index) ||
    target.index <= 0
  ) {
    throw new Error("Invalid Accessibility window target");
  }

  if (target.isAmbiguous || !target.title) {
    throw new Error("Window identity is ambiguous. Refresh the list.");
  }

  const latest = await queryAXWindows(target.pid);
  const stillExists = latest.some(
    (window) =>
      !window.isAmbiguous &&
      window.index === target.index &&
      window.title === target.title &&
      window.subrole === target.subrole,
  );

  if (!stillExists) {
    throw new Error("Window changed or closed. Refresh the list.");
  }

  const script = `
    use scripting additions
    on run argv
      set targetPid to (item 1 of argv) as integer
      set targetIndex to (item 2 of argv) as integer
      set expectedTitle to item 3 of argv
      set expectedSubrole to item 4 of argv
      tell application "System Events"
        set targetProcess to first application process whose unix id is targetPid
        tell targetProcess
          set allWindows to every window
          if (count of allWindows) < targetIndex then
            error "Window no longer exists"
          end if

          set matchingWindows to every window whose name is expectedTitle and subrole is expectedSubrole
          if (count of matchingWindows) is not 1 then
            error "Window identity is ambiguous. Refresh the list."
          end if
          set targetWindow to item targetIndex of allWindows
          if (name of targetWindow) is not expectedTitle or (subrole of targetWindow) is not expectedSubrole then
            error "Window changed or closed. Refresh the list."
          end if
          try
            if (value of attribute "AXMinimized" of targetWindow) is true then
              set value of attribute "AXMinimized" of targetWindow to false
            end if
          end try
          set frontmost to true
          perform action "AXRaise" of targetWindow
        end tell
      end tell
    end run
  `;

  await runAppleScript(script, [String(target.pid), String(target.index), target.title, target.subrole]);
}

/**
 * Requests the existing app to restore or open its UI through Launch Services.
 * Call only after confirming that no accessible window can be raised.
 */
export async function requestApplicationWindow(app: AppGroup): Promise<void> {
  const appTarget = app.bundlePath || app.name;
  if (!appTarget) {
    throw new Error("Application bundle could not be resolved");
  }

  await execBinary("/usr/bin/open", ["-a", appTarget], {
    timeout: OSA_TIMEOUT_MS,
  });
}
