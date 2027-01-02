import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import lockfile from "proper-lockfile";

const KEY = "profile-data";
/** Changes with every deletion and holds nothing else. */
const DELETION_KEY = "profile-data-deletion";
/** A lock that a run which crashed left behind is taken over after this time. */
const STALE = 10_000;
/** Waits longer than that, about 20 seconds in all. */
const RETRIES = { retries: 30, factor: 1.2, minTimeout: 100, maxTimeout: 1000 };

/** Raycast's LocalStorage, or a stand-in for it. */
export interface Storage {
  getItem(key: string): Promise<string | undefined>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** The data while no other run can change it. */
export interface ProfileAccess {
  read(): Promise<string | undefined>;
  write(data: string): Promise<void>;
  deletion(): Promise<string | undefined>;
}

/** Where the profile data is kept: one entry, so that never only half of it is written. */
export interface ProfileStore {
  read(): Promise<string | undefined>;
  /** Differs after a deletion, so that a run begun before one can tell. */
  deletion(): Promise<string | undefined>;
  /** Runs while no other command or process changes the data. The only way to write it. */
  exclusive<T>(task: (access: ProfileAccess) => Promise<T>): Promise<T>;
  delete(): Promise<void>;
}

/** All commands share the directory, and with it the lock. */
export function lockedProfileStore(storage: Storage, directory: string, retries = RETRIES): ProfileStore {
  const read = () => storage.getItem(KEY);
  const deletion = () => storage.getItem(DELETION_KEY);

  async function locked<T>(task: (assertHeld: () => void) => Promise<T>): Promise<T> {
    let lost = false;
    let release: () => Promise<void>;
    try {
      await mkdir(directory, { recursive: true });
      release = await lockfile.lock(join(directory, KEY), {
        realpath: false,
        stale: STALE,
        retries,
        // The default throws from a timer, which would end the command.
        onCompromised: () => void (lost = true),
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ELOCKED") {
        throw new Error("The stored profile data is in use by another run. Try again in a moment.");
      }
      throw new Error(`Could not lock the stored profile data: ${error instanceof Error ? error.message : error}`);
    }
    const since = Date.now();
    try {
      return await task(() => {
        // After a long sleep another run may have taken the lock over before this one is told.
        if (lost || Date.now() - since >= STALE) {
          throw new Error("The lock on the stored profile data expired, so nothing was changed. Try again.");
        }
      });
    } finally {
      // A lock that cannot be released goes stale.
      await release().catch(() => {});
    }
  }

  return {
    read,
    deletion,
    exclusive: (task) =>
      locked((assertHeld) =>
        task({
          read,
          deletion,
          write: async (data) => {
            assertHeld();
            await storage.setItem(KEY, data);
          },
        }),
      ),
    delete: () =>
      locked(async (assertHeld) => {
        assertHeld();
        await storage.setItem(DELETION_KEY, randomUUID());
        await storage.removeItem(KEY);
      }),
  };
}
