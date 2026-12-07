import { AI, environment, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { createApiClient } from "../api";
import type { AiPrompt, ItemDefinition, SuggestedDefinitionsSource, SupportedLanguage } from "../types";
import { executeAiPrompt } from "../services/ai-suggestion-service";
import { type AiQuotaState, isAiQuotaSpent, showAiLimitToast } from "../services/ai-quota";
import { invalidateUserProfileCache, queryKeys } from "../features/shared/query-keys";
import { formatRaycastError } from "../utils";

export interface LookupResult {
  source: "existing" | "blueprint" | "ai" | "not_found";
  item?: {
    id?: string | null;
    text: string;
    comment?: string | null;
    imageUrl?: string | null;
    speechUrl?: string | null;
    definitions: ItemDefinition[];
    groupIds: string[];
  };
  suggestedDefinitions?: {
    source: SuggestedDefinitionsSource;
    definitions: ItemDefinition[];
  };
}

function hasDefinitions(result: LookupResult | null | undefined): boolean {
  return !!result?.item?.definitions?.length || !!result?.suggestedDefinitions?.definitions?.length;
}

/** `aiQuota` is the free daily allowance; explicit server AI lookups spend it. */
export function useLookup(
  authIdentity: string,
  query: string,
  currentLanguage: SupportedLanguage,
  aiQuota: AiQuotaState | null = null,
) {
  const languageCode = currentLanguage.languageCode;
  const [revision, setRevision] = useState(() => queryKeys.lookup.revision(authIdentity, languageCode));
  const [aiResult, setAiResult] = useState<LookupResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<AiPrompt | undefined>();

  useEffect(() => {
    setRevision(queryKeys.lookup.revision(authIdentity, languageCode));
    return queryKeys.lookup.subscribeRevision(authIdentity, languageCode, setRevision);
  }, [authIdentity, languageCode]);

  // An AI answer belongs to one word, language and account; a late one is dropped.
  const lookupScope = `${authIdentity}|${languageCode}|${query}`;
  const lookupScopeRef = useRef(lookupScope);
  lookupScopeRef.current = lookupScope;

  useEffect(() => {
    setAiResult(null);
    setAiLoading(false);
    setPendingAiPrompt(undefined);
  }, [lookupScope]);

  const lookupCacheKey = queryKeys.lookup.result(authIdentity, languageCode, revision, query);

  const {
    data,
    isLoading,
    revalidate: revalidateLookup,
  } = useCachedPromise(
    async (revisionToken: string, normalizedLookupCacheKey: string): Promise<LookupResult | null> => {
      void revisionToken;
      if (!query || query.length < 2 || !languageCode) {
        return null;
      }

      const client = createApiClient();
      const localAiAvailable = environment.canAccess(AI);
      const response = await client.lookup.lookup(languageCode, query, {
        localAi: localAiAvailable,
      });

      setPendingAiPrompt(response.aiPrompt ?? undefined);

      void normalizedLookupCacheKey;
      return {
        source: response.source,
        item: response.item ?? undefined,
        suggestedDefinitions: response.suggestedDefinitions ?? undefined,
      };
    },
    [revision, lookupCacheKey],
    {
      execute: query.length >= 2 && !!languageCode,
      keepPreviousData: false,
    },
  );

  const triggerServerAi = useCallback(async () => {
    if (isAiQuotaSpent(aiQuota)) {
      await showAiLimitToast();
      return;
    }

    const scope = lookupScope;
    setAiLoading(true);
    try {
      const client = createApiClient();
      const response = await client.lookup.lookup(languageCode, query, {
        aiMode: "ai",
      });
      if (lookupScopeRef.current !== scope) return;
      if (response.ai?.status === "limit_reached") {
        await showAiLimitToast();
        return;
      }
      if (response.ai?.status === "failed") {
        showToast({
          style: Toast.Style.Failure,
          title: "AI lookup failed",
          message: "Try again in a moment.",
        });
        return;
      }

      const result: LookupResult = {
        source: response.source,
        item: response.item ?? undefined,
        suggestedDefinitions: response.suggestedDefinitions ?? undefined,
      };
      if (hasDefinitions(result)) {
        setAiResult(result);
      } else {
        showToast({
          style: Toast.Style.Failure,
          title: "No AI definitions available",
        });
      }
    } catch (error) {
      if (lookupScopeRef.current !== scope) return;
      const userError = formatRaycastError(error);
      await showFailureToast(error, {
        title: userError.title,
        message: userError.description,
      });
    } finally {
      if (lookupScopeRef.current === scope) setAiLoading(false);
      invalidateUserProfileCache(authIdentity);
    }
  }, [aiQuota, authIdentity, languageCode, query, lookupScope]);

  const triggerAi = useCallback(async () => {
    const aiPrompt = pendingAiPrompt;
    if (!aiPrompt) {
      if (aiQuota) await triggerServerAi();
      return;
    }

    const scope = lookupScope;
    setAiLoading(true);
    try {
      const aiSuggestion = await executeAiPrompt(aiPrompt);
      if (lookupScopeRef.current !== scope) return;
      if (aiSuggestion?.definitions?.length) {
        if (data?.item) {
          setAiResult({
            source: data.source,
            item: data.item,
            suggestedDefinitions: {
              source: "ai",
              definitions: aiSuggestion.definitions,
            },
          });
        } else {
          setAiResult({
            source: "ai",
            item: {
              text: aiSuggestion.text,
              comment: aiSuggestion.comment ?? null,
              definitions: aiSuggestion.definitions,
              groupIds: aiSuggestion.groupIds ?? [],
            },
          });
        }
      } else {
        showToast({
          style: Toast.Style.Failure,
          title: "No AI definitions available",
        });
      }
    } catch (error) {
      if (lookupScopeRef.current !== scope) return;
      await showFailureToast(error, { title: "AI definitions failed" });
    } finally {
      if (lookupScopeRef.current === scope) setAiLoading(false);
    }
  }, [pendingAiPrompt, data, aiQuota, triggerServerAi, lookupScope]);

  const revalidate = () => {
    setAiResult(null);
    setPendingAiPrompt(undefined);
    const currentRevision = queryKeys.lookup.revision(authIdentity, languageCode);

    if (currentRevision !== revision) {
      setRevision(currentRevision);
      return;
    }

    return revalidateLookup();
  };

  return {
    data: aiResult ?? data,
    isLoading,
    aiLoading,
    canTriggerAi: !aiResult && (!!pendingAiPrompt || (aiQuota !== null && !!data && !hasDefinitions(data))),
    triggerAi,
    revalidate,
  };
}
