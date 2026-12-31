import { existsSync, readdirSync } from "node:fs";
import { Cache, LocalStorage } from "@raycast/api";

/** The channel list, stored because building it takes dozens of requests. */
export const CHANNELS_KEY = "sunsama-channels";
/** The channel new tasks default to. */
export const DEFAULT_CHANNEL_KEY = "sunsama-default-channel";
/** The channel the last task was created in. */
export const LAST_CHANNEL_KEY = "sunsama-last-channel";

/**
 * Remove what is stored about the signed-in account, so the next one to sign in
 * doesn't see it. `keepPicks` leaves the default and last-used channels, for a
 * sign-in that merely expired. Credentials are handled in `mcp`.
 */
export async function clearAccountData(keepPicks = false): Promise<void> {
  await LocalStorage.removeItem(CHANNELS_KEY);
  if (!keepPicks) {
    await LocalStorage.removeItem(DEFAULT_CHANNEL_KEY);
    await LocalStorage.removeItem(LAST_CHANNEL_KEY);
  }
  clearCaches();
}

/**
 * Empty every cache the extension has on disk. `useCachedPromise` keeps one per
 * loader, in a folder named after a hash of it, so they are found by listing
 * the folders. Clearing the default cache alone would leave them all behind.
 */
function clearCaches(): void {
  const root = new Cache();
  root.clear();
  if (!existsSync(root.storageDirectory)) return;
  for (const entry of readdirSync(root.storageDirectory, {
    withFileTypes: true,
  })) {
    if (entry.isDirectory()) new Cache({ namespace: entry.name }).clear();
  }
}
