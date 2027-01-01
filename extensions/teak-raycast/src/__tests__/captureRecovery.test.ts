import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { Effect } from "effect";
import {
  createRaycastApiMock,
  raycastLocalStorageMock,
  seedTeakSignIn,
} from "./raycastApiMock";

const toasts: { title: string; message?: string }[] = [];
mock.module("@raycast/api", () => ({
  ...createRaycastApiMock(false),
  Toast: { Style: { Failure: "failure" } },
  showToast: (options: (typeof toasts)[number]) => {
    toasts.push(options);
    return Promise.resolve({});
  },
  open: () => Promise.resolve(),
}));
const { ensureCredentialsForNoViewCommand } = await import("../lib/capture");
const originalFetch = globalThis.fetch;
beforeEach(() => {
  toasts.length = 0;
});
afterEach(async () => {
  globalThis.fetch = originalFetch;
  for (const key of Object.keys(await raycastLocalStorageMock.allItems())) {
    await raycastLocalStorageMock.removeItem(key);
  }
});

test("a no-view command without a sign-in asks to sign in and stops", async () => {
  globalThis.fetch = (() => {
    throw new Error("Background capture must not contact Teak");
  }) as unknown as typeof fetch;
  expect(await Effect.runPromise(ensureCredentialsForNoViewCommand)).toBe(
    false,
  );
  expect(toasts).toMatchObject([{ title: "Sign in to Teak" }]);
});

test("a no-view command with a fresh sign-in goes ahead without the network", async () => {
  await seedTeakSignIn();
  globalThis.fetch = (() => {
    throw new Error("A fresh sign-in needs no request");
  }) as unknown as typeof fetch;
  expect(await Effect.runPromise(ensureCredentialsForNoViewCommand)).toBe(true);
  expect(toasts).toEqual([]);
});

test("no-view discovery outage shows a connection failure and stops", async () => {
  await seedTeakSignIn({ expired: true });
  globalThis.fetch = (() =>
    Promise.reject(new Error("Offline"))) as unknown as typeof fetch;
  expect(await Effect.runPromise(ensureCredentialsForNoViewCommand)).toBe(
    false,
  );
  expect(toasts).toMatchObject([
    {
      title: "Unable to reach Teak",
      message:
        "Unable to reach Teak. Check your internet connection and try again.",
    },
  ]);
});
