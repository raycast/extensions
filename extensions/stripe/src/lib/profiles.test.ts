import { describe, expect, it } from "vitest";
import { getKeyFingerprint } from "@src/lib/key-fingerprint";
import {
  DEFAULT_PROFILE_COLOR,
  DEFAULT_PROFILE_ID,
  DEFAULT_PROFILE_NAME,
  isEnvironment,
  maskApiKey,
  mergeProfilesWithPreferences,
  parseProfile,
  parseStoredProfilesResult,
  resolveActiveEnvironment,
  resolveActiveProfileId,
  resolveEnvironmentForProfile,
} from "@src/lib/profiles";
import type { StripeProfile } from "@src/types";

const parseStoredProfiles = (raw: string | undefined | null) => parseStoredProfilesResult(raw).profiles;

/** Builds fake Stripe-shaped keys at runtime so no key-shaped literal lives in the source. */
const fakeKey = (type: "sk" | "rk" | "pk", mode: "test" | "live" | null, body: string) =>
  [type, mode, body].filter((part) => part !== null).join("_");

const other: StripeProfile = {
  id: "profile-1",
  name: "Side Project",
  testApiKey: fakeKey("sk", "test", "other"),
  color: "#0070F3",
};

describe("mergeProfilesWithPreferences", () => {
  it("keeps readOnly and defaultEnvironment on the default profile while syncing its keys", () => {
    const stored: StripeProfile[] = [
      { id: DEFAULT_PROFILE_ID, name: "Mine", isDefault: true, readOnly: true, defaultEnvironment: "test" },
    ];
    const [merged] = mergeProfilesWithPreferences(stored, { testApiKey: fakeKey("rk", "test", "a") });
    expect(merged).toMatchObject({
      readOnly: true,
      defaultEnvironment: "test",
      testApiKey: fakeKey("rk", "test", "a"),
    });
  });

  it("creates the default profile from legacy preferences when nothing is stored", () => {
    expect(
      mergeProfilesWithPreferences([], {
        testApiKey: fakeKey("sk", "test", "a"),
        liveApiKey: fakeKey("sk", "live", "b"),
      }),
    ).toEqual([
      {
        id: DEFAULT_PROFILE_ID,
        name: DEFAULT_PROFILE_NAME,
        color: DEFAULT_PROFILE_COLOR,
        isDefault: true,
        testApiKey: fakeKey("sk", "test", "a"),
        liveApiKey: fakeKey("sk", "live", "b"),
        preferenceKeyFingerprints: {
          test: getKeyFingerprint(fakeKey("sk", "test", "a")),
          live: getKeyFingerprint(fakeKey("sk", "live", "b")),
        },
      },
    ]);
  });

  it("creates a key-less default profile when preferences are empty", () => {
    const [profile] = mergeProfilesWithPreferences([], { testApiKey: "", liveApiKey: "   " });
    expect(profile.id).toBe(DEFAULT_PROFILE_ID);
    expect(profile.testApiKey).toBeUndefined();
    expect(profile.liveApiKey).toBeUndefined();
    expect(profile.preferenceKeyFingerprints).toEqual({});
  });

  it("keeps a renamed and recolored default profile and only syncs the keys", () => {
    const stored: StripeProfile[] = [
      { id: DEFAULT_PROFILE_ID, name: "Acme Inc", color: "#F03E3E", accountId: "acct_1", isDefault: true },
      other,
    ];
    const merged = mergeProfilesWithPreferences(stored, {
      testApiKey: fakeKey("sk", "test", "new"),
      liveApiKey: fakeKey("sk", "live", "new"),
    });
    expect(merged[0]).toEqual({
      id: DEFAULT_PROFILE_ID,
      name: "Acme Inc",
      color: "#F03E3E",
      accountId: "acct_1",
      isDefault: true,
      testApiKey: fakeKey("sk", "test", "new"),
      liveApiKey: fakeKey("sk", "live", "new"),
      preferenceKeyFingerprints: {
        test: getKeyFingerprint(fakeKey("sk", "test", "new")),
        live: getKeyFingerprint(fakeKey("sk", "live", "new")),
      },
    });
    expect(merged[1]).toBe(other);
  });

  describe("key sources", () => {
    const fp = getKeyFingerprint;
    const base = { id: DEFAULT_PROFILE_ID, name: "Acme", isDefault: true } as const;

    it("removes a key last synced from Preferences when the preference is cleared", () => {
      const stored: StripeProfile[] = [
        {
          ...base,
          testApiKey: fakeKey("sk", "test", "pref"),
          liveApiKey: fakeKey("sk", "live", "leaked"),
          preferenceKeyFingerprints: {
            test: fp(fakeKey("sk", "test", "pref")),
            live: fp(fakeKey("sk", "live", "leaked")),
          },
        },
      ];
      const [merged] = mergeProfilesWithPreferences(stored, {
        testApiKey: fakeKey("sk", "test", "pref"),
        liveApiKey: "",
      });
      expect(merged.testApiKey).toBe(fakeKey("sk", "test", "pref"));
      expect(merged.liveApiKey).toBeUndefined();
      expect(merged.preferenceKeyFingerprints).toEqual({ test: fp(fakeKey("sk", "test", "pref")) });
    });

    it("keeps a key entered in Manage Profiles when the preference is empty", () => {
      const stored: StripeProfile[] = [
        { ...base, liveApiKey: fakeKey("sk", "live", "manual"), preferenceKeyFingerprints: {} },
      ];
      const [merged] = mergeProfilesWithPreferences(stored, { testApiKey: "", liveApiKey: undefined });
      expect(merged.liveApiKey).toBe(fakeKey("sk", "live", "manual"));
      expect(merged.preferenceKeyFingerprints).toEqual({});
    });

    it("keeps a key edited in Manage Profiles after it was synced, once the preference is empty", () => {
      const stored: StripeProfile[] = [
        {
          ...base,
          testApiKey: fakeKey("sk", "test", "edited"),
          preferenceKeyFingerprints: { test: fp(fakeKey("sk", "test", "old_pref")) },
        },
      ];
      expect(mergeProfilesWithPreferences(stored, {})[0].testApiKey).toBe(fakeKey("sk", "test", "edited"));
    });

    it("lets a set preference win over a key entered in Manage Profiles, and marks it", () => {
      const stored: StripeProfile[] = [
        { ...base, testApiKey: fakeKey("sk", "test", "manual"), preferenceKeyFingerprints: {} },
      ];
      const [merged] = mergeProfilesWithPreferences(stored, { testApiKey: ` ${fakeKey("sk", "test", "pref")} ` });
      expect(merged.testApiKey).toBe(fakeKey("sk", "test", "pref"));
      expect(merged.preferenceKeyFingerprints).toEqual({ test: fp(fakeKey("sk", "test", "pref")) });
    });

    it("uses a rotated preference key", () => {
      const stored: StripeProfile[] = [
        {
          ...base,
          liveApiKey: fakeKey("sk", "live", "old"),
          preferenceKeyFingerprints: { live: fp(fakeKey("sk", "live", "old")) },
        },
      ];
      const [merged] = mergeProfilesWithPreferences(stored, { liveApiKey: fakeKey("sk", "live", "new") });
      expect(merged.liveApiKey).toBe(fakeKey("sk", "live", "new"));
      expect(merged.preferenceKeyFingerprints).toEqual({ live: fp(fakeKey("sk", "live", "new")) });
    });

    it("is stable once synced", () => {
      const keys = { testApiKey: fakeKey("sk", "test", "a") };
      const once = mergeProfilesWithPreferences([{ ...base, liveApiKey: fakeKey("sk", "live", "manual") }], keys);
      // Upgrade: the unmarked live key is treated as from Preferences and removed; the result is then stable.
      expect(once[0].liveApiKey).toBeUndefined();
      expect(mergeProfilesWithPreferences(once, keys)).toEqual(once);
    });

    describe("upgrade from a version without key markers", () => {
      // The previous version copied the preference keys onto the stored default profile on every launch.
      const legacy: StripeProfile[] = [
        {
          ...base,
          testApiKey: fakeKey("sk", "test", "pref"),
          liveApiKey: fakeKey("sk", "live", "pref"),
          color: "#F03E3E",
        },
        other,
      ];

      it("treats the stored default keys as from Preferences and removes the ones cleared there", () => {
        const merged = mergeProfilesWithPreferences(legacy, {
          testApiKey: fakeKey("sk", "test", "pref"),
          liveApiKey: "",
        });
        expect(merged[0]).toEqual({
          ...base,
          color: "#F03E3E",
          testApiKey: fakeKey("sk", "test", "pref"),
          preferenceKeyFingerprints: { test: fp(fakeKey("sk", "test", "pref")) },
        });
        expect(merged[1]).toBe(other);
      });

      it("removes both keys when both preferences are empty", () => {
        const [merged] = mergeProfilesWithPreferences(legacy, {});
        expect(merged.testApiKey).toBeUndefined();
        expect(merged.liveApiKey).toBeUndefined();
        expect(merged.preferenceKeyFingerprints).toEqual({});
      });

      it("marks keys that are still set in Preferences", () => {
        const [merged] = mergeProfilesWithPreferences(legacy, {
          testApiKey: fakeKey("sk", "test", "pref"),
          liveApiKey: fakeKey("sk", "live", "pref"),
        });
        expect(merged.preferenceKeyFingerprints).toEqual({
          test: fp(fakeKey("sk", "test", "pref")),
          live: fp(fakeKey("sk", "live", "pref")),
        });
      });
    });

    it("never stores the raw key in the markers", () => {
      const [merged] = mergeProfilesWithPreferences([], { liveApiKey: fakeKey("sk", "live", "FAKEsecret123456") });
      expect(JSON.stringify(merged.preferenceKeyFingerprints)).not.toContain("secret");
    });
  });

  it("recognizes a default profile by the isDefault flag", () => {
    const stored: StripeProfile[] = [other, { id: "legacy", name: "Legacy", isDefault: true }];
    expect(mergeProfilesWithPreferences(stored, { liveApiKey: fakeKey("sk", "live", "x") })[1]).toEqual({
      id: "legacy",
      name: "Legacy",
      isDefault: true,
      liveApiKey: fakeKey("sk", "live", "x"),
      preferenceKeyFingerprints: { live: getKeyFingerprint(fakeKey("sk", "live", "x")) },
    });
  });

  it("leaves the profiles unchanged when no default profile is stored", () => {
    const stored = [other];
    const merged = mergeProfilesWithPreferences(stored, { testApiKey: fakeKey("sk", "test", "a") });
    expect(merged).toEqual([other]);
    expect(merged).not.toBe(stored);
  });

  it("does not mutate its input", () => {
    const stored: StripeProfile[] = [{ id: DEFAULT_PROFILE_ID, name: "Acme", isDefault: true }];
    mergeProfilesWithPreferences(stored, { testApiKey: fakeKey("sk", "test", "a") });
    expect(stored[0].testApiKey).toBeUndefined();
  });
});

