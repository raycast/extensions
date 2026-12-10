import { describe, expect, it, vi } from "vitest";

import { myPreferences } from "@/consts";
import { DictionaryType, TranslationType } from "@/core/results/kinds";
import type { QueryInput } from "@/core/results/types";
import { getAIProviderCacheIdentity } from "@/providers/profiles/cacheIdentity";
import type { OpenAICompatibleProfile, StoredAIProviderState } from "@/providers/profiles/types";

import {
  builtinProviderCatalog,
  getBuiltinProviderKey,
  getBuiltinProviderStatus,
  withBuiltinEnabledOverride,
} from "./catalog";
import { getAIProviderKey, getCombinedProviderOrder } from "./order";
import { resolveProviderServices } from "./registry";

vi.mock("@raycast/api", () => ({
  AI: { Model: {} },
  Cache: class {
    get() {
      return undefined;
    }
    set() {}
    remove() {}
  },
  environment: { extensionName: "easydict", isDevelopment: false, canAccess: () => true },
  getPreferenceValues: () => ({
    servicesOrder: "",
    enableLingueeDictionary: true,
    enableYoudaoDictionary: true,
    enableWiktionaryDictionary: false,
    enableBingTranslate: true,
    enableDeepLTranslate: false,
    enableYoudaoTranslate: false,
    deepLAuthKey: "deepl-placeholder",
    enableOpenAITranslate: true,
    enableGeminiTranslate: true,
    openAIAPIKey: "openai-placeholder",
    openAIAPIURL: "https://api.openai.com/v1",
    openAIModel: "gpt-4.1-mini",
    geminiAPIKey: "gemini-placeholder",
    geminiAPIURL: "https://generativelanguage.googleapis.com",
    geminiModel: "gemini-2.5-flash",
  }),
}));

const defaultOrder = [
  "builtin:dictionary:Youdao Dictionary",
  "builtin:dictionary:Linguee Dictionary",
  "builtin:dictionary:Wiktionary Dictionary",
  "builtin:translation:DeepL Translate",
  "builtin:translation:DeepLX Translate",
  "builtin:translation:Google Translate",
  "builtin:translation:Bing Translate",
  "builtin:translation:Apple Translate",
  "builtin:translation:Baidu Translate",
  "builtin:translation:Volcano Translate",
  "builtin:translation:Youdao Translate",
  "builtin:translation:Caiyun Translate",
];
const wordQuery: QueryInput = { word: "word", fromLanguage: "en", toLanguage: "zh-CHS", isWord: true };

function createProfile(id: string, wordResultMode: OpenAICompatibleProfile["wordResultMode"]): OpenAICompatibleProfile {
  return {
    id,
    adapter: "openai-compatible",
    name: id,
    enabled: true,
    order: 0,
    icon: { kind: "initials" },
    wordResultMode,
    endpoint: "https://example.com/v1",
    model: "model",
    apiKey: "placeholder",
    tokenLimitMode: "max-tokens",
    jsonOutputMode: "prompt",
  };
}

