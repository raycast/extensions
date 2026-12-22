/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { myPreferences } from "@/consts";
import type { QueryServiceSnapshot } from "@/core/query/QueryRunner";
import { DictionaryType, TranslationType } from "@/core/results/kinds";
import type { ProviderIconConfig, QueryInput } from "@/core/results/types";
import { getAIProviderCacheIdentity } from "@/providers/profiles/cacheIdentity";
import { isAIDictionaryCandidate } from "@/providers/profiles/dictionaryCandidate";
import { resolveAIProviderRuntimeConfig } from "@/providers/profiles/runtime";
import type { AIProviderProfile, StoredAIProviderState } from "@/providers/profiles/types";

import { createBuiltinDictionaryServices } from "./dictionary";
import { createAIDictionaryProvider, type NativeJSONUnsupportedHandler } from "./dictionary/ai";
import { assignGlobalServiceOrder, getAIProviderKey, getCombinedProviderOrder } from "./order";
import { createBuiltinTranslationServices } from "./translation";
import { createAITranslationProvider } from "./translation/ai";

/**
 * Cache identities carry a prompt version per AI surface, so changing one prompt invalidates
 * only its own cached results. Bump the matching constant when that prompt changes.
 */
const AI_TRANSLATION_PROMPT_VERSION = 1;
const AI_DICTIONARY_PROMPT_VERSION = 2;

export function resolveProviderServices(
  state?: StoredAIProviderState,
  onNativeJSONUnsupported?: NativeJSONUnsupportedHandler,
): QueryServiceSnapshot {
  const profiles = state?.profiles ?? [];
  const providerOrder = getCombinedProviderOrder(
    profiles,
    state?.providerOrder,
    myPreferences.servicesOrder ? myPreferences.servicesOrder.split(",") : [],
  );
  const translationServices = createBuiltinTranslationServices(state?.builtinEnabled);
  const dictionaryServices = createBuiltinDictionaryServices(state?.builtinEnabled);
  for (const profile of profiles) {
    if (!profile.enabled) continue;
    const runtime = resolveAIProviderRuntimeConfig(profile);
    if (runtime.kind === "issue") continue;
    const { config } = runtime;
    const isDictionaryQuery = (query: QueryInput) =>
      profile.wordResultMode === "dictionary" && isAIDictionaryCandidate(query);
    const common = {
      label: profile.name,
      providerKey: getAIProviderKey(profile),
      order: profile.order,
      icon: resolveAIProviderIcon(profile),
    };
    translationServices.push({
      ...common,
      id: `profile:${profile.id}`,
      cacheIdentity: getAIProviderCacheIdentity(profile, AI_TRANSLATION_PROMPT_VERSION),
      type: TranslationType.OpenAI,
      enabled: (query) => !isDictionaryQuery(query),
      createProvider: () => createAITranslationProvider(config),
    });
    if (profile.wordResultMode === "dictionary") {
      dictionaryServices.push({
        ...common,
        id: `profile:${profile.id}:dictionary`,
        cacheIdentity: getAIProviderCacheIdentity(profile, AI_DICTIONARY_PROMPT_VERSION),
        type: DictionaryType.AI,
        enabled: isDictionaryQuery,
        createProvider: () => createAIDictionaryProvider(config, onNativeJSONUnsupported),
        canTriggerAutomaticAudio: false,
      });
    }
  }
  return {
    translationServices: assignGlobalServiceOrder(translationServices, providerOrder),
    dictionaryServices: assignGlobalServiceOrder(dictionaryServices, providerOrder),
  };
}

function resolveAIProviderIcon(profile: AIProviderProfile): ProviderIconConfig {
  if (profile.icon.kind !== "favicon" || profile.icon.website || profile.adapter !== "openai-compatible") {
    return profile.icon;
  }
  return { kind: "favicon", website: profile.website ?? profile.endpoint };
}
