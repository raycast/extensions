import { LocalStorage } from "@raycast/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AI_PROVIDER_STORAGE_KEY,
  fallbackAIProviderToPromptJSON,
  isStoredAIProviderStateV1,
  loadAIProviderState,
  saveAIProviderState,
  updateAIProviderState,
} from "./repository";
import type { OpenAICompatibleProfile, StoredAIProviderState } from "./types";

const storage = vi.hoisted(() => new Map<string, string>());

vi.mock("@raycast/api", async () => {
  const { createLocalStorageMock } = await import("@/test-support/raycastStorage");
  const localStorage = createLocalStorageMock(storage);
  return { LocalStorage: { ...localStorage, setItem: vi.fn(localStorage.setItem) } };
});
vi.mock("@/shared/logger", () => ({
  createTimer: () => ({ done: vi.fn(), fail: vi.fn() }),
}));

beforeEach(() => {
  storage.clear();
  vi.mocked(LocalStorage.setItem).mockReset();
});

function createProfile(overrides: Partial<OpenAICompatibleProfile> = {}): OpenAICompatibleProfile {
  return {
    id: "profile-1",
    adapter: "openai-compatible",
    name: "Example",
    enabled: true,
    order: 0,
    icon: { kind: "initials" },
    wordResultMode: "dictionary",
    endpoint: "https://example.com/v1",
    model: "example-model",
    apiKey: "test-placeholder",
    tokenLimitMode: "max-tokens",
    jsonOutputMode: "json-object",
    ...overrides,
  };
}

