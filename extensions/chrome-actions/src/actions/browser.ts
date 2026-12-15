import { getPreferenceValues } from "@raycast/api";
import { homedir } from "os";
import { join } from "path";

export function getBrowserName(): string {
  const { browser } = getPreferenceValues<Preferences>();
  return browser || "Google Chrome";
}

const USER_DATA_DIRS: Record<string, string> = {
  "Google Chrome": "Google/Chrome",
  "Google Chrome Canary": "Google/Chrome Canary",
  "Brave Browser": "BraveSoftware/Brave-Browser",
  "Microsoft Edge": "Microsoft Edge",
  Chromium: "Chromium",
};

/** Where the selected browser keeps its profiles, bookmarks and history. */
export function getUserDataDir(): string {
  const relative = USER_DATA_DIRS[getBrowserName()] ?? USER_DATA_DIRS["Google Chrome"];
  return join(homedir(), "Library", "Application Support", relative);
}
