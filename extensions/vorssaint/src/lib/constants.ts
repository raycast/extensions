import { homedir } from "os";
import { join } from "path";

export const APP_NAME = "Vorssaint";
export const APP_BUNDLE_ID = "com.vorssaint.utils";
export const APP_PATHS = [
  "/Applications/Vorssaint.app",
  join(homedir(), "Applications", "Vorssaint.app"),
];
export const DOWNLOAD_URL =
  "https://github.com/vorssaint/vorssaint-utils/releases/latest";
export const ACCESSIBILITY_SETTINGS_URL =
  "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

/** Scheme of the `vorssaint://run/<id>` links newer versions of the app register. */
export const DEEP_LINK_SCHEME = "vorssaint";

export const DEFAULTS_BIN = "/usr/bin/defaults";
export const PLUTIL_BIN = "/usr/bin/plutil";
export const OPEN_BIN = "/usr/bin/open";
export const OSASCRIPT_BIN = "/usr/bin/osascript";
export const PGREP_BIN = "/usr/bin/pgrep";

/** Seconds between the Unix epoch and the Cocoa reference date (2001-01-01). */
export const COCOA_EPOCH_OFFSET_SECONDS = 978_307_200;
