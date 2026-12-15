import { readFile } from "fs/promises";
import { join } from "path";
import { getUserDataDir } from "./browser";

export interface BrowserProfile {
  /** Directory name inside the user data dir, e.g. "Default" or "Profile 1". */
  dir: string;
  name: string;
}

/** Lists the browser's profiles, falling back to the Default profile. */
export async function listProfiles(): Promise<BrowserProfile[]> {
  try {
    const localState = JSON.parse(await readFile(join(getUserDataDir(), "Local State"), "utf8"));
    const cache = localState?.profile?.info_cache as Record<string, { name?: string }> | undefined;
    const profiles = Object.entries(cache ?? {}).map(([dir, info]) => ({ dir, name: info.name || dir }));
    if (profiles.length > 0) {
      return profiles;
    }
  } catch {
    // Fall through to the default profile.
  }
  return [{ dir: "Default", name: "Default" }];
}
