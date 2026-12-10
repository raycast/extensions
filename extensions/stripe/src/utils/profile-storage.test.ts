import { beforeEach, describe, expect, it, vi } from "vitest";
import { getKeyFingerprint } from "@src/lib/key-fingerprint";
import { LocalStorage } from "@raycast/api";
import { DEFAULT_PROFILE_ID } from "@src/lib/profiles";
import {
  CorruptProfilesError,
  getActiveProfileConfig,
  initializeProfiles,
  resetCorruptProfiles,
} from "@src/utils/profile-storage";

/** Builds fake Stripe-shaped keys at runtime so no key-shaped literal lives in the source. */
const fakeKey = (type: "sk" | "rk" | "pk", mode: "test" | "live" | null, body: string) =>
  [type, mode, body].filter((part) => part !== null).join("_");

const { storage, preferences } = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  preferences: {} as { stripeTestApiKey?: string; stripeLiveApiKey?: string },
}));

vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: vi.fn(async (key: string) => storage.get(key)),
    setItem: vi.fn(async (key: string, value: string) => {
      storage.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      storage.delete(key);
    }),
  },
  getPreferenceValues: () => preferences,
}));

const PROFILES_KEY = "stripe-profiles";
const backupKeys = () => [...storage.keys()].filter((key) => key.startsWith("stripe-profiles-backup-"));

beforeEach(() => {
  storage.clear();
  delete preferences.stripeTestApiKey;
  delete preferences.stripeLiveApiKey;
});

describe("initializeProfiles", () => {
  it("creates the default profile from Preferences on a fresh install", async () => {
    preferences.stripeTestApiKey = fakeKey("sk", "test", "pref");
    const config = await initializeProfiles();
    expect(config.activeProfile).toMatchObject({ id: DEFAULT_PROFILE_ID, testApiKey: fakeKey("sk", "test", "pref") });
    expect(config.activeEnvironment).toBe("test");
    expect(JSON.parse(storage.get(PROFILES_KEY) ?? "")).toHaveLength(1);
  });

  it("removes a Live key the upgrading user cleared in Preferences, in storage too", async () => {
    storage.set(
      PROFILES_KEY,
      JSON.stringify([
        {
          id: "default",
          name: "Default Account",
          isDefault: true,
          testApiKey: fakeKey("sk", "test", "a"),
          liveApiKey: fakeKey("sk", "live", "a"),
        },
        { id: "p1", name: "Other", testApiKey: fakeKey("sk", "test", "other") },
      ]),
    );
    preferences.stripeTestApiKey = fakeKey("sk", "test", "a");
    const config = await initializeProfiles();
    expect(config.profiles[0].liveApiKey).toBeUndefined();
    expect(storage.get(PROFILES_KEY)).not.toContain(fakeKey("sk", "live", "a"));
    expect(config.profiles[1]).toEqual({ id: "p1", name: "Other", testApiKey: fakeKey("sk", "test", "other") });
  });

  it("keeps a key entered in Manage Profiles across launches", async () => {
    storage.set(
      PROFILES_KEY,
      JSON.stringify([
        {
          id: "default",
          name: "Default",
          isDefault: true,
          liveApiKey: fakeKey("sk", "live", "manual"),
          preferenceKeyFingerprints: {},
        },
      ]),
    );
    await initializeProfiles();
    const config = await initializeProfiles();
    expect(config.activeProfile?.liveApiKey).toBe(fakeKey("sk", "live", "manual"));
  });

  it("does not write when nothing changed", async () => {
    preferences.stripeTestApiKey = fakeKey("sk", "test", "a");
    await initializeProfiles();
    vi.mocked(LocalStorage.setItem).mockClear();
    await initializeProfiles();
    expect(vi.mocked(LocalStorage.setItem).mock.calls.filter(([key]) => key === PROFILES_KEY)).toHaveLength(0);
  });

  it.each([["{not json"], ['{"id":"a"}'], [JSON.stringify([{ id: 1 }])]])(
    "refuses to overwrite unreadable storage %j",
    async (raw) => {
      storage.set(PROFILES_KEY, raw);
      preferences.stripeTestApiKey = fakeKey("sk", "test", "a");
      await expect(initializeProfiles()).rejects.toBeInstanceOf(CorruptProfilesError);
      expect(storage.get(PROFILES_KEY)).toBe(raw);
    },
  );

  it("backs up the raw value before rewriting storage with dropped entries", async () => {
    const raw = JSON.stringify([{ id: "default", name: "Default", isDefault: true }, { id: "broken" }]);
    storage.set(PROFILES_KEY, raw);
    await initializeProfiles();
    const backups = backupKeys();
    expect(backups).toHaveLength(1);
    expect(storage.get(backups[0])).toBe(raw);
    expect(JSON.parse(storage.get(PROFILES_KEY) ?? "")).toHaveLength(1);
  });

  it("starts the active profile on a profile with a key when the default has none", async () => {
    storage.set(
      PROFILES_KEY,
      JSON.stringify([
        { id: "default", name: "Default", isDefault: true, preferenceKeyFingerprints: {} },
        { id: "p1", name: "Other", liveApiKey: fakeKey("sk", "live", "other") },
      ]),
    );
    const config = await initializeProfiles();
    expect(config.activeProfileId).toBe("p1");
    expect(storage.get("stripe-active-profile-id")).toBe("p1");
  });
  it("loads profiles saved before readOnly and defaultEnvironment existed, without rewriting them", async () => {
    const raw = JSON.stringify([
      { id: "default", name: "Default", isDefault: true, preferenceKeyFingerprints: {} },
      { id: "p1", name: "Other", liveApiKey: fakeKey("rk", "live", "other") },
    ]);
    storage.set(PROFILES_KEY, raw);
    const config = await initializeProfiles();
    expect(config.profiles.map((p) => [p.readOnly, p.defaultEnvironment])).toEqual([
      [undefined, undefined],
      [undefined, undefined],
    ]);
    expect(storage.get(PROFILES_KEY)).toBe(raw);
    expect(backupKeys()).toHaveLength(0);
  });

  it("round-trips readOnly and defaultEnvironment", async () => {
    const profiles = [
      { id: "default", name: "Default", isDefault: true, preferenceKeyFingerprints: {} },
      {
        id: "p1",
        name: "Other",
        testApiKey: fakeKey("rk", "test", "other"),
        liveApiKey: fakeKey("rk", "live", "other"),
        readOnly: true,
        defaultEnvironment: "test",
      },
    ];
    storage.set(PROFILES_KEY, JSON.stringify(profiles));
    const config = await initializeProfiles();
    expect(config.profiles[1]).toEqual(profiles[1]);
    // Nothing stored yet: the active profile's default environment is used.
    expect(config.activeProfileId).toBe("p1");
    expect(config.activeEnvironment).toBe("test");
  });

  it("round-trips an explicit readOnly: false (allow writes on a restricted key)", async () => {
    const profiles = [
      { id: "default", name: "Default", isDefault: true, preferenceKeyFingerprints: {} },
      { id: "p1", name: "Other", liveApiKey: fakeKey("rk", "live", "other"), readOnly: false },
    ];
    storage.set(PROFILES_KEY, JSON.stringify(profiles));
    const config = await initializeProfiles();
    expect(config.profiles[1]).toEqual(profiles[1]);
    expect(config.profiles[1].readOnly).toBe(false);
  });
});

