import { runAppleScript } from "@raycast/utils";
import { execFile } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { LinkingError } from "../link";

const execute = promisify(execFile);
const calendarTimeout = 5000;
export const calendarDialogSignal = "LINKING_CALENDAR_DIALOG";

export function readApplication<T>(bundleId: string, body: string): Promise<T> {
  return runScript(
    bundleId,
    `
    function run(argv) {
      const app = Application(argv[0]);
      if (!app.running()) throw new Error("Application closed");
      return JSON.stringify((() => { ${body} })());
    }`,
  );
}

export async function runScript<T>(bundleId: string, script: string, ...args: string[]): Promise<T> {
  const result = await runOSA("JavaScript", script, bundleId, ...args);
  return JSON.parse(result);
}

// runAppleScript returns stderr only after exit. Calendar needs a live signal while its Copy dialog is visible.
async function runCalendarSelection(script: string, argv: string[]) {
  const request = execute("/usr/bin/osascript", ["-l", "JavaScript", "-", ...argv], { timeout: 35000 });
  const { child } = request;
  const deadline = setTimeout(() => child.kill(), calendarTimeout);
  child.stderr?.on("data", (chunk) => {
    if (chunk.includes(calendarDialogSignal)) deadline.refresh();
  });
  child.once("close", () => clearTimeout(deadline));
  const [{ stdout }] = await Promise.all([request, child.stdin && pipeline([script], child.stdin)]);
  return stdout.replace(/\n$/, "");
}

// Only adapter code runs here. The app returns its data as output, never as script source.
export async function runOSA(
  language: "JavaScript" | "AppleScript",
  script: string,
  bundleId: string,
  ...args: string[]
): Promise<string> {
  const calendar = bundleId === "com.apple.iCal";
  const argv = [bundleId, ...args];
  try {
    if (calendar && language === "JavaScript" && script.includes(calendarDialogSignal)) {
      return await runCalendarSelection(script, argv);
    }
    return await runAppleScript(script, argv, { language, timeout: calendar ? calendarTimeout : 10000 });
  } catch (error) {
    // The full error message can include arguments or output unrelated to the failure.
    const detail = error instanceof Error && "stderr" in error ? String(error.stderr) : String(error);
    if (detail.includes("AX_ACCESS_DENIED")) {
      throw new LinkingError("Allow Raycast in System Settings > Privacy & Security > Accessibility.");
    }
    if (/-1743|not authorized/i.test(detail)) {
      throw new LinkingError("Allow Raycast to control this app in System Settings > Privacy & Security > Automation.");
    }
    if (calendar) {
      const timedOut =
        error instanceof Error && (("timedOut" in error && error.timedOut) || ("killed" in error && error.killed));
      if (timedOut || /-1712|timed out/i.test(detail)) {
        throw new LinkingError("Calendar timed out. Check Raycast’s calendar access and try again.");
      }
      const code = detail.match(/\((-?\d+)\)\s*$/)?.[1];
      throw new LinkingError(
        code ? `Calendar could not complete the request (${code}).` : "Calendar could not complete the request.",
      );
    }
    throw new LinkingError("Could not read the active window. Check Raycast’s Automation access and try again.");
  }
}
