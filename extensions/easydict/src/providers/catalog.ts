/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { DictionaryType, TranslationType } from "@/core/results/kinds";
import type { BuiltinEnabledOverrides } from "@/providers/profiles/types";
import type { BooleanPreferenceKey } from "@/types/preferences";

type BuiltinProviderCategory = "dictionary" | "translation";

export const defaultTypeOrder = [
  DictionaryType.Youdao,
  DictionaryType.Linguee,
  DictionaryType.Wiktionary,
  DictionaryType.AI,
  TranslationType.OpenAI,
  TranslationType.Gemini,
  TranslationType.DeepL,
  TranslationType.DeepLX,
  TranslationType.Google,
  TranslationType.Bing,
  TranslationType.Apple,
  TranslationType.Baidu,
  TranslationType.Volcano,
  TranslationType.Youdao,
  TranslationType.Caiyun,
];

export function getBuiltinProviderKey(category: BuiltinProviderCategory, type: string): string {
  return `builtin:${category}:${type}`;
}

const definitions = [
  { category: "dictionary", type: DictionaryType.Youdao, preference: "enableYoudaoDictionary" },
  { category: "dictionary", type: DictionaryType.Linguee, preference: "enableLingueeDictionary" },
  { category: "dictionary", type: DictionaryType.Wiktionary, preference: "enableWiktionaryDictionary" },
  { category: "translation", type: TranslationType.Bing, preference: "enableBingTranslate" },
  { category: "translation", type: TranslationType.Baidu, preference: "enableBaiduTranslate" },
  { category: "translation", type: TranslationType.Volcano, preference: "enableVolcanoTranslate" },
  { category: "translation", type: TranslationType.Caiyun, preference: "enableCaiyunTranslate" },
  { category: "translation", type: TranslationType.Google, preference: "enableGoogleTranslate" },
  { category: "translation", type: TranslationType.DeepL, preference: "enableDeepLTranslate" },
  { category: "translation", type: TranslationType.DeepLX, preference: "enableDeepLXTranslate" },
  { category: "translation", type: TranslationType.Apple, preference: "enableAppleTranslate" },
  { category: "translation", type: TranslationType.Youdao, preference: "enableYoudaoTranslate" },
] as const satisfies ReadonlyArray<{
  category: BuiltinProviderCategory;
  type: DictionaryType | TranslationType;
  preference: BooleanPreferenceKey;
}>;

export const builtinProviderCatalog = definitions.map((definition) => ({
  ...definition,
  id: `static:${definition.type}`,
  label: definition.type,
  providerKey: getBuiltinProviderKey(definition.category, definition.type),
  order: defaultTypeOrder.indexOf(definition.type),
}));

export type BuiltinProvider = (typeof builtinProviderCatalog)[number];
export const builtinDictionaryProviders = builtinProviderCatalog.filter(
  (provider) => provider.category === "dictionary",
);
export const builtinTranslationProviders = builtinProviderCatalog.filter(
  (provider) => provider.category === "translation",
);

export type BuiltinProviderStatus =
  | { mode: "standalone" | "disabled"; hasOverride: boolean }
  | { mode: "supplement"; hasOverride: false; implicitlyEnabledBy: string };

export function getBuiltinProviderStatus(
  provider: BuiltinProvider,
  preferences: Preferences,
  overrides?: BuiltinEnabledOverrides,
): BuiltinProviderStatus {
  const override = overrides?.[provider.providerKey];
  if (override !== undefined) {
    return { mode: override ? "standalone" : "disabled", hasOverride: true };
  }

  if (preferences[provider.preference]) {
    return { mode: "standalone", hasOverride: false };
  }

  if (
    provider.type === TranslationType.DeepL &&
    preferences.deepLAuthKey &&
    (overrides?.[getBuiltinProviderKey("dictionary", DictionaryType.Linguee)] ?? preferences.enableLingueeDictionary)
  ) {
    return { mode: "supplement", implicitlyEnabledBy: "Linguee", hasOverride: false };
  }

  if (
    provider.type === TranslationType.Youdao &&
    (overrides?.[getBuiltinProviderKey("dictionary", DictionaryType.Youdao)] ?? preferences.enableYoudaoDictionary)
  ) {
    return { mode: "supplement", implicitlyEnabledBy: DictionaryType.Youdao, hasOverride: false };
  }

  return { mode: "disabled", hasOverride: false };
}

export function withBuiltinEnabledOverride(
  provider: BuiltinProvider,
  preferences: Preferences,
  overrides: BuiltinEnabledOverrides | undefined,
  enabled: boolean | undefined,
): BuiltinEnabledOverrides | undefined {
  const next = { ...overrides };
  delete next[provider.providerKey];
  if (enabled !== undefined) {
    const defaultStatus = getBuiltinProviderStatus(provider, preferences, next);
    const targetMode = enabled ? "standalone" : "disabled";
    if (defaultStatus.mode !== targetMode) {
      next[provider.providerKey] = enabled;
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}
