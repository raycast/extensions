import { LocalStorage } from "@raycast/api";
import { createCheatsheetRepository, type StoredValueStore } from "./cheatsheetRepository";

const raycastStore: StoredValueStore = {
  allItems: () => LocalStorage.allItems(),
  getItem: (key) => LocalStorage.getItem(key),
  setItem: (key, value) => LocalStorage.setItem(key, value),
  removeItem: (key) => LocalStorage.removeItem(key),
};

export const cheatsheetRepository = createCheatsheetRepository(raycastStore);
