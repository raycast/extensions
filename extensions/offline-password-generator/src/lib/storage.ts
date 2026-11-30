import { LocalStorage } from "@raycast/api";
import { createConfigStore, type ConfigStore } from "./persistence";
import { createProfileStore, type ProfileStore } from "./profile-store";

const raycastStorage = {
  getItem: (key: string) => LocalStorage.getItem(key),
  setItem: (key: string, value: string) => LocalStorage.setItem(key, value),
  removeItem: (key: string) => LocalStorage.removeItem(key),
};

export function createRaycastConfigStore(): ConfigStore {
  return createConfigStore(raycastStorage);
}

export function createRaycastProfileStore(): ProfileStore {
  return createProfileStore(raycastStorage);
}
