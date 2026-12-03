import { beforeEach, describe, expect, it, vi } from "vitest";

const storageMap = new Map<string, string>();

vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: vi.fn(async (key: string) => storageMap.get(key)),
    setItem: vi.fn(async (key: string, value: string) => {
      storageMap.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      storageMap.delete(key);
    }),
  },
}));

import {
  ALIAS_STORAGE_KEY,
  MAX_ALIAS_LENGTH,
  getAliasStore,
  getAliases,
  getNetworkDisplayInfo,
  normalizeSsidKey,
  removeAlias,
  setAlias,
  setHideOriginal,
  validateAlias,
  validateAliasInput,
} from "./aliases";

describe("aliases storage, validation, and per-network visibility", () => {
  beforeEach(() => {
    storageMap.clear();
  });

  it("performs LocalStorage round-trip for saving, reading, and removing aliases", async () => {
    expect(await getAliases()).toEqual({});

    const saved = await setAlias("Home-Fiber-5G", "  Home Wi-Fi  ");
    expect(saved).toEqual({
      action: "saved",
      alias: "Home Wi-Fi",
      aliases: { "Home-Fiber-5G": "Home Wi-Fi" },
      hiddenOriginals: {},
    });
    expect(await getAliases()).toEqual({ "Home-Fiber-5G": "Home Wi-Fi" });

    const remaining = await removeAlias("Home-Fiber-5G");
    expect(remaining).toEqual({});
    expect(await getAliases()).toEqual({});
    expect(storageMap.has(ALIAS_STORAGE_KEY)).toBe(false);
  });

  it("validates empty, whitespace, 65-character, control-character, and real-SSID inputs", () => {
    expect(validateAlias("", "Home-Net")).toMatch(/empty/);
    expect(validateAlias("   \t ", "Home-Net")).toMatch(/empty/);
    expect(validateAlias("a".repeat(MAX_ALIAS_LENGTH), "Home-Net")).toBeUndefined();
    expect(validateAlias("a".repeat(MAX_ALIAS_LENGTH + 1), "Home-Net")).toMatch(/64 characters/);

    for (const control of ["bad\nline", "bad\rline", "bad\tname", "bad\0name", "bad\u007fname"]) {
      expect(validateAlias(control, "Home-Net")).toMatch(/control/);
    }

    expect(validateAliasInput("  Home-Net  ", "Home-Net")).toEqual({ ok: true, kind: "reset" });
    expect(validateAliasInput("  Leading-Space-SSID", "  Leading-Space-SSID")).toEqual({ ok: true, kind: "reset" });
    expect(validateAlias("Home-Net", "Home-Net")).toBeUndefined();
  });

  it("treats saving an alias identical to the real SSID as a reset and clears hideOriginal", async () => {
    await setAlias("Office-5G", "Work");
    await setHideOriginal("Office-5G", true);
    expect((await getAliasStore()).hiddenOriginals).toEqual({ "Office-5G": true });

    const result = await setAlias("Office-5G", "  Office-5G  ");
    expect(result).toEqual({ action: "reset", aliases: {}, hiddenOriginals: {} });
    expect(await getAliasStore()).toEqual({ aliases: {}, hiddenOriginals: {} });
  });

  it("keeps NFC and NFD SSIDs as separate nickname entries", async () => {
    const nfc = "Cafe\u0301-Net".normalize("NFC");
    const nfd = "Cafe\u0301-Net".normalize("NFD");
    expect(nfc).not.toBe(nfd);
    expect(normalizeSsidKey(nfd)).toBe(nfd);

    await setAlias(nfd, "Coffee Shop NFD");
    const store = await getAliasStore();
    expect(store.aliases).toEqual({ [nfd]: "Coffee Shop NFD" });

    expect(getNetworkDisplayInfo(nfd, store.aliases)).toEqual({
      title: "Coffee Shop NFD",
      keywords: ["Coffee Shop NFD"],
      alias: "Coffee Shop NFD",
      hasAlias: true,
      isOriginalHidden: true,
    });
    expect(getNetworkDisplayInfo(nfc, store.aliases)).toEqual({
      title: nfc,
      keywords: [nfc],
      hasAlias: false,
      isOriginalHidden: false,
    });

    await removeAlias(nfd);
    expect(await getAliasStore()).toEqual({ aliases: {}, hiddenOriginals: {} });
  });

  it("always hides the real SSID from subtitle and search keywords when nicknamed until reset", async () => {
    await setAlias("Corp-Guest-5G", "Guest Lounge");
    const store = await getAliasStore();

    expect(getNetworkDisplayInfo("Corp-Guest-5G", store.aliases)).toEqual({
      title: "Guest Lounge",
      keywords: ["Guest Lounge"],
      alias: "Guest Lounge",
      hasAlias: true,
      isOriginalHidden: true,
    });

    // Resetting (removeAlias) restores the original SSID
    const remaining = await removeAlias("Corp-Guest-5G");
    expect(getNetworkDisplayInfo("Corp-Guest-5G", remaining)).toEqual({
      title: "Corp-Guest-5G",
      keywords: ["Corp-Guest-5G"],
      hasAlias: false,
      isOriginalHidden: false,
    });

    // Unaliased network stays unchanged
    expect(getNetworkDisplayInfo("Unaliased-Net", store.aliases)).toEqual({
      title: "Unaliased-Net",
      keywords: ["Unaliased-Net"],
      hasAlias: false,
      isOriginalHidden: false,
    });
  });

  it("clears hideOriginal flag on Reset (removeAlias) and loads legacy flat alias maps", async () => {
    storageMap.set(ALIAS_STORAGE_KEY, JSON.stringify({ "Legacy-Net": "Old Alias" }));
    expect(await getAliasStore()).toEqual({
      aliases: { "Legacy-Net": "Old Alias" },
      hiddenOriginals: {},
    });

    await setHideOriginal("Legacy-Net", true);
    expect((await getAliasStore()).hiddenOriginals).toEqual({ "Legacy-Net": true });

    await removeAlias("Legacy-Net");
    expect(await getAliasStore()).toEqual({ aliases: {}, hiddenOriginals: {} });
  });

  it("accepts plain-text hostile aliases (quotes, backslashes, $(), emoji) and rejects newlines", async () => {
    const allowedHostileAliases = ['Home "5G" \\ Main', "$(whoami) `id`", "🏠 Studio Wi-Fi 📶"];
    for (const candidate of allowedHostileAliases) {
      const saved = await setAlias("Test-SSID", candidate);
      expect(saved.action).toBe("saved");
      expect(getNetworkDisplayInfo("Test-SSID", saved.aliases).title).toBe(candidate);
    }

    await expect(setAlias("Test-SSID", "Line1\nLine2")).rejects.toThrow(/control/);
  });

  it("handles Object.prototype property names (__proto__, constructor) safely as own properties", async () => {
    expect(getNetworkDisplayInfo("constructor", {})).toEqual({
      title: "constructor",
      keywords: ["constructor"],
      hasAlias: false,
      isOriginalHidden: false,
    });

    await removeAlias("constructor");
    expect(storageMap.has(ALIAS_STORAGE_KEY)).toBe(false);

    const saved = await setAlias("__proto__", "ProtoNet");
    expect(saved.action).toBe("saved");
    await setHideOriginal("__proto__", true);
    const reloaded = await getAliasStore();
    expect(Object.hasOwn(reloaded.aliases, "__proto__")).toBe(true);
    expect(Object.hasOwn(reloaded.hiddenOriginals, "__proto__")).toBe(true);
    expect(getNetworkDisplayInfo("__proto__", reloaded.aliases)).toEqual({
      title: "ProtoNet",
      keywords: ["ProtoNet"],
      alias: "ProtoNet",
      hasAlias: true,
      isOriginalHidden: true,
    });

    const afterRemove = await removeAlias("__proto__");
    expect(Object.hasOwn(afterRemove, "__proto__")).toBe(false);
    expect(Object.hasOwn((await getAliasStore()).hiddenOriginals, "__proto__")).toBe(false);
  });

  it("serializes concurrent alias and visibility writes and recovers after a failed write", async () => {
    await Promise.all([setAlias("Net-One", "One"), setAlias("Net-Two", "Two")]);
    await Promise.all([setHideOriginal("Net-One", true), setHideOriginal("Net-Two", true)]);

    const storeAfterConcurrent = await getAliasStore();
    expect(storeAfterConcurrent.aliases).toEqual({ "Net-One": "One", "Net-Two": "Two" });
    expect(storeAfterConcurrent.hiddenOriginals).toEqual({ "Net-One": true, "Net-Two": true });

    const { LocalStorage } = await import("@raycast/api");
    vi.mocked(LocalStorage.setItem).mockRejectedValueOnce(new Error("storage write failed"));
    await expect(setAlias("Net-Three", "Three")).rejects.toThrow(/storage write failed/);

    const recovered = await setAlias("Net-Three", "Three");
    expect(recovered.aliases).toEqual({
      "Net-One": "One",
      "Net-Two": "Two",
      "Net-Three": "Three",
    });
  });
});
