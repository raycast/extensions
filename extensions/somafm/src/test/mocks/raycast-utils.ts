import { vi } from "vitest";

interface DeeplinkParams {
  command: string;
  context?: Record<string, unknown>;
}

export const createDeeplink = vi.fn((params: DeeplinkParams) => {
  return `raycast://deeplink?command=${params.command}&context=${JSON.stringify(params.context)}`;
});

export const showFailureToast = vi.fn();
export const useCachedPromise = vi.fn();

// Runs the wrapped function every time; tests control what it returns through its own mocks.
export const withCache = vi.fn(<Fn extends (...args: never[]) => Promise<unknown>>(fn: Fn) =>
  Object.assign((...args: Parameters<Fn>) => fn(...args), { clearCache: vi.fn() }),
);
