import { describe, expect, it } from "vitest";
import type { StripeProfile } from "@src/types";
import {
  buildScope,
  describeTargetState,
  findProfilesByName,
  loadAllAccountTargets,
  loadWidgetTarget,
  resolveAllAccountTargets,
  resolveWidgetEnvironment,
  resolveWidgetTarget,
  type StoredProfileState,
} from "@src/lib/widgets/target";
import { getKeyFingerprint } from "@src/lib/key-fingerprint";

// Built at runtime: no key-shaped literals in source.
const fakeKey = (mode: "test" | "live", owner: string) => ["rk", mode, "WIDGETFAKE", owner].join("_");

const acme: StripeProfile = {
  id: "default",
  name: "Acme GmbH",
  testApiKey: fakeKey("test", "acme"),
  liveApiKey: fakeKey("live", "acme"),
  accountId: "acct_1Acme",
};
const side: StripeProfile = { id: "side", name: "Side Project", liveApiKey: fakeKey("live", "side") };
const sandbox: StripeProfile = { id: "sandbox", name: "Client Sandbox", testApiKey: fakeKey("test", "client") };

const state = (overrides: Partial<StoredProfileState> = {}): StoredProfileState => ({
  profiles: [acme, side, sandbox],
  activeProfileId: "default",
  activeEnvironment: "live",
  ...overrides,
});

describe("resolveWidgetEnvironment", () => {
  it("follows the active environment unless the widget fixes one", () => {
    expect(resolveWidgetEnvironment("follow", "test")).toBe("test");
    expect(resolveWidgetEnvironment(undefined, "live")).toBe("live");
    expect(resolveWidgetEnvironment("live", "test")).toBe("live");
    expect(resolveWidgetEnvironment("test", "live")).toBe("test");
    expect(resolveWidgetEnvironment("bogus", "test")).toBe("test");
  });
});

describe("resolveWidgetTarget", () => {
  it("uses the active profile and environment by default", () => {
    const result = resolveWidgetTarget(state(), {});
    expect(result).toMatchObject({
      kind: "ok",
      target: {
        profileId: "default",
        environment: "live",
        label: "Acme GmbH · Live",
        shortLabel: "Live · Acme GmbH",
        accountId: "acct_1Acme",
      },
    });
    if (result.kind !== "ok") throw new Error("expected ok");
    expect(result.target.apiKey).toBe(acme.liveApiKey);
    expect(result.target.scope).toBe(`default:live:${getKeyFingerprint(acme.liveApiKey)}`);
    expect(result.target.scope).not.toContain(acme.liveApiKey);
  });

  it("follows the active environment, or the widget's own", () => {
    expect(resolveWidgetTarget(state({ activeEnvironment: "test" }), { environment: "follow" })).toMatchObject({
      target: { environment: "test", label: "Acme GmbH · Test" },
    });
    expect(resolveWidgetTarget(state({ activeEnvironment: "test" }), { environment: "live" })).toMatchObject({
      target: { environment: "live" },
    });
  });

  it("picks the named account, ignoring case and spaces", () => {
    expect(resolveWidgetTarget(state(), { account: "  side project " })).toMatchObject({
      kind: "ok",
      target: { profileId: "side", label: "Side Project · Live" },
    });
  });

  it("never falls back to another account when the name matches none", () => {
    expect(resolveWidgetTarget(state(), { account: "Nope" })).toEqual({
      kind: "account-not-found",
      accountName: "Nope",
    });
  });

  it("reports a missing key for the environment instead of using another", () => {
    expect(resolveWidgetTarget(state(), { account: "Client Sandbox", environment: "live" })).toEqual({
      kind: "missing-key",
      profileName: "Client Sandbox",
      environment: "live",
    });
    expect(resolveWidgetTarget(state({ activeProfileId: "side" }), { environment: "test" })).toMatchObject({
      kind: "missing-key",
      profileName: "Side Project",
    });
  });

  it("treats a blank key as missing", () => {
    const blank = { ...side, liveApiKey: "   " };
    expect(resolveWidgetTarget(state({ profiles: [blank], activeProfileId: "side" }), {})).toMatchObject({
      kind: "missing-key",
    });
  });

  it("falls back to the first profile when the active id is gone, and reports no profiles", () => {
    expect(resolveWidgetTarget(state({ activeProfileId: "deleted" }), {})).toMatchObject({
      target: { profileId: "default" },
    });
    expect(resolveWidgetTarget(state({ profiles: [] }), {})).toEqual({ kind: "no-profiles" });
  });

  it("gives every key its own scope", () => {
    expect(buildScope("p", "live", "a")).not.toBe(buildScope("p", "live", "b"));
    expect(buildScope("p", "live", "a")).not.toBe(buildScope("p", "test", "a"));
  });
});

