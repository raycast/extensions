import { LocalStorage } from "@raycast/api";
import { createBatchStore, type BatchStore } from "./batch-settings";
import { createDeveloperStore, type DeveloperStore } from "./developer-store";
import { createConfigStore, type ConfigStore } from "./persistence";
import { createProfileMetaStore, type ProfileMetaStore } from "./profile-meta";
import { createProfileStore, type ProfileStore } from "./profile-store";
import { createVisibilityStore, type VisibilityStore } from "./visibility";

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

export function createRaycastDeveloperStore(): DeveloperStore {
  return createDeveloperStore(raycastStorage);
}

export function createRaycastProfileMetaStore(): ProfileMetaStore {
  return createProfileMetaStore(raycastStorage);
}

export function createRaycastVisibilityStore(): VisibilityStore {
  return createVisibilityStore(raycastStorage);
}

export function createRaycastBatchStore(): BatchStore {
  return createBatchStore(raycastStorage);
}
