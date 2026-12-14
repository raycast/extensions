// Where the key lives and how commands find it. Raycast's LocalStorage is an
// encrypted local database; the "Key" preference, when set, wins.

import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { DEFAULT_PORT, Env, KansoError, checkKey, parsePort } from "./client";

const KEY = "kanso.key";

export const env: Env = {
  fetch: (url, init) => fetch(url, init),
  isKansoRunning: () =>
    new Promise((resolve) => {
      const [cmd, args] =
        process.platform === "win32"
          ? ["tasklist", ["/FI", "IMAGENAME eq kanso.exe", "/NH"]]
          : ["pgrep", ["-xi", "kanso"]];
      execFile(cmd, args, (error, stdout) =>
        resolve(process.platform === "win32" ? /kanso\.exe/i.test(stdout) : error === null),
      );
    }),
};

export function port(): number {
  try {
    return parsePort(getPreferenceValues<Preferences>().port);
  } catch (e) {
    if (e instanceof KansoError) throw e;
    return DEFAULT_PORT;
  }
}

export function looksLikeKey(text: string): boolean {
  return /^kcl_\S{8,}$/.test(text.trim());
}

/** Where a key came from. A rejected preference key can only be fixed in preferences. */
export type KeySource = "preference" | "paired";
export type StoredKey = { key: string; source: KeySource };

/** The key to use: the preference, else the paired one. */
export async function currentKey(): Promise<StoredKey | undefined> {
  const preferred = getPreferenceValues<Preferences>().key?.trim();
  if (preferred) return { key: preferred, source: "preference" };
  const paired = await LocalStorage.getItem<string>(KEY);
  return paired ? { key: paired, source: "paired" } : undefined;
}

export async function saveKey(key: string): Promise<void> {
  await LocalStorage.setItem(KEY, key.trim());
}

/** Forgets the paired key, for a 401. */
export async function clearKey(): Promise<void> {
  await LocalStorage.removeItem(KEY);
}

export type Rejected = { step: "needs-key" } | { step: "bad-preference" };
export type KeyCheck = { step: "ready"; key: string } | Rejected;

/**
 * What to do after Kanso refuses `rejected`: a paired key is forgotten and
 * pairing starts again; a preference key would win over any new pairing, so
 * the user is sent to preferences instead.
 */
export async function afterRejection(rejected: StoredKey): Promise<Rejected> {
  if (rejected.source === "preference") return { step: "bad-preference" };
  await clearKey();
  return { step: "needs-key" };
}

/** Does Kanso still accept the stored key? Forgets a rejected paired key. */
export async function checkStoredKey(): Promise<KeyCheck> {
  const stored = await currentKey();
  if (!stored) return { step: "needs-key" };
  if ((await checkKey(env, port(), stored.key)) === "unauthorized") return afterRejection(stored);
  return { step: "ready", key: stored.key };
}