describe("resolveActiveProfileId", () => {
  const profiles: StripeProfile[] = [{ id: "a", name: "A" }, other];

  it("keeps a stored id that still exists", () => {
    expect(resolveActiveProfileId(profiles, "profile-1")).toBe("profile-1");
  });

  it("falls back to the first profile with a key when the stored id was deleted", () => {
    expect(resolveActiveProfileId(profiles, "deleted")).toBe("profile-1");
  });

  it("skips a key-less default profile when another profile has a key", () => {
    const withDefault: StripeProfile[] = [{ id: DEFAULT_PROFILE_ID, name: "Default", isDefault: true }, other];
    expect(resolveActiveProfileId(withDefault, null)).toBe("profile-1");
  });

  it("falls back to the first profile when none has a key", () => {
    expect(
      resolveActiveProfileId(
        [
          { id: "a", name: "A" },
          { id: "b", name: "B" },
        ],
        "deleted",
      ),
    ).toBe("a");
  });

  it("keeps a stored id even when that profile has no key", () => {
    expect(resolveActiveProfileId(profiles, "a")).toBe("a");
  });

  it("falls back when nothing is stored", () => {
    expect(resolveActiveProfileId(profiles, null)).toBe("profile-1");
    expect(resolveActiveProfileId(profiles, "")).toBe("profile-1");
  });

  it("returns null without profiles", () => {
    expect(resolveActiveProfileId([], "a")).toBeNull();
  });
});

