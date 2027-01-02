import { expect, it, jest } from "@jest/globals";
import { readFile } from "fs/promises";
import { getUsageLimitsState, revalidateUsageLimits } from "./usage-limits-cache";

jest.mock(
  "@raycast/api",
  () => ({
    Cache: class {
      get() {
        return undefined;
      }
      set() {}
      remove() {}
    },
    getPreferenceValues: () => ({}),
  }),
  { virtual: true },
);
jest.mock("fs/promises", () => ({ readFile: jest.fn() }));
// No Keychain entry, so only the mocked credentials file is read
jest.mock("child_process", () => ({
  exec: (_command: string, callback: (error: Error) => void) => callback(new Error("not found")),
}));

const HOUR_MS = 60 * 60 * 1000;
const limits = { five_hour: { utilization: 16, resets_at: null }, seven_day: null };

const logIn = (accessToken: string, expiresAt?: unknown): void => {
  jest.mocked(readFile).mockResolvedValue(JSON.stringify({ claudeAiOauth: { accessToken, expiresAt } }));
};

// The usage API answers an expired token with a 429, not a 401
const fetchMock = jest.fn<typeof fetch>(async (_url, init) =>
  new Headers(init?.headers).get("Authorization") === "Bearer expired"
    ? new Response("{}", { status: 429, headers: { "retry-after": "3600" } })
    : new Response(JSON.stringify(limits)),
);

globalThis.fetch = fetchMock;

it.each([Date.now() + 45_000, undefined, "soon", 1_700_000_000])(
  "sends a login whose expiry has not clearly passed (%s)",
  async (expiresAt) => {
    logIn("valid", expiresAt);
    await revalidateUsageLimits();
    expect(getUsageLimitsState()).toMatchObject({ data: limits, error: null });
  },
);

it("reports an expired login, keeps the old limits, and loads again once it is renewed", async () => {
  logIn("valid", Date.now() + HOUR_MS);
  await revalidateUsageLimits();
  expect(getUsageLimitsState()).toMatchObject({ data: limits, error: null, isStale: false });

  fetchMock.mockClear();
  logIn("expired", Date.now() - HOUR_MS);
  await revalidateUsageLimits();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(getUsageLimitsState()).toMatchObject({
    data: limits,
    error: { message: expect.stringContaining("login expired") },
    isStale: true,
    isRateLimited: false,
    rateLimitedUntil: null,
    isUsageLimitsAvailable: true,
  });

  logIn("valid", Date.now() + HOUR_MS);
  await revalidateUsageLimits();
  expect(getUsageLimitsState()).toMatchObject({ data: limits, error: null, isStale: false });
});
