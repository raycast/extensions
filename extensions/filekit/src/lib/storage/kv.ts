import { LocalStorage, showToast, Toast } from "@raycast/api";
import { type KeyValueStore, onDamagedData } from "./versioned";

const DAMAGE_REASON: Record<string, string> = {
  unreadable: "it was damaged",
  unsafe: "it contained unsafe data",
  "newer-version": "a newer FileKit saved it",
  "not-migratable": "it couldn't be upgraded",
  invalid: "it no longer looked right",
};

onDamagedData((key, reason) => {
  void showToast({
    style: Toast.Style.Failure,
    title: "Some FileKit data couldn't be read",
    message: `“${key}” started fresh because ${DAMAGE_REASON[reason]}. The original was kept (as ${key}.damaged).`,
  }).catch(() => undefined);
});

export const raycastStorage: KeyValueStore = {
  getItem: (key) => LocalStorage.getItem(key),
  setItem: (key, value) => LocalStorage.setItem(key, value),
  removeItem: (key) => LocalStorage.removeItem(key),
};
