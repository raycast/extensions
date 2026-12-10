import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROFILE_COLOR,
  DEFAULT_PROFILE_ID,
  DEFAULT_PROFILE_NAME,
  isEnvironment,
  maskApiKey,
  mergeProfilesWithPreferences,
  parseProfile,
  parseStoredProfiles,
  resolveActiveEnvironment,
  resolveActiveProfileId,
} from "@src/lib/profiles";
import type { StripeProfile } from "@src/types";

const other: StripeProfile = { id: "profile-1", name: "Side Project", testApiKey: "sk_test_other", color: "#0070F3" };

describe("mergeProfilesWithPreferences", () => {
  it("creates the default profile from legacy preferences when nothing is stored", () => {
    expect(mergeProfilesWithPreferences([], { testApiKey: "sk_test_a", liveApiKey: "sk_live_b" })).toEqual([
      {
        id: DEFAULT_PROFILE_ID,
        name: DEFAULT_PROFILE_NAME,
        color: DEFAULT_PROFILE_COLOR,
        isDefault: true,
        testApiKey: "sk_test_a",
        liveApiKey: "sk_live_b",
      },
    ]);
  });

  it("creates a key-less default profile when preferences are empty", () => {
    const [profile] = mergeProfilesWithPreferences([], { testApiKey: "", liveApiKey: "   " });
    expect(profile.id).toBe(DEFAULT_PROFILE_ID);
    expect(profile.testApiKey).toBeUndefined();
    expect(profile.liveApiKey).toBeUndefined();
  });

  it("keeps a renamed and recoloured default profile and only syncs the keys", () => {
    const stored: StripeProfile[] = [
      { id: DEFAULT_PROFILE_ID, name: "Acme Inc", color: "#F03E3E", accountId: "acct_1", isDefault: true },
      other,
    ];
    const merged = mergeProfilesWithPreferences(stored, { testApiKey: "sk_test_new", liveApiKey: "sk_live_new" });
    expect(merged[0]).toEqual({
      id: DEFAULT_PROFILE_ID,
      name: "Acme Inc",
      color: "#F03E3E",
      accountId: "acct_1",
      isDefault: true,
      testApiKey: "sk_test_new",
      liveApiKey: "sk_live_new",
    });
    expect(merged[1]).toBe(other);
  });

  it("does not wipe keys stored on the default profile when the preferences are empty", () => {
    const stored: StripeProfile[] = [
      { id: DEFAULT_PROFILE_ID, name: "Acme", isDefault: true, testApiKey: "sk_test_kept", liveApiKey: "sk_live_kept" },
    ];
    expect(mergeProfilesWithPreferences(stored, { testApiKey: "", liveApiKey: undefined })[0]).toMatchObject({
      testApiKey: "sk_test_kept",
      liveApiKey: "sk_live_kept",
    });
  });

  it("recognises a default profile by the isDefault flag", () => {
    const stored: StripeProfile[] = [other, { id: "legacy", name: "Legacy", isDefault: true }];
    expect(mergeProfilesWithPreferences(stored, { liveApiKey: "sk_live_x" })[1]).toEqual({
      id: "legacy",
      name: "Legacy",
      isDefault: true,
      liveApiKey: "sk_live_x",
    });
  });

  it("leaves the profiles unchanged when no default profile is stored", () => {
    const stored = [other];
    const merged = mergeProfilesWithPreferences(stored, { testApiKey: "sk_test_a" });
    expect(merged).toEqual([other]);
    expect(merged).not.toBe(stored);
  });

  it("does not mutate its input", () => {
    const stored: StripeProfile[] = [{ id: DEFAULT_PROFILE_ID, name: "Acme", isDefault: true }];
    mergeProfilesWithPreferences(stored, { testApiKey: "sk_test_a" });
    expect(stored[0].testApiKey).toBeUndefined();
  });
});

describe("resolveActiveProfileId", () => {
  const profiles: StripeProfile[] = [{ id: "a", name: "A" }, other];

  it("keeps a stored id that still exists", () => {
    expect(resolveActiveProfileId(profiles, "profile-1")).toBe("profile-1");
  });

  it("falls back to the first profile when the stored id was deleted", () => {
    expect(resolveActiveProfileId(profiles, "deleted")).toBe("a");
  });

  it("falls back to the first profile when nothing is stored", () => {
    expect(resolveActiveProfileId(profiles, null)).toBe("a");
    expect(resolveActiveProfileId(profiles, "")).toBe("a");
  });

  it("returns null without profiles", () => {
    expect(resolveActiveProfileId([], "a")).toBeNull();
  });
});

