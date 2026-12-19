/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { myPreferences } from "@/consts";
import { DictionaryType } from "@/core/results/kinds";
import type { QueryInput, RuntimeServiceConfig } from "@/core/results/types";
import { builtinDictionaryProviders, getBuiltinProviderStatus } from "@/providers/catalog";
import { getYoudaoWebDictionaryURL } from "@/providers/dictionary/youdao/utils";
import type { BuiltinEnabledOverrides } from "@/providers/profiles/types";
import { checkIsWord } from "@/providers/shared/utils";

import type { BaseDictionaryProvider } from "./base";
import { LingueeDictionaryProvider } from "./linguee";
import { WiktionaryDictionaryProvider } from "./wiktionary";
import { YoudaoDictionaryProvider } from "./youdao";

export interface DictionaryServiceConfig extends RuntimeServiceConfig {
  type: DictionaryType;
  enabled: (queryWordInfo: QueryInput) => boolean;
  createProvider: () => BaseDictionaryProvider;
  canTriggerAutomaticAudio: boolean;
}

const builtinProviderClasses = {
  [DictionaryType.Youdao]: YoudaoDictionaryProvider,
  [DictionaryType.Linguee]: LingueeDictionaryProvider,
  [DictionaryType.Wiktionary]: WiktionaryDictionaryProvider,
} satisfies Record<(typeof builtinDictionaryProviders)[number]["type"], new () => BaseDictionaryProvider>;

function supportsQuery(type: DictionaryType, query: QueryInput): boolean {
  switch (type) {
    case DictionaryType.Youdao:
      return getYoudaoWebDictionaryURL(query) !== undefined && checkIsWord(query);
    case DictionaryType.Wiktionary:
      return checkIsWord(query);
    default:
      return true;
  }
}

export function createBuiltinDictionaryServices(overrides?: BuiltinEnabledOverrides): DictionaryServiceConfig[] {
  return builtinDictionaryProviders.map((service) => {
    const { mode } = getBuiltinProviderStatus(service, myPreferences, overrides);
    return {
      ...service,
      cacheIdentity: service.type,
      enabled: (query) => mode === "standalone" && supportsQuery(service.type, query),
      createProvider: () => new builtinProviderClasses[service.type](),
      canTriggerAutomaticAudio: true,
    };
  });
}