describe("findProfilesByName", () => {
  it("matches case-insensitively", () => {
    expect(findProfilesByName([acme, side], "ACME gmbh").map((p) => p.id)).toEqual(["default"]);
    expect(findProfilesByName([acme, side], "Acme")).toEqual([]);
  });
});

describe("duplicate account names", () => {
  it("refuses to guess between profiles with the same name and asks to rename one", () => {
    const twin = { ...side, id: "twin", name: " acme gmbh " };
    const result = resolveWidgetTarget(state({ profiles: [acme, side, twin] }), { account: "Acme GmbH" });
    expect(result).toEqual({ kind: "ambiguous-name", accountName: "Acme GmbH", count: 2 });
    expect(describeTargetState(result as Exclude<typeof result, { kind: "ok" }>)).toEqual({
      title: "Duplicate Name",
      subtitle: '2 accounts named "Acme GmbH": rename one',
    });
  });
});

describe("loadWidgetTarget", () => {
  it("turns unreadable storage into a corrupt state", async () => {
    const corrupt = Object.assign(new Error("unreadable"), { name: "CorruptProfilesError" });
    await expect(loadWidgetTarget(() => Promise.reject(corrupt), {})).resolves.toEqual({ kind: "corrupt" });
  });

  it("rethrows other errors", async () => {
    await expect(loadWidgetTarget(() => Promise.reject(new Error("disk")), {})).rejects.toThrow("disk");
  });

  it("resolves from what it read", async () => {
    await expect(loadWidgetTarget(async () => state(), { account: "Nope" })).resolves.toMatchObject({
      kind: "account-not-found",
    });
  });
});

describe("describeTargetState", () => {
  it("names the account and environment, never a key", () => {
    expect(describeTargetState({ kind: "account-not-found", accountName: "Nope" })).toEqual({
      title: "Account Not Found",
      subtitle: `"Nope": check the widget's Account setting`,
    });
    expect(describeTargetState({ kind: "missing-key", profileName: "Client Sandbox", environment: "live" })).toEqual({
      title: "No Live Key",
      subtitle: "Client Sandbox: add one in Manage Stripe Accounts",
    });
    expect(describeTargetState({ kind: "corrupt" }).title).toBe("Accounts Unreadable");
    expect(describeTargetState({ kind: "no-profiles" }).title).toBe("No Stripe Account");
  });
});

describe("all accounts", () => {
  it("lists every profile with a key for the environment, in order", () => {
    const live = resolveAllAccountTargets(state(), { environment: "follow" });
    expect(live.environment).toBe("live");
    expect(live.targets.map((t) => t.profileId)).toEqual(["default", "side"]);
    expect(live.withoutKey).toBe(1);

    const test = resolveAllAccountTargets(state(), { environment: "test" });
    expect(test.targets.map((t) => t.profileId)).toEqual(["default", "sandbox"]);
  });

  it("scopes the card by every account's key", async () => {
    const a = await loadAllAccountTargets(async () => state(), {});
    const b = await loadAllAccountTargets(
      async () => state({ profiles: [acme, { ...side, liveApiKey: "other" }] }),
      {},
    );
    expect(a.kind === "ok" && b.kind === "ok" && a.scope !== b.scope).toBe(true);
    const corrupt = Object.assign(new Error("x"), { name: "CorruptProfilesError" });
    await expect(loadAllAccountTargets(() => Promise.reject(corrupt), {})).resolves.toEqual({ kind: "corrupt" });
  });
});
