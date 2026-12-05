import { LocalStorage } from "@raycast/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getAIProviderKey } from "@/providers/order";

import { loadAIProviderConfiguration, resetAIProviderConfiguration } from "./configuration";
import { AI_PROVIDER_STORAGE_KEY, saveAIProviderState } from "./repository";

const { storage, legacy } = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  legacy: {
    openai: {
      enabled: true,
      apiKey: "placeholder",
      endpoint: "https://api.openai.com/v1",
      model: "model",
      forceMaxCompletionTokens: false,
    },
    gemini: { enabled: false, apiKey: "", endpoint: "https://generativelanguage.googleapis.com", model: "model" },
  },
}));

vi.mock("@raycast/api", async () => {
  const { createLocalStorageMock } = await import("@/test-support/raycastStorage");
  const localStorage = createLocalStorageMock(storage);
  return { LocalStorage: { ...localStorage, setItem: vi.fn(localStorage.setItem) } };
});
vi.mock("@/consts", () => ({ myPreferences: { servicesOrder: "google,openai" } }));
vi.mock("./legacyConfiguration", () => ({ getLegacyAIProviderConfiguration: () => legacy }));
vi.mock("@/shared/logger", () => ({ createTimer: () => ({ done: vi.fn(), fail: vi.fn() }) }));

beforeEach(() => {
  storage.clear();
  vi.mocked(LocalStorage.setItem).mockReset();
  legacy.openai.apiKey = "placeholder";
  legacy.gemini.apiKey = "";
});

describe("AI provider configuration loading", () => {
  it.each(["translation", "dictionary"] as const)(
    "restores delayed OpenAI before reloaded Gemini in %s mode",
    async (wordResultMode) => {
      legacy.openai.apiKey = "";
      legacy.gemini.apiKey = "gemini-placeholder";
      const first = await loadAIProviderConfiguration();
      if (first.kind !== "ready") throw new Error("Expected migrated Gemini configuration");
      const gemini = first.state.profiles[0];
      const builtinEnabled = { "builtin:dictionary:Youdao Dictionary": false };
      await saveAIProviderState({
        ...first.state,
        profiles: [{ ...gemini, name: "My Provider", icon: { kind: "initials" }, wordResultMode }],
        builtinEnabled,
      });

      legacy.openai.apiKey = "placeholder";
      const second = await loadAIProviderConfiguration();
      if (second.kind !== "ready") throw new Error("Expected migrated OpenAI configuration");
      expect(second.state.profiles).toHaveLength(2);
      expect(second.state.builtinEnabled).toEqual(builtinEnabled);
      expect(second.state.profiles[0]).toMatchObject({
        id: gemini.id,
        name: "My Provider",
        icon: { kind: "initials" },
        wordResultMode,
      });
      expect(
        second.state.providerOrder?.filter(
          (key) => key.startsWith("ai:") || key === "builtin:translation:Google Translate",
        ),
      ).toEqual([
        "builtin:translation:Google Translate",
        getAIProviderKey(second.state.profiles[1]),
        getAIProviderKey(gemini),
      ]);
      expect(JSON.parse(storage.get(AI_PROVIDER_STORAGE_KEY)!)).toEqual(second.state);
      expect(await loadAIProviderConfiguration()).toEqual(second);
    },
  );

  it("persists one migration before exposing profiles and does not import again after deletion", async () => {
    const first = await loadAIProviderConfiguration();
    expect(first.kind).toBe("ready");
    if (first.kind !== "ready") throw new Error("Expected migrated configuration");
    expect(first.state.profiles).toHaveLength(1);
    expect(JSON.parse(storage.get(AI_PROVIDER_STORAGE_KEY)!)).toEqual(first.state);
    await saveAIProviderState({ ...first.state, profiles: [] });
    const deleted = await loadAIProviderConfiguration();
    expect(deleted).toMatchObject({ kind: "ready", state: { profiles: [], migratedLegacyProviders: ["openai"] } });
  });

  it("leaves old data untouched when migration cannot be saved, then retries successfully", async () => {
    const raw = JSON.stringify({ version: 1, profiles: [] });
    storage.set(AI_PROVIDER_STORAGE_KEY, raw);
    vi.mocked(LocalStorage.setItem).mockRejectedValueOnce(new Error("Storage unavailable"));
    expect(await loadAIProviderConfiguration()).toMatchObject({
      kind: "error",
      error: { message: "Storage unavailable" },
    });
    expect(storage.get(AI_PROVIDER_STORAGE_KEY)).toBe(raw);
    const retried = await loadAIProviderConfiguration();
    expect(retried).toMatchObject({ kind: "ready", state: { version: 2, migratedLegacyProviders: ["openai"] } });
    expect(await loadAIProviderConfiguration()).toEqual(retried);
  });

  it("shares a pending migration and exposes no profile until storage confirms the write", async () => {
    let finishWrite!: () => void;
    const writeStarted = new Promise<void>((resolve) => {
      vi.mocked(LocalStorage.setItem).mockImplementationOnce(
        (key, value) =>
          new Promise<void>((finish) => {
            finishWrite = () => {
              storage.set(key, String(value));
              finish();
            };
            resolve();
          }),
      );
    });
    const first = loadAIProviderConfiguration();
    const second = loadAIProviderConfiguration();
    const exposed = vi.fn();
    void first.then(exposed);
    await writeStarted;
    expect(exposed).not.toHaveBeenCalled();
    finishWrite();
    const results = await Promise.all([first, second]);
    expect(results[0]).toEqual(results[1]);
    expect(LocalStorage.setItem).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["malformed JSON", "{broken", "invalid"],
    [
      "an invalid version 1 configuration shape",
      JSON.stringify({ version: 1, profiles: [{ id: "incomplete" }] }),
      "invalid",
    ],
    [
      "an invalid version 2 configuration shape",
      JSON.stringify({ version: 2, migratedLegacyProviders: [], profiles: [{ id: "incomplete" }] }),
      "invalid",
    ],
    [
      "an override with an empty provider key",
      JSON.stringify({
        version: 2,
        profiles: [],
        migratedLegacyProviders: [],
        builtinEnabled: { "   ": true },
      }),
      "invalid",
    ],
    [
      "an override with a non-boolean value",
      JSON.stringify({
        version: 2,
        profiles: [],
        migratedLegacyProviders: [],
        builtinEnabled: { "builtin:dictionary:Youdao Dictionary": "yes" },
      }),
      "invalid",
    ],
    ["an unsupported version", JSON.stringify({ version: 99, profiles: [] }), "unsupported"],
  ])("preserves %s until reset, then replaces it with an empty configuration", async (_description, raw, kind) => {
    storage.set(AI_PROVIDER_STORAGE_KEY, raw);
    expect(await loadAIProviderConfiguration()).toMatchObject({ kind, rawValue: raw });
    expect(LocalStorage.setItem).not.toHaveBeenCalled();
    expect(storage.get(AI_PROVIDER_STORAGE_KEY)).toBe(raw);

    await resetAIProviderConfiguration();

    const state = {
      version: 2,
      profiles: [],
      migratedLegacyProviders: ["openai", "gemini"],
    };
    expect(await loadAIProviderConfiguration()).toEqual({ kind: "ready", state });
    expect(JSON.parse(storage.get(AI_PROVIDER_STORAGE_KEY)!)).toEqual(state);
  });
});