describe("combined provider registry", () => {
  it("assembles every catalog provider with its factory and the default global order", () => {
    const { dictionaryServices, translationServices } = resolveProviderServices();
    const services = [...dictionaryServices, ...translationServices];
    expect(getCombinedProviderOrder([])).toEqual(defaultOrder);
    expect(services.sort((left, right) => left.order - right.order).map((service) => service.providerKey)).toEqual(
      defaultOrder,
    );
    expect(new Set(services.map((service) => service.order)).size).toBe(services.length);
    for (const service of services) {
      expect(service.id).toBe(`static:${service.type}`);
      expect(service.createProvider().type).toBe(service.type);
    }
  });

  it("shares a saved position between one profile's two services and keeps another profile independent", () => {
    const profiles = [createProfile("dictionary", "dictionary"), createProfile("translation", "translation")];
    const snapshot = resolveProviderServices({
      version: 2,
      profiles,
      migratedLegacyProviders: [],
      providerOrder: [
        "ai:translation",
        "builtin:dictionary:Youdao Dictionary",
        "builtin:translation:Tencent Translate",
        "ai:dictionary",
        "builtin:translation:Google Translate",
        "ai:translation",
        "deleted",
      ],
    });
    const services = [...snapshot.dictionaryServices, ...snapshot.translationServices];
    expect(
      services
        .filter((service) => service.id.startsWith("profile:"))
        .map(({ id, providerKey, order }) => ({ id, providerKey, order })),
    ).toEqual([
      { id: "profile:dictionary:dictionary", providerKey: "ai:dictionary", order: 2 },
      { id: "profile:dictionary", providerKey: "ai:dictionary", order: 2 },
      { id: "profile:translation", providerKey: "ai:translation", order: 0 },
    ]);
    expect(services.find((service) => service.type === TranslationType.Google)?.order).toBe(3);
    expect(services.find((service) => service.type === DictionaryType.Linguee)?.order).toBe(4);
    expect(
      services
        .filter((service) => service.id.startsWith("profile:") && service.enabled(wordQuery))
        .map((service) => service.id),
    ).toEqual(["profile:dictionary:dictionary", "profile:translation"]);
    expect(
      services
        .filter((service) => service.id.startsWith("profile:") && service.enabled({ ...wordQuery, isWord: false }))
        .map((service) => service.id),
    ).toEqual(["profile:dictionary", "profile:translation"]);
    expect(
      snapshot.dictionaryServices.find((service) => service.id === "profile:dictionary:dictionary")
        ?.canTriggerAutomaticAudio,
    ).toBe(false);
    expect(profiles.map((profile) => profile.order)).toEqual([0, 0]);
  });

  it("bumps the dictionary cache identity without invalidating cached translations", () => {
    const profile = createProfile("cached", "dictionary");
    const snapshot = resolveProviderServices({ version: 2, profiles: [profile], migratedLegacyProviders: [] });
    const translation = snapshot.translationServices.find((service) => service.id === "profile:cached")!;
    const dictionary = snapshot.dictionaryServices.find((service) => service.id === "profile:cached:dictionary")!;

    expect(translation.cacheIdentity).toBe(getAIProviderCacheIdentity(profile, 1));
    expect(dictionary.cacheIdentity).toBe(getAIProviderCacheIdentity(profile, 2));
  });

  it("reports implicit preference enablement while applying its query restrictions at runtime", () => {
    const deepL = builtinProviderCatalog.find((provider) => provider.type === TranslationType.DeepL)!;
    const youdao = builtinProviderCatalog.find((provider) => provider.type === TranslationType.Youdao)!;
    expect(getBuiltinProviderStatus(deepL, myPreferences)).toMatchObject({
      mode: "supplement",
      implicitlyEnabledBy: "Linguee",
    });
    expect(getBuiltinProviderStatus(youdao, myPreferences)).toMatchObject({
      mode: "supplement",
      implicitlyEnabledBy: "Youdao Dictionary",
    });
    const { translationServices } = resolveProviderServices();
    const deepLService = translationServices.find((service) => service.type === TranslationType.DeepL)!;
    const youdaoService = translationServices.find((service) => service.type === TranslationType.Youdao)!;
    for (const service of [deepLService, youdaoService]) {
      expect(service.enabled(wordQuery)).toBe(true);
      expect(service.supplementOnly).toBe(true);
      expect(service.enabled({ ...wordQuery, isWord: false })).toBe(false);
    }
    expect(deepLService.enabled({ ...wordQuery, toLanguage: "ko" })).toBe(false);
    expect(youdaoService.enabled({ ...wordQuery, fromLanguage: "de" })).toBe(false);
  });

  const deepL = getBuiltinProviderKey("translation", TranslationType.DeepL);
  const youdao = getBuiltinProviderKey("translation", TranslationType.Youdao);

  it.each([
    { key: deepL, alsoDisables: [] },
    { key: youdao, alsoDisables: [] },
    { key: getBuiltinProviderKey("dictionary", DictionaryType.Linguee), alsoDisables: [deepL] },
    { key: getBuiltinProviderKey("dictionary", DictionaryType.Youdao), alsoDisables: [youdao] },
    { key: getBuiltinProviderKey("translation", TranslationType.Bing), alsoDisables: [] },
  ])("applies the saved disable for $key without disabling unrelated services", ({ key, alsoDisables }) => {
    function enabledKeys(state?: StoredAIProviderState) {
      const { dictionaryServices, translationServices } = resolveProviderServices(state);
      return [...dictionaryServices, ...translationServices]
        .filter((service) => service.enabled(wordQuery))
        .map((service) => service.providerKey);
    }

    const baseline = enabledKeys();
    const disabled = [key, ...alsoDisables];
    expect(baseline).toEqual(expect.arrayContaining(disabled));
    expect(
      enabledKeys({ version: 2, profiles: [], migratedLegacyProviders: [], builtinEnabled: { [key]: false } }),
    ).toEqual(baseline.filter((providerKey) => !disabled.includes(providerKey)));
  });

  it("enables a normally disabled Wiktionary for words without enabling it for phrases", () => {
    const key = getBuiltinProviderKey("dictionary", DictionaryType.Wiktionary);
    const baseline = resolveProviderServices().dictionaryServices.find((service) => service.providerKey === key)!;
    expect(baseline.enabled(wordQuery)).toBe(false);

    const { dictionaryServices } = resolveProviderServices({
      version: 2,
      profiles: [],
      migratedLegacyProviders: [],
      builtinEnabled: { [key]: true },
    });
    const wiktionary = dictionaryServices.find((service) => service.providerKey === key)!;
    expect(wiktionary.enabled(wordQuery)).toBe(true);
    expect(wiktionary.enabled({ ...wordQuery, isWord: false })).toBe(false);
    expect(wiktionary.enabled({ word: "你好", fromLanguage: "zh-CHS", toLanguage: "en", isWord: true })).toBe(true);
    expect(wiktionary.enabled({ word: "你好", fromLanguage: "zh-CHT", toLanguage: "en", isWord: true })).toBe(true);
  });

  it.each([
    { reason: "disabled", changes: { enabled: false } },
    { reason: "missing its endpoint", changes: { endpoint: "" } },
  ])("skips an AI profile that is $reason and uses it once ready", ({ changes }) => {
    const profile = createProfile("editable", "dictionary");
    function eligibleProfileServices(configuredProfile: OpenAICompatibleProfile, input: QueryInput) {
      const { dictionaryServices, translationServices } = resolveProviderServices({
        version: 2,
        profiles: [configuredProfile],
        migratedLegacyProviders: [],
      });
      return [...dictionaryServices, ...translationServices]
        .filter((service) => service.providerKey === getAIProviderKey(profile) && service.enabled(input))
        .map((service) => service.id);
    }

    const unavailable = { ...profile, ...changes };
    const sentenceQuery = { ...wordQuery, word: "A complete sentence.", isWord: false };
    expect(eligibleProfileServices(unavailable, wordQuery)).toEqual([]);
    expect(eligibleProfileServices(unavailable, sentenceQuery)).toEqual([]);
    expect(eligibleProfileServices(profile, wordQuery)).toEqual(["profile:editable:dictionary"]);
    expect(eligibleProfileServices(profile, sentenceQuery)).toEqual(["profile:editable"]);
  });

  it("removes deleted profiles without restoring legacy AI preference services", () => {
    const profile = createProfile("removed", "dictionary");
    const state = { version: 2 as const, profiles: [profile], migratedLegacyProviders: [] };
    const before = resolveProviderServices(state);
    expect(before.translationServices.map((service) => service.id)).toContain("profile:removed");
    expect(before.dictionaryServices.map((service) => service.id)).toContain("profile:removed:dictionary");
    const after = resolveProviderServices({ ...state, profiles: [], providerOrder: ["ai:removed", ...defaultOrder] });
    expect([...after.dictionaryServices, ...after.translationServices].map((service) => service.id).sort()).toEqual(
      defaultOrder.map((key) => `static:${key.split(":")[2]}`).sort(),
    );
    expect(after.translationServices.map((service) => service.type)).not.toContain(TranslationType.OpenAI);
    expect(after.translationServices.map((service) => service.type)).not.toContain(TranslationType.Gemini);
    expect(after.dictionaryServices.map((service) => service.type)).not.toContain(DictionaryType.AI);
  });

  it("drops redundant overrides when toggling a default-enabled provider back on", () => {
    const bing = builtinProviderCatalog.find((provider) => provider.type === TranslationType.Bing)!;
    const disabled = withBuiltinEnabledOverride(bing, myPreferences, undefined, false);
    expect(disabled).toEqual({ [bing.providerKey]: false });
    expect(withBuiltinEnabledOverride(bing, myPreferences, disabled, true)).toBeUndefined();
  });

  it("stores standalone and disabled overrides for supplement providers and cleans redundant overrides", () => {
    const youdaoTranslate = builtinProviderCatalog.find((provider) => provider.type === TranslationType.Youdao)!;
    const youdaoDictKey = getBuiltinProviderKey("dictionary", DictionaryType.Youdao);

    const enabled = withBuiltinEnabledOverride(youdaoTranslate, myPreferences, undefined, true);
    expect(enabled).toEqual({ [youdaoTranslate.providerKey]: true });

    const disabled = withBuiltinEnabledOverride(youdaoTranslate, myPreferences, enabled, false);
    expect(disabled).toEqual({ [youdaoTranslate.providerKey]: false });

    expect(withBuiltinEnabledOverride(youdaoTranslate, myPreferences, disabled, undefined)).toBeUndefined();
    expect(getBuiltinProviderStatus(youdaoTranslate, myPreferences, undefined)).toMatchObject({
      mode: "supplement",
      implicitlyEnabledBy: DictionaryType.Youdao,
      hasOverride: false,
    });

    const dictDisabled = { [youdaoDictKey]: false };
    expect(withBuiltinEnabledOverride(youdaoTranslate, myPreferences, dictDisabled, false)).toEqual(dictDisabled);
    expect(withBuiltinEnabledOverride(youdaoTranslate, myPreferences, dictDisabled, true)).toEqual({
      [youdaoDictKey]: false,
      [youdaoTranslate.providerKey]: true,
    });
  });

  it("ignores retired or unknown built-in override keys when resolving services", () => {
    const { dictionaryServices, translationServices } = resolveProviderServices({
      version: 2,
      profiles: [],
      migratedLegacyProviders: [],
      builtinEnabled: { "builtin:translation:Tencent Translate": false },
    });

    expect(dictionaryServices).toHaveLength(3);
    expect(translationServices).toHaveLength(9);
  });
});