describe("resetCorruptProfiles", () => {
  it("backs up the raw value and lets the next launch start from Preferences", async () => {
    storage.set(PROFILES_KEY, "{not json");
    await resetCorruptProfiles();
    expect(storage.get(backupKeys()[0])).toBe("{not json");
    expect(storage.has(PROFILES_KEY)).toBe(false);
    preferences.stripeLiveApiKey = fakeKey("sk", "live", "a");
    expect((await initializeProfiles()).activeProfile?.liveApiKey).toBe(fakeKey("sk", "live", "a"));
  });
});

describe("getActiveProfileConfig", () => {
  it("uses the Preferences keys on a fresh install without writing", async () => {
    preferences.stripeTestApiKey = fakeKey("sk", "test", "pref");
    const config = await getActiveProfileConfig();
    expect(config.activeProfile).toMatchObject({ id: DEFAULT_PROFILE_ID, testApiKey: fakeKey("sk", "test", "pref") });
    expect(config.activeEnvironment).toBe("test");
    expect(storage.size).toBe(0);
  });

  it("uses a rotated preference key, not the stored copy", async () => {
    const stored = JSON.stringify([
      {
        id: "default",
        name: "Default",
        isDefault: true,
        liveApiKey: fakeKey("sk", "live", "old"),
        preferenceKeyFingerprints: { live: getKeyFingerprint(fakeKey("sk", "live", "old")) },
      },
    ]);
    storage.set(PROFILES_KEY, stored);
    storage.set("stripe-active-profile-id", "default");
    preferences.stripeLiveApiKey = fakeKey("sk", "live", "new");
    expect((await getActiveProfileConfig()).activeProfile?.liveApiKey).toBe(fakeKey("sk", "live", "new"));
    expect(storage.get(PROFILES_KEY)).toBe(stored);
  });

  it("throws on unreadable storage", async () => {
    storage.set(PROFILES_KEY, "{not json");
    await expect(getActiveProfileConfig()).rejects.toBeInstanceOf(CorruptProfilesError);
  });
});
