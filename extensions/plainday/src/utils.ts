import { execFile } from "child_process";
import { accessSync, constants } from "fs";
import { promisify } from "util";
import { join } from "path";
import { environment } from "@raycast/api";
// Nothing is imported by name: this line is what makes Raycast compile the Swift package. The helper
// is run directly instead of through the functions it exports, which have no time limit and can
// return before a long result has all been read.
import "swift:../swift";
import { CalendarItem } from "./types";

const execFileAsync = promisify(execFile);

/** Raised when the helper ran but EventKit refused access, rather than returning no calendars. */
export class CalendarAccessError extends Error {
  readonly kind: "denied" | "timeout";
  constructor(kind: "denied" | "timeout", message: string) {
    super(message);
    this.name = "CalendarAccessError";
    this.kind = kind;
  }
}

/** System Settings › Privacy & Security › Calendars, where Raycast's access is turned on. */
export const CALENDAR_PRIVACY_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars";

/** Raised when the EventKit helper isn't in the build (Raycast compiles it from `swift/`). */
export class HelperMissingError extends Error {
  constructor() {
    super("The calendar helper is missing from this build. Build the extension again on a Mac with Xcode.");
    this.name = "HelperMissingError";
  }
}

/** Path of the EventKit helper. Throws rather than let a missing or non-executable binary be spawned. */
export function helperPath(): string {
  const bin = join(environment.assetsPath, "compiled_raycast_swift", "swift");
  try {
    accessSync(bin, constants.X_OK);
  } catch {
    throw new HelperMissingError();
  }
  return bin;
}

type ListCalsResult =
  { ok: true; calendars: CalendarItem[] } | { ok: false; error: "denied" | "timeout" | "internal"; message?: string };

/**
 * Live EventKit list. Dynamic: reflects checkboxes UNION calendars with open windows.
 *
 * The helper reports denial explicitly. Without that, a revoked or misattributed TCC grant
 * would surface as an empty array — indistinguishable from "this Mac has no calendars" —
 * and every command would quietly show nothing rather than explaining why.
 */
export async function listCalendars(timeout = 15000): Promise<CalendarItem[]> {
  const bin = helperPath();

  let stdout: string;
  try {
    ({ stdout } = await execFileAsync(bin, ["calendars"], { timeout }));
  } catch (e) {
    // Non-zero exit still carries the JSON envelope on stdout.
    const payload = (e as { stdout?: string }).stdout;
    if (!payload) throw e;
    stdout = payload;
  }

  const parsed = JSON.parse(stdout) as ListCalsResult;

  if (!parsed.ok) {
    if (parsed.error === "denied") {
      throw new CalendarAccessError(
        "denied",
        parsed.message ?? "Grant Raycast calendar access in System Settings › Privacy & Security › Calendars.",
      );
    }
    if (parsed.error === "timeout") {
      throw new CalendarAccessError("timeout", parsed.message ?? "EventKit did not respond in time.");
    }
    throw new Error(parsed.message ?? "The calendar helper failed");
  }

  return parsed.calendars.sort((a, b) => a.source.localeCompare(b.source) || a.title.localeCompare(b.title));
}
