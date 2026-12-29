// The Raycast host provides these exports at runtime. Vitest runs in Node.
import { vi } from "vitest";

export const LocalStorage = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  allItems: vi.fn(),
};
export const getPreferenceValues = vi.fn();
export const open = vi.fn();
export const closeMainWindow = vi.fn();
export const showToast = vi.fn();
export const Toast = { Style: { Failure: "failure" } };