describe("resolveActiveEnvironment", () => {
  it("keeps a stored value", () => {
    expect(resolveActiveEnvironment("live", { testApiKey: fakeKey("sk", "test", "a") })).toBe("live");
    expect(resolveActiveEnvironment("test", { liveApiKey: fakeKey("sk", "live", "a") })).toBe("test");
  });

  it("defaults to test when the profile only has a test key", () => {
    expect(resolveActiveEnvironment(undefined, { testApiKey: fakeKey("sk", "test", "a") })).toBe("test");
  });

  it("defaults to live otherwise", () => {
    expect(resolveActiveEnvironment(undefined, { liveApiKey: fakeKey("sk", "live", "a") })).toBe("live");
    expect(
      resolveActiveEnvironment(undefined, {
        testApiKey: fakeKey("sk", "test", "a"),
        liveApiKey: fakeKey("sk", "live", "a"),
      }),
    ).toBe("live");
    expect(resolveActiveEnvironment(undefined, {})).toBe("live");
    expect(resolveActiveEnvironment(undefined, null)).toBe("live");
    expect(resolveActiveEnvironment(undefined, { testApiKey: fakeKey("sk", "test", "a"), liveApiKey: "  " })).toBe(
      "test",
    );
  });

  it("ignores invalid stored values", () => {
    expect(resolveActiveEnvironment("staging", { testApiKey: fakeKey("sk", "test", "a") })).toBe("test");
  });

  it("uses the profile's default environment when nothing is stored and the profile has that key", () => {
    const both = { testApiKey: fakeKey("sk", "test", "a"), liveApiKey: fakeKey("rk", "live", "a") };
    expect(resolveActiveEnvironment(undefined, { ...both, defaultEnvironment: "test" })).toBe("test");
    expect(resolveActiveEnvironment(undefined, { liveApiKey: both.liveApiKey, defaultEnvironment: "test" })).toBe(
      "live",
    );
  });

  it("a stored value still wins over the profile's default environment", () => {
    const both = { testApiKey: fakeKey("sk", "test", "a"), liveApiKey: fakeKey("rk", "live", "a") };
    expect(resolveActiveEnvironment("live", { ...both, defaultEnvironment: "test" })).toBe("live");
  });
});