describe("AI provider repository", () => {
  it("distinguishes missing storage from a ready empty state", async () => {
    const result = await loadAIProviderState();
    expect(result).toEqual({ kind: "missing", state: { version: 2, migratedLegacyProviders: [], profiles: [] } });
  });

  it("round-trips a valid versioned state", async () => {
    const state: StoredAIProviderState = {
      version: 2,
      migratedLegacyProviders: [],
      providerOrder: ["builtin:dictionary:Youdao Dictionary", "ai:profile-1"],
      profiles: [createProfile({ icon: { kind: "preset", name: "mimo" } })],
      builtinEnabled: { "builtin:dictionary:Youdao Dictionary": false, "builtin:translation:Bing Translate": true },
    };

    await saveAIProviderState(state);
    expect(await loadAIProviderState()).toEqual({ kind: "ready", state });
  });

  it("preserves retired or unknown built-in provider overrides without invalidating stored profiles", async () => {
    const state: StoredAIProviderState = {
      version: 2,
      migratedLegacyProviders: [],
      profiles: [createProfile()],
      builtinEnabled: {
        "builtin:translation:Tencent Translate": false,
        "builtin:dictionary:Youdao Dictionary": false,
      },
    };

    storage.set(AI_PROVIDER_STORAGE_KEY, JSON.stringify(state));
    expect(await loadAIProviderState()).toEqual({ kind: "ready", state });

    await saveAIProviderState(state);
    expect(await loadAIProviderState()).toEqual({ kind: "ready", state });
  });

  it("round-trips structurally valid incomplete and unavailable profiles for later editing", async () => {
    const state: StoredAIProviderState = {
      version: 2,
      migratedLegacyProviders: [],
      profiles: [
        createProfile({ endpoint: "", model: "", apiKey: "" }),
        {
          id: "raycast",
          adapter: "raycast-ai",
          name: "Unavailable Model",
          enabled: true,
          order: 1,
          icon: { kind: "initials" },
          wordResultMode: "translation",
          model: "unknown-future-model",
        },
      ],
    };

    await saveAIProviderState(state);

    expect(await loadAIProviderState()).toEqual({ kind: "ready", state });
  });

  it("updates only the requested provider JSON output mode", async () => {
    const state: StoredAIProviderState = {
      version: 2,
      migratedLegacyProviders: [],
      profiles: [createProfile()],
    };
    await saveAIProviderState(state);

    expect(await fallbackAIProviderToPromptJSON("profile-1")).toBe(true);
    expect(await fallbackAIProviderToPromptJSON("profile-1")).toBe(true);
    expect(await fallbackAIProviderToPromptJSON("missing")).toBe(false);
    expect(await loadAIProviderState()).toEqual({
      kind: "ready",
      state: { ...state, profiles: [{ ...state.profiles[0], jsonOutputMode: "prompt" }] },
    });
  });

  it("preserves a concurrent provider update when JSON fallback waits for the same state queue", async () => {
    const profile = createProfile();
    storage.set(
      AI_PROVIDER_STORAGE_KEY,
      JSON.stringify({ version: 2, migratedLegacyProviders: [], profiles: [profile] }),
    );

    let releaseSave: () => void = () => undefined;
    const saveStarted = new Promise<void>((resolveStarted) => {
      vi.mocked(LocalStorage.setItem).mockImplementationOnce(async (key, value) => {
        resolveStarted();
        await new Promise<void>((resolveSave) => {
          releaseSave = resolveSave;
        });
        if (typeof value !== "string") throw new Error("Expected serialized provider state.");
        storage.set(key, value);
      });
    });

    const addedProfile = createProfile({ id: "profile-2", name: "Added", order: 1 });
    const managementUpdate = updateAIProviderState((state) => ({
      ...state,
      profiles: [...state.profiles, addedProfile],
    }));
    await saveStarted;
    const fallbackUpdate = fallbackAIProviderToPromptJSON(profile.id);
    releaseSave();

    await expect(Promise.all([managementUpdate, fallbackUpdate])).resolves.toEqual([
      { version: 2, migratedLegacyProviders: [], profiles: [profile, addedProfile] },
      true,
    ]);
    await expect(loadAIProviderState()).resolves.toEqual({
      kind: "ready",
      state: {
        version: 2,
        migratedLegacyProviders: [],
        profiles: [{ ...profile, jsonOutputMode: "prompt" }, addedProfile],
      },
    });
  });

  it("rejects duplicate or empty saved provider keys", async () => {
    const profile = createProfile({
      icon: { kind: "preset", name: "mimo" },
      wordResultMode: "translation",
      jsonOutputMode: "prompt",
    });

    await expect(
      saveAIProviderState({
        version: 2,
        migratedLegacyProviders: [],
        profiles: [profile],
        providerOrder: ["ai:profile-1", "ai:profile-1"],
      }),
    ).rejects.toThrow("invalid");
    await expect(
      saveAIProviderState({ version: 2, migratedLegacyProviders: [], profiles: [profile], providerOrder: [] }),
    ).rejects.toThrow("invalid");
    await expect(
      saveAIProviderState({ version: 2, migratedLegacyProviders: [], profiles: [profile], providerOrder: [""] }),
    ).rejects.toThrow("invalid");
  });

  it("validates old assignments before migration, accepting deleted profiles but rejecting duplicate assignments", () => {
    expect(
      isStoredAIProviderStateV1({
        version: 1,
        profiles: [],
        legacyProviderAssignments: { openai: { kind: "profile", profileId: "missing" } },
      }),
    ).toBe(true);
    expect(
      isStoredAIProviderStateV1({
        version: 1,
        profiles: [],
        legacyProviderAssignments: {
          openai: { kind: "profile", profileId: "same" },
          gemini: { kind: "profile", profileId: "same" },
        },
      }),
    ).toBe(false);
  });

  it("validates temporary v2 legacy assignments", async () => {
    const valid = JSON.stringify({
      version: 2,
      profiles: [],
      migratedLegacyProviders: ["openai"],
      legacyProviderAssignments: { openai: { kind: "profile", profileId: "deleted" } },
    });
    storage.set(AI_PROVIDER_STORAGE_KEY, valid);
    expect(await loadAIProviderState()).toMatchObject({ kind: "ready" });

    for (const legacyProviderAssignments of [
      { unknown: { kind: "retired" } },
      { openai: { kind: "profile", profileId: "" } },
      { openai: { kind: "profile", profileId: "same" }, gemini: { kind: "profile", profileId: "same" } },
    ]) {
      const raw = JSON.stringify({
        version: 2,
        profiles: [],
        migratedLegacyProviders: ["openai"],
        legacyProviderAssignments,
      });
      storage.set(AI_PROVIDER_STORAGE_KEY, raw);
      expect(await loadAIProviderState()).toMatchObject({ kind: "invalid", rawValue: raw });
    }

    const pendingSourceMapping = JSON.stringify({
      version: 2,
      profiles: [],
      migratedLegacyProviders: [],
      legacyProviderAssignments: { openai: { kind: "retired" } },
    });
    storage.set(AI_PROVIDER_STORAGE_KEY, pendingSourceMapping);
    expect(await loadAIProviderState()).toMatchObject({ kind: "invalid", rawValue: pendingSourceMapping });
  });

  it("rejects malformed migration records without overwriting stored data", async () => {
    const raw = JSON.stringify({ version: 2, profiles: [], migratedLegacyProviders: ["openai", "unknown"] });
    storage.set(AI_PROVIDER_STORAGE_KEY, raw);
    expect(await loadAIProviderState()).toMatchObject({ kind: "invalid", rawValue: raw });
    expect(storage.get(AI_PROVIDER_STORAGE_KEY)).toBe(raw);
    await expect(
      saveAIProviderState({ version: 2, profiles: [], migratedLegacyProviders: ["openai", "openai"] }),
    ).rejects.toThrow("invalid");
  });

  it("preserves malformed and unsupported raw values for recovery", async () => {
    storage.set(AI_PROVIDER_STORAGE_KEY, "{broken");
    const invalidJSON = await loadAIProviderState();
    expect(invalidJSON).toMatchObject({ kind: "invalid", rawValue: "{broken" });

    storage.set(AI_PROVIDER_STORAGE_KEY, JSON.stringify({ version: 99, profiles: [] }));
    const unsupported = await loadAIProviderState();
    expect(unsupported).toMatchObject({ kind: "unsupported", version: 99 });

    storage.set(
      AI_PROVIDER_STORAGE_KEY,
      JSON.stringify({ version: 2, migratedLegacyProviders: [], profiles: [{ id: "incomplete" }] }),
    );
    const invalidShape = await loadAIProviderState();
    expect(invalidShape).toMatchObject({ kind: "invalid" });
  });
});