describe("resolveActiveEnvironment", () => {
  it("keeps a stored value", () => {
    expect(resolveActiveEnvironment("live", { testApiKey: "sk_test_a" })).toBe("live");
    expect(resolveActiveEnvironment("test", { liveApiKey: "sk_live_a" })).toBe("test");
  });

  it("defaults to test when the profile only has a test key", () => {
    expect(resolveActiveEnvironment(undefined, { testApiKey: "sk_test_a" })).toBe("test");
  });

  it("defaults to live otherwise", () => {
    expect(resolveActiveEnvironment(undefined, { liveApiKey: "sk_live_a" })).toBe("live");
    expect(resolveActiveEnvironment(undefined, { testApiKey: "sk_test_a", liveApiKey: "sk_live_a" })).toBe("live");
    expect(resolveActiveEnvironment(undefined, {})).toBe("live");
    expect(resolveActiveEnvironment(undefined, null)).toBe("live");
    expect(resolveActiveEnvironment(undefined, { testApiKey: "sk_test_a", liveApiKey: "  " })).toBe("test");
  });

  it("ignores invalid stored values", () => {
    expect(resolveActiveEnvironment("staging", { testApiKey: "sk_test_a" })).toBe("test");
  });
});

describe("parseStoredProfiles", () => {
  it("returns [] for missing, invalid or non-array JSON", () => {
    expect(parseStoredProfiles(undefined)).toEqual([]);
    expect(parseStoredProfiles("")).toEqual([]);
    expect(parseStoredProfiles("{not json")).toEqual([]);
    expect(parseStoredProfiles('{"id":"a"}')).toEqual([]);
    expect(parseStoredProfiles("null")).toEqual([]);
  });

  it("keeps valid profiles and drops invalid entries", () => {
    const raw = JSON.stringify([
      { id: "a", name: "A", testApiKey: "sk_test_a", isDefault: true, color: "#fff" },
      { id: "b" },
      { name: "no id" },
      null,
      "profile",
      42,
      { id: 7, name: "numeric id" },
      { id: "c", name: "C", liveApiKey: 123, accountId: "", extra: "dropped" },
    ]);
    expect(parseStoredProfiles(raw)).toEqual([
      { id: "a", name: "A", testApiKey: "sk_test_a", isDefault: true, color: "#fff" },
      { id: "c", name: "C" },
    ]);
  });

  it("drops duplicate ids, keeping the first", () => {
    const raw = JSON.stringify([
      { id: "a", name: "First" },
      { id: "a", name: "Second" },
    ]);
    expect(parseStoredProfiles(raw)).toEqual([{ id: "a", name: "First" }]);
  });

  it("only accepts isDefault === true", () => {
    expect(parseProfile({ id: "a", name: "A", isDefault: "yes" })).toEqual({ id: "a", name: "A" });
  });
});

describe("isEnvironment", () => {
  it("accepts only test and live", () => {
    expect(isEnvironment("test")).toBe(true);
    expect(isEnvironment("live")).toBe(true);
    expect(isEnvironment("Live")).toBe(false);
    expect(isEnvironment(undefined)).toBe(false);
  });
});

describe("maskApiKey", () => {
  it("keeps the prefix and the last four characters", () => {
    expect(maskApiKey("sk_live_51Habcdefghijabcd")).toBe("sk_live_…abcd");
    expect(maskApiKey("rk_test_51Hxyz1234")).toBe("rk_test_…1234");
    expect(maskApiKey("pk_51Hxyz9876")).toBe("pk_…9876");
  });

  it("does not reveal short keys", () => {
    expect(maskApiKey("sk_test_ab")).toBe("sk_test_…");
    expect(maskApiKey("abcd")).toBe("…");
  });

  it("returns an empty string for missing keys", () => {
    expect(maskApiKey(undefined)).toBe("");
    expect(maskApiKey("  ")).toBe("");
  });
});
