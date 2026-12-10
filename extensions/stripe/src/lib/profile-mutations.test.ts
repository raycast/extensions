import { describe, expect, it } from "vitest";
import {
  addProfileToState,
  deleteProfileFromState,
  REMOVE_ALL_KEYS_UPDATE,
  updateProfileInState,
  type ProfileState,
} from "@src/lib/profile-mutations";
import type { StripeProfile } from "@src/types";

/** Builds fake Stripe-shaped keys at runtime so no key-shaped literal lives in the source. */
const fakeKey = (type: "sk" | "rk" | "pk", mode: "test" | "live" | null, body: string) =>
  [type, mode, body].filter((part) => part !== null).join("_");

const defaultProfile: StripeProfile = { id: "default", name: "Default", isDefault: true };
const keyed: StripeProfile = { id: "a", name: "A", testApiKey: fakeKey("sk", "test", "a") };
const other: StripeProfile = { id: "b", name: "B" };

describe("addProfileToState", () => {
  it("keeps the active profile", () => {
    const next = addProfileToState({ profiles: [defaultProfile], activeProfileId: "default" }, keyed);
    expect(next).toEqual({ profiles: [defaultProfile, keyed], activeProfileId: "default" });
  });

  it("activates the new profile when none is active", () => {
    expect(addProfileToState({ profiles: [], activeProfileId: null }, keyed).activeProfileId).toBe("a");
    expect(addProfileToState({ profiles: [other], activeProfileId: "gone" }, keyed).activeProfileId).toBe("a");
  });
});

describe("updateProfileInState", () => {
  it("updates only the matching profile and keeps its id", () => {
    const state: ProfileState = { profiles: [defaultProfile, other], activeProfileId: "b" };
    const next = updateProfileInState(state, "b", { name: "Renamed", id: "hijack" } as Partial<StripeProfile>);
    expect(next.profiles).toEqual([defaultProfile, { id: "b", name: "Renamed" }]);
    expect(next.activeProfileId).toBe("b");
    expect(state.profiles[1]).toBe(other);
  });
});

describe("removing keys", () => {
  it("removes both keys and keeps the other settings", () => {
    const profile: StripeProfile = {
      id: "a",
      name: "A",
      testApiKey: fakeKey("sk", "test", "a"),
      liveApiKey: fakeKey("rk", "live", "a"),
      accountId: "acct_1",
      readOnly: true,
      defaultEnvironment: "live",
    };
    const next = updateProfileInState({ profiles: [profile], activeProfileId: "a" }, "a", REMOVE_ALL_KEYS_UPDATE);
    expect(next.profiles[0]).toEqual({
      id: "a",
      name: "A",
      accountId: "acct_1",
      readOnly: true,
      defaultEnvironment: "live",
    });
    expect(Object.keys(next.profiles[0])).not.toContain("testApiKey");
    expect(JSON.stringify(next.profiles)).not.toContain(fakeKey("rk", "live", "a"));
  });
});

describe("deleteProfileFromState", () => {
  it("computes the profiles and the next active id together", () => {
    const state: ProfileState = { profiles: [defaultProfile, other, keyed], activeProfileId: "b" };
    // The key-less default is skipped in favour of a profile with a key.
    expect(deleteProfileFromState(state, "b")).toEqual({ profiles: [defaultProfile, keyed], activeProfileId: "a" });
  });

  it("keeps the active id when another profile is deleted", () => {
    const state: ProfileState = { profiles: [defaultProfile, other], activeProfileId: "default" };
    expect(deleteProfileFromState(state, "b")).toEqual({ profiles: [defaultProfile], activeProfileId: "default" });
  });

  it("never deletes the last profile and ignores unknown ids", () => {
    expect(deleteProfileFromState({ profiles: [other], activeProfileId: "b" }, "b")).toBeNull();
    expect(deleteProfileFromState({ profiles: [other, keyed], activeProfileId: "b" }, "zzz")).toBeNull();
  });
});
