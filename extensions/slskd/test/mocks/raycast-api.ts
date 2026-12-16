import { vi } from "vitest";

export interface TestPreferences {
  baseUrl: string;
  username: string;
  secret: string;
}

let preferences: TestPreferences = { baseUrl: "http://slskd.test", username: "user", secret: "secret" };

export function setPreferences(values: Partial<TestPreferences>) {
  preferences = { ...preferences, ...values };
}

export function getPreferenceValues<T>(): T {
  return preferences as T;
}

const storage = new Map<string, string>();

export const LocalStorage = {
  getItem: async <T>(key: string) => storage.get(key) as T | undefined,
  setItem: async (key: string, value: string) => void storage.set(key, value),
  removeItem: async (key: string) => void storage.delete(key),
  clear: async () => storage.clear(),
};

export const openExtensionPreferences = vi.fn();
