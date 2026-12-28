import { LocalStorage } from "@raycast/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cachePasswords, loadPasswords } from "../storage/database-cache";
import { launchInactivityTimer, lockIfInactive, recordActivity } from "./inactivity-timer";

vi.mock("@raycast/api", async () => ({
  LocalStorage: (await import("../../test/support/local-storage")).createLocalStorage(),
}));

const PASSWORDS = { "/a.kdbx": "a" };
const MINUTE = 60_000;

beforeEach(async () => {
  vi.useFakeTimers();
  await LocalStorage.clear();
  vi.clearAllMocks();
  await cachePasswords(PASSWORDS);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("lockIfInactive", () => {
  it("keeps the passwords when locking after inactivity is disabled", async () => {
    await lockIfInactive(-1);
    expect(await loadPasswords()).toEqual(PASSWORDS);
  });

  it("keeps the passwords after a recent activity", async () => {
    await recordActivity();
    await vi.advanceTimersByTimeAsync(1 * MINUTE);
    await lockIfInactive(2);
    expect(await loadPasswords()).toEqual(PASSWORDS);
  });

  it("removes the passwords after the inactivity delay", async () => {
    await recordActivity();
    await vi.advanceTimersByTimeAsync(3 * MINUTE);
    await lockIfInactive(2);
    expect(await loadPasswords()).toEqual({});
  });

  it("removes the passwords when no activity was ever recorded", async () => {
    await lockIfInactive(2);
    expect(await loadPasswords()).toEqual({});
  });

  it("removes the passwords at each opening when locking immediately", async () => {
    await recordActivity();
    await vi.advanceTimersByTimeAsync(1000);
    await lockIfInactive(0);
    expect(await loadPasswords()).toEqual({});
  });
});

describe("lockIfInactive with Quick Unlock", () => {
  it("keeps the passwords, locked behind Quick Unlock, after the inactivity delay", async () => {
    expect(await lockIfInactive(2, true)).toBe(true);
    expect(await loadPasswords()).toEqual(PASSWORDS);
  });

  it("stays locked until an activity is recorded, as Quick Unlock does", async () => {
    expect(await lockIfInactive(2, true)).toBe(true);
    await recordActivity();
    expect(await lockIfInactive(2, true)).toBe(false);
  });

  it("doesn't lock after a recent activity", async () => {
    await recordActivity();
    expect(await lockIfInactive(2, true)).toBe(false);
  });

  it("doesn't lock behind Quick Unlock when no password is cached", async () => {
    await LocalStorage.clear();
    expect(await lockIfInactive(2, true)).toBe(false);
  });
});

describe("launchInactivityTimer", () => {
  const activityRecords = () => vi.mocked(LocalStorage.setItem).mock.calls.filter(([key]) => key === "lastActivity");

  it("records an activity as soon as it starts, as opening Search is one", async () => {
    const stop = launchInactivityTimer();
    await vi.advanceTimersByTimeAsync(0);
    stop();
    expect(activityRecords()).toHaveLength(1);
  });

  it("records no activity once stopped", async () => {
    const stop = launchInactivityTimer();
    await vi.advanceTimersByTimeAsync(5000);
    stop();
    await vi.advanceTimersByTimeAsync(1 * MINUTE);
    // at the start, then after 5 seconds
    expect(activityRecords()).toHaveLength(2);
  });
});
