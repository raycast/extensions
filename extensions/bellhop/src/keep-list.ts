import { environment, LocalStorage } from "@raycast/api";
import { withNotificationLock } from "./lib/lock.ts";
import {
  readRules,
  updateRules,
  editRules,
  type Rule,
  type Duration,
} from "./lib/rules.ts";

const STORAGE_KEY = "kept-apps";

/**
 * Read active rules at the time of the request. Propagate errors so protection never
 * silently disappears.
 */
export async function readKeepList(): Promise<Rule[]> {
  return readRules(await LocalStorage.getItem<string>(STORAGE_KEY));
}

/** Replace one explicitly chosen app’s rule while preserving every unrelated identifier. */
export async function setKept(
  identifier: string,
  duration: Duration,
): Promise<void> {
  await withNotificationLock(environment.supportPath, async () => {
    const rules = await readKeepList();
    await LocalStorage.setItem(
      STORAGE_KEY,
      updateRules(rules, identifier, duration),
    );
  });
}

/**
 * Remove all rules only after the calling view has obtained explicit recovery
 * confirmation.
 */
export async function resetKeepList(): Promise<void> {
  await withNotificationLock(environment.supportPath, () =>
    LocalStorage.removeItem(STORAGE_KEY),
  );
}

/**
 * Apply a single batch without replacing longer or permanent protections with shorter
 * ones.
 */
export async function protectApps(
  identifiers: string[],
  duration: Exclude<Duration, "remove">,
): Promise<void> {
  await withNotificationLock(environment.supportPath, async () => {
    const rules = await readKeepList();
    await LocalStorage.setItem(
      STORAGE_KEY,
      editRules(rules, identifiers, duration),
    );
  });
}
