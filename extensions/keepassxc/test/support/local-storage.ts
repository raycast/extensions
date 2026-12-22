import { vi } from "vitest";

/**
 * Creates an in-memory replacement of Raycast's `LocalStorage`, whose methods are spies
 *
 * @returns The storage
 */
const createLocalStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: vi.fn(async (key: string) => items.get(key)),
    setItem: vi.fn(async (key: string, value: string | number | boolean) => void items.set(key, String(value))),
    removeItem: vi.fn(async (key: string) => void items.delete(key)),
    clear: vi.fn(async () => items.clear()),
  };
};

export { createLocalStorage };
