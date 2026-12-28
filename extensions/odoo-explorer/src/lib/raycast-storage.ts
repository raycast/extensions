import { LocalStorage } from "@raycast/api";
import { KeyValueStore } from "./storage";

export const raycastStore: KeyValueStore = {
  getItem: (key) => LocalStorage.getItem<string>(key),
  setItem: (key, value) => LocalStorage.setItem(key, value),
  removeItem: (key) => LocalStorage.removeItem(key),
};