describe("resolveEnvironmentForProfile", () => {
  const test = fakeKey("sk", "test", "a");
  const live = fakeKey("rk", "live", "a");

  it("applies the default environment when the profile has a key for it", () => {
    expect(
      resolveEnvironmentForProfile({ testApiKey: test, liveApiKey: live, defaultEnvironment: "test" }, "live"),
    ).toBe("test");
    expect(
      resolveEnvironmentForProfile({ testApiKey: test, liveApiKey: live, defaultEnvironment: "live" }, "test"),
    ).toBe("live");
  });

  it("ignores a default environment without a key and keeps the current one if possible", () => {
    expect(resolveEnvironmentForProfile({ testApiKey: test, defaultEnvironment: "live" }, "test")).toBe("test");
  });

  it("keeps the current environment when there is no default (last used)", () => {
    expect(resolveEnvironmentForProfile({ testApiKey: test, liveApiKey: live }, "test")).toBe("test");
    expect(resolveEnvironmentForProfile({ testApiKey: test, liveApiKey: live }, "live")).toBe("live");
  });

  it("keeps the current environment when the profile has no key for it", () => {
    expect(resolveEnvironmentForProfile({ testApiKey: test }, "live")).toBe("live");
    expect(resolveEnvironmentForProfile({ liveApiKey: live, defaultEnvironment: "test" }, "test")).toBe("test");
    expect(resolveEnvironmentForProfile({ liveApiKey: live, testApiKey: "  " }, "test")).toBe("test");
  });

  it("falls back to whichever key exists when coming from a profile without keys", () => {
    const fromKeyless = { fromKeylessProfile: true };
    expect(resolveEnvironmentForProfile({ testApiKey: test }, "live", fromKeyless)).toBe("test");
    expect(resolveEnvironmentForProfile({ liveApiKey: live, testApiKey: "  " }, "test", fromKeyless)).toBe("live");
    expect(resolveEnvironmentForProfile({}, "live", fromKeyless)).toBe("live");
  });

  it("keeps the current environment for a profile without keys", () => {
    expect(resolveEnvironmentForProfile({}, "test")).toBe("test");
    expect(resolveEnvironmentForProfile(null, "live")).toBe("live");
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
      { id: "a", name: "A", testApiKey: fakeKey("sk", "test", "a"), isDefault: true, color: "#fff" },
      { id: "b" },
      { name: "no id" },
      null,
      "profile",
      42,
      { id: 7, name: "numeric id" },
      { id: "c", name: "C", liveApiKey: 123, accountId: "", extra: "dropped" },
    ]);
    expect(parseStoredProfiles(raw)).toEqual([
      { id: "a", name: "A", testApiKey: fakeKey("sk", "test", "a"), isDefault: true, color: "#fff" },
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

  it("keeps the key source markers, including an empty one, and drops non-string values", () => {
    expect(parseProfile({ id: "a", name: "A", preferenceKeyFingerprints: {} })).toEqual({
      id: "a",
      name: "A",
      preferenceKeyFingerprints: {},
    });
    expect(parseProfile({ id: "a", name: "A", preferenceKeyFingerprints: { test: "abc", live: 1 } })).toEqual({
      id: "a",
      name: "A",
      preferenceKeyFingerprints: { test: "abc" },
    });
    expect(parseProfile({ id: "a", name: "A", preferenceKeyFingerprints: "x" })).toEqual({ id: "a", name: "A" });
  });

  it("parses readOnly and defaultEnvironment, dropping invalid values", () => {
    expect(parseProfile({ id: "a", name: "A", readOnly: true, defaultEnvironment: "test" })).toEqual({
      id: "a",
      name: "A",
      readOnly: true,
      defaultEnvironment: "test",
    });
    // An explicit false ("allow writes") is kept, so the form doesn't re-suggest read-only for an rk_ key.
    expect(parseProfile({ id: "a", name: "A", readOnly: false, defaultEnvironment: "live" })).toEqual({
      id: "a",
      name: "A",
      readOnly: false,
      defaultEnvironment: "live",
    });
    expect(parseProfile({ id: "a", name: "A", readOnly: "yes", defaultEnvironment: "staging" })).toEqual({
      id: "a",
      name: "A",
    });
  });

  it("parses profiles saved before readOnly and defaultEnvironment existed", () => {
    const raw = JSON.stringify([
      { id: "default", name: "Default Account", isDefault: true, testApiKey: fakeKey("sk", "test", "a") },
      { id: "b", name: "B", liveApiKey: fakeKey("rk", "live", "b"), color: "#fff" },
    ]);
    const { profiles, corrupt, dropped } = parseStoredProfilesResult(raw);
    expect(corrupt).toBe(false);
    expect(dropped).toBe(0);
    expect(profiles).toHaveLength(2);
    for (const profile of profiles) {
      expect(profile.readOnly).toBeUndefined();
      expect(profile.defaultEnvironment).toBeUndefined();
    }
  });

  it("only accepts isDefault === true", () => {
    expect(parseProfile({ id: "a", name: "A", isDefault: "yes" })).toEqual({ id: "a", name: "A" });
  });
});

describe("parseStoredProfilesResult", () => {
  it("treats missing and empty values as nothing stored", () => {
    expect(parseStoredProfilesResult(undefined)).toEqual({ profiles: [], corrupt: false, dropped: 0 });
    expect(parseStoredProfilesResult("")).toEqual({ profiles: [], corrupt: false, dropped: 0 });
    expect(parseStoredProfilesResult("[]")).toEqual({ profiles: [], corrupt: false, dropped: 0 });
  });

  it("flags unparseable JSON and non-arrays as corrupt", () => {
    expect(parseStoredProfilesResult("{not json").corrupt).toBe(true);
    expect(parseStoredProfilesResult('{"id":"a"}').corrupt).toBe(true);
    expect(parseStoredProfilesResult("null").corrupt).toBe(true);
  });

  it("flags a non-empty array without a valid entry as corrupt", () => {
    expect(parseStoredProfilesResult(JSON.stringify([{ id: 1 }, null]))).toEqual({
      profiles: [],
      corrupt: true,
      dropped: 2,
    });
  });

  it("counts dropped entries when some are valid", () => {
    expect(parseStoredProfilesResult(JSON.stringify([{ id: "a", name: "A" }, { id: "b" }]))).toEqual({
      profiles: [{ id: "a", name: "A" }],
      corrupt: false,
      dropped: 1,
    });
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
    expect(maskApiKey(fakeKey("sk", "live", "FAKEFAKEFAKEabcd"))).toBe(fakeKey("sk", "live", "…abcd"));
    expect(maskApiKey(fakeKey("rk", "test", "FAKEFAKE1234"))).toBe(fakeKey("rk", "test", "…1234"));
    expect(maskApiKey(fakeKey("pk", null, "FAKEFAKE9876"))).toBe(fakeKey("pk", null, "…9876"));
  });

  it("shows the last four only when at least 12 characters follow the prefix", () => {
    expect(maskApiKey(fakeKey("sk", "test", "123456789012"))).toBe(fakeKey("sk", "test", "…9012"));
    expect(maskApiKey(fakeKey("sk", "test", "12345678901"))).toBe(fakeKey("sk", "test", "…"));
  });

  it("does not reveal short values", () => {
    expect(maskApiKey(fakeKey("sk", "test", "ab"))).toBe(fakeKey("sk", "test", "…"));
    expect(maskApiKey(fakeKey("rk", "test", "FAKE1234"))).toBe(fakeKey("rk", "test", "…"));
    expect(maskApiKey("short")).toBe("…");
    expect(maskApiKey("abcd")).toBe("…");
  });

  it("returns an empty string for missing keys", () => {
    expect(maskApiKey(undefined)).toBe("");
    expect(maskApiKey("  ")).toBe("");
  });
});
