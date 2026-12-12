import { environment, LocalStorage } from "@raycast/api";
import {
  editGroups,
  readGroups,
  type GroupBook,
  type GroupEdit,
} from "./lib/groups.ts";
import { withNotificationLock } from "./lib/lock.ts";
const KEY = "notification-groups-v1";

/**
 * A successful read produced invalid data. Storage access failures retain their own
 * error and do not enable reset.
 */
export class DamagedGroups extends Error {
  constructor() {
    super("Your saved notification groups are unreadable.");
  }
}

/**
 * Decode the entire book before use. A malformed member must not silently broaden a
 * favorite-group clear.
 */
export async function loadGroups(): Promise<GroupBook> {
  // A transient read failure must never be treated as malformed saved data.
  const raw = await LocalStorage.getItem<string>(KEY);
  try {
    return readGroups(raw);
  } catch {
    throw new DamagedGroups();
  }
}

/**
 * Recheck under lock before removing bad data. Refuse to discard a recovered book or an
 * unavailable store.
 */
export async function resetDamagedGroups(): Promise<void> {
  await withNotificationLock(environment.supportPath, async () => {
    try {
      await loadGroups();
    } catch (error) {
      if (!(error instanceof DamagedGroups)) throw error;
      await LocalStorage.removeItem(KEY);
      return;
    }
    throw new Error("Saved groups are readable again. Refresh the list.");
  });
}

/**
 * Read, compare and persist a group edit inside one mutation lock shared with clear
 * commands.
 */
export async function changeGroups(edit: GroupEdit): Promise<void> {
  await withNotificationLock(environment.supportPath, async () => {
    const next = editGroups(await loadGroups(), edit);
    await LocalStorage.setItem(KEY, JSON.stringify(next));
  });
}
