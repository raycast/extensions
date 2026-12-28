import { LocalStorage } from "@raycast/api";

import { deletePasswords, loadPasswords } from "../storage/database-cache";
import { showStorageError } from "../storage/local-storage";

/** `LocalStorage` key of the timestamp of the last activity */
const LAST_ACTIVITY_KEY = "lastActivity";

/**
 * Checks whether the user has performed an activity recently
 *
 * @param lockAfterInactivity - The number of minutes of inactivity after which the databases are locked
 * @returns Whether the user has performed an activity in the last `lockAfterInactivity` minutes
 */
const hasRecentActivity = async (lockAfterInactivity: number): Promise<boolean> => {
  const lastActivity = await LocalStorage.getItem(LAST_ACTIVITY_KEY);
  if (lastActivity) {
    const timeDiff = (Date.now() - Number(lastActivity)) / 60000;
    return timeDiff <= lockAfterInactivity;
  }
  return false;
};

/**
 * Records an activity now, in `LocalStorage`
 */
const recordActivity = (): Promise<void> => LocalStorage.setItem(LAST_ACTIVITY_KEY, Date.now());

/**
 * Records an activity now, then every 5 seconds until stopped
 *
 * This is used to detect user inactivity and lock the databases after the
 * `lockAfterInactivity` time. The activity is recorded at once, as Search can
 * be closed before the first interval
 *
 * @returns A function stopping the interval
 */
const launchInactivityTimer = (): (() => void) => {
  recordActivity().catch(showStorageError);
  const interval = setInterval(() => recordActivity().catch(showStorageError), 5000);
  return () => clearInterval(interval);
};

/**
 * Locks every database with a password, by removing the cached passwords, if the
 * user has performed no activity in the last `lockAfterInactivity` minutes
 *
 * With Quick Unlock, the cached passwords are kept instead: the databases stay locked until
 * the user unlocks them with it, which records an activity
 *
 * @param lockAfterInactivity - The number of minutes of inactivity after which the databases
 * are locked, at each opening if 0, never if negative
 * @param quickUnlock - Whether Quick Unlock is enabled
 * @returns Whether the databases are locked behind Quick Unlock, their passwords kept
 */
const lockIfInactive = async (lockAfterInactivity: number, quickUnlock = false): Promise<boolean> => {
  if (lockAfterInactivity < 0 || (await hasRecentActivity(lockAfterInactivity))) return false;
  if (quickUnlock && Object.keys(await loadPasswords()).length > 0) return true;
  await deletePasswords();
  return false;
};

export { launchInactivityTimer, lockIfInactive, recordActivity };
