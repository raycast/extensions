import { accessSync, constants } from "fs";
import { join } from "path";
import { environment } from "@raycast/api";
// Nothing is imported by name: this line is what makes Raycast compile the Swift package. The helper
// is run directly instead of through the functions it exports, which have no time limit and can
// return before a long result has all been read.
import "swift:../swift";
import { CalendarAccessError, readHelper } from "./calendar-access";
import { CalendarItem } from "./types";

export { CalendarAccessError };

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

/**
 * Live EventKit list. Dynamic: reflects checkboxes UNION calendars with open windows.
 *
 * The helper reports denial explicitly. Without that, a revoked or misattributed TCC grant
 * would surface as an empty array — indistinguishable from "this Mac has no calendars" —
 * and every command would quietly show nothing rather than explaining why.
 *
 * With no access yet it asks for it, unless `mayAsk` is false: a widget has to pass false.
 */
export async function listCalendars(timeout = 15000, mayAsk = true): Promise<CalendarItem[]> {
  const args = ["calendars", String(mayAsk)];
  const { calendars } = await readHelper<{ calendars: CalendarItem[] }>(helperPath(), args, timeout);
  return calendars.sort((a, b) => a.source.localeCompare(b.source) || a.title.localeCompare(b.title));
}
