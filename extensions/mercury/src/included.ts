import { join } from "node:path";
import { fakerKey } from "@chrismessina/raycast-faker";
import { environment, LocalStorage } from "@raycast/api";
import { withFileLock } from "./file-lock";

// Named for the menu bar, which had this list first. Renaming it would reset everyone's choices.
const EXCLUDED_KEY = "menu-bar-excluded-accounts";
const HIDDEN_KEY = "widget-hidden-balances";
export const TOTAL = "total";

async function readList(key: string): Promise<string[]> {
  const raw = await LocalStorage.getItem<string>(fakerKey(key));
  return raw ? (JSON.parse(raw) as string[]) : [];
}

/** Change a saved list under a lock, since several commands and widgets can change it. Returns the new list. */
function updateList(key: string, lockName: string, update: (list: string[]) => string[]): Promise<string[]> {
  return withFileLock(join(environment.supportPath, "locks", lockName), async () => {
    const next = update(await readList(key));
    await LocalStorage.setItem(fakerKey(key), JSON.stringify(next));
    return next;
  });
}

/** Which balances the widgets mask: account IDs, and `TOTAL`. */
export const readHidden = () => readList(HIDDEN_KEY);

export const setHidden = (ids: string[], hide: boolean) =>
  updateList(HIDDEN_KEY, "hidden-balances", (list) => {
    const others = list.filter((value) => !ids.includes(value));
    return hide ? [...others, ...ids] : others;
  });

/** IDs of the accounts left out of the menu bar total and the widgets. */
export const readExcluded = () => readList(EXCLUDED_KEY);

export const setIncluded = (id: string, include: boolean) =>
  updateList(EXCLUDED_KEY, "excluded-accounts", (list) => {
    const others = list.filter((value) => value !== id);
    return include ? others : [...others, id];
  });
