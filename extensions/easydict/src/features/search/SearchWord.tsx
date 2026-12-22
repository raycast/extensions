/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { getSelectedText, Icon, List, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { myPreferences } from "@/consts";
import { config } from "@/core/config";
import { renderSelectedRow } from "@/core/content/render";
import type { LanguageCode, LanguageItem } from "@/core/language/types";
import { isLanguageCode } from "@/core/language/utils";
import { getDisplaySectionIds, getListItemId } from "@/core/query/displayIdentities";
import { getListItemIcon } from "@/core/results/icons";
import type { QueryInput, QueryWordInfo } from "@/core/results/types";
import { addFavoritesToAnkiWithToast } from "@/features/favorites/ankiToast";
import { buildFavoriteWord } from "@/features/favorites/model";
import { useFavoriteWords } from "@/features/favorites/useFavoriteWords";
import type { OpenAICompatibleProfile } from "@/providers/profiles/types";
import { useAIProviderProfiles } from "@/providers/profiles/useAIProviderProfiles";
import { resolveProviderServices } from "@/providers/registry";
import { logError } from "@/shared/logger";

import { ListActionPanel } from "./ActionPanel";
import { setLastQuery } from "./lastQuery";
import { handleNativeJSONFallback } from "./nativeJSONFallback";
import { useDebouncedQuery } from "./useDebouncedQuery";
import { useFirstItemAnchor } from "./useFirstItemAnchor";
import { useInstalledEudic } from "./useInstalledEudic";
import { useQueryEngine } from "./useQueryEngine";
import { useReleasePrompt } from "./useReleasePrompt";
import { getWordAccessories } from "./WordAccessories";

interface SearchWordProps {
  /** An empty string opens a blank search. An omitted query allows automatic selection. */
  initialQueryText?: string;
  initialTargetLanguage?: LanguageCode;
}

function normalizeInput(text: string) {
  return text.replace(/\r?\n/g, " ");
}

export default function SearchWord({ initialQueryText, initialTargetLanguage }: SearchWordProps) {
  const { isShowingReleasePrompt, hideReleasePrompt } = useReleasePrompt();
  const { isInstalledEudic } = useInstalledEudic();
  const { has, toggle } = useFavoriteWords();
  const aiProviderProfiles = useAIProviderProfiles();
  const handleNativeJSONUnsupported = useCallback(
    (fallbackProfile: Pick<OpenAICompatibleProfile, "id" | "name">, signal?: AbortSignal) =>
      handleNativeJSONFallback(fallbackProfile, aiProviderProfiles.revalidate, signal),
    [aiProviderProfiles.revalidate],
  );
  const resolvedServiceSnapshot = useMemo(
    () => resolveProviderServices(aiProviderProfiles.storedState, handleNativeJSONUnsupported),
    [aiProviderProfiles.storedState, handleNativeJSONUnsupported],
  );

  const {
    viewSections,
    composedContent,
    queryGeneration,
    listEpoch,
    isLoading,
    isShowDetail,
    currentFromLanguageItem,
    queryText,
    queryTextWithTextInfo,
    regenerateService,
    clearQueryResult,
  } = useQueryEngine(config.preferredLanguage1, resolvedServiceSnapshot);
  const displaySectionIds = useMemo(
    () => getDisplaySectionIds(viewSections, queryGeneration),
    [viewSections, queryGeneration],
  );
  const itemIds = useMemo(
    () =>
      viewSections.flatMap((section, sectionIndex) =>
        section.items.map((_, itemIndex) => getListItemId(displaySectionIds[sectionIndex], itemIndex)),
      ),
    [displaySectionIds, viewSections],
  );
  const providersReady = aiProviderProfiles.state.kind !== "loading";
  const listIsLoading = isLoading || !providersReady;
  const { selectedItemId, onSelectionChange } = useFirstItemAnchor(itemIds, queryGeneration);

  const debouncedQuery = useDebouncedQuery(queryText);

  const selectedMarkdown = useMemo(() => {
    if (!isShowDetail || !selectedItemId) return undefined;
    for (const [sectionIndex, section] of viewSections.entries()) {
      const itemIndex = section.items.findIndex(
        (_, index) => getListItemId(displaySectionIds[sectionIndex], index) === selectedItemId,
      );
      if (itemIndex >= 0) return renderSelectedRow(section.items[itemIndex], viewSections);
    }
    return undefined;
  }, [isShowDetail, selectedItemId, viewSections, displaySectionIds]);

  // The first row supplies the favorite identity; each service retains its own language direction.
  const queryWordInfo: QueryWordInfo | undefined = viewSections[0]?.items[0]?.service.query;
  const isFavorite = !!queryWordInfo && has(queryWordInfo);
  // Snapshot only complete results: toggling mid-load would store an incomplete
  // (translation-less, partial dictionary) snapshot that can't be refreshed offline.
  const onToggleFavorite = async () => {
    if (!queryWordInfo) return;

    if (listIsLoading && !isFavorite) {
      showToast({
        style: Toast.Style.Failure,
        title: "Error adding favorite",
        message: "Add this word to favorites after all results load.",
      });
      return;
    }

    try {
      const favorite = buildFavoriteWord(queryWordInfo, composedContent.services);
      await toggle(favorite);
      if (isFavorite) return;

      // Removing a favorite never deletes its Anki card, which may already carry review history.
      if (myPreferences.enableAutomaticAddFavoriteToAnki) {
        await addFavoritesToAnkiWithToast([favorite], { justFavorited: true });
        return;
      }
      await showToast({
        style: Toast.Style.Success,
        title: "Added to Favorites",
        message: queryWordInfo.word,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to Update Favorites" });
    }
  };

  const [launchInput, setLaunchInput] = useState(() => normalizeInput(initialQueryText ?? ""));
  const [editedInput, setEditedInput] = useState<string>();
  const inputText = editedInput ?? launchInput;
  const searchText = inputText.trim();

  const [manualTargetLanguage, setManualTargetLanguage] = useState(initialTargetLanguage);
  const targetLanguage = manualTargetLanguage ?? config.preferredLanguage2.youdaoLangCode;

  const launchSelection = useRef<Promise<string> | undefined>(undefined);
  const startedSearching = useRef(false);
  const shownProfileLoadErrorRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (initialQueryText !== undefined || !myPreferences.enableAutomaticQuerySelectedText) return;
    let active = true;
    launchSelection.current ??= getSelectedText();
    void launchSelection.current.then(
      (selectedText) => {
        if (active) setLaunchInput(normalizeInput(selectedText).trim());
      },
      (error) => {
        if (active) logError("SearchWord", `getSelectedText error: ${error}`);
      },
    );
    return () => {
      active = false;
    };
  }, [initialQueryText]);

  // Persist the visible text immediately, even while provider configuration is still loading.
  // Search Selected Text falls back to this value when it runs without a selection.
  useEffect(() => {
    if (searchText || editedInput !== undefined) setLastQuery(searchText, manualTargetLanguage);
  }, [editedInput, searchText, manualTargetLanguage]);

  useEffect(() => {
    if (!providersReady || startedSearching.current || !searchText) return;
    startedSearching.current = true;
    queryText(searchText, targetLanguage);
  }, [providersReady, searchText, targetLanguage, queryText]);

  /**
   * User select target language manually.
   *
   */
  const updateSelectedTargetLanguageItem = (selectedLanguageItem: LanguageItem) => {
    const selectedTarget = selectedLanguageItem.youdaoLangCode;
    if (!isLanguageCode(selectedTarget) || selectedTarget === manualTargetLanguage) return;

    setManualTargetLanguage(selectedTarget);
    if (selectedTarget === targetLanguage) return;

    const queryWordInfo: QueryInput = {
      word: searchText,
      fromLanguage: currentFromLanguageItem.youdaoLangCode,
      toLanguage: selectedTarget,
    };

    debouncedQuery.cancel();
    if (providersReady && searchText) queryTextWithTextInfo(queryWordInfo);
  };

  function onInputChange(text: string) {
    const normalizedText = normalizeInput(text);
    if (normalizedText === inputText) return;
    setEditedInput(normalizedText);
    const nextSearchText = normalizedText.trim();
    if (!providersReady || nextSearchText === searchText) return;

    startedSearching.current = true;
    debouncedQuery.cancel();
    clearQueryResult();
    if (nextSearchText) debouncedQuery(nextSearchText, targetLanguage);
  }

  const profileLoadError =
    aiProviderProfiles.state.kind === "invalid"
      ? aiProviderProfiles.state.message
      : aiProviderProfiles.state.kind === "unsupported"
        ? `Unsupported AI provider configuration version: ${String(aiProviderProfiles.state.version)}`
        : aiProviderProfiles.state.kind === "error"
          ? aiProviderProfiles.state.error.message
          : undefined;

  useEffect(() => {
    if (!profileLoadError) {
      shownProfileLoadErrorRef.current = undefined;
      return;
    }
    if (shownProfileLoadErrorRef.current === profileLoadError) return;

    shownProfileLoadErrorRef.current = profileLoadError;
    void showToast({
      style: Toast.Style.Failure,
      title: "Failed to Load AI Provider Configuration",
      message: profileLoadError,
    });
  }, [profileLoadError]);

  return (
    <List
      key={listEpoch}
      isLoading={listIsLoading}
      isShowingDetail={isShowDetail}
      searchBarPlaceholder={"Search word or translate text..."}
      searchText={inputText}
      onSearchTextChange={onInputChange}
      selectedItemId={selectedItemId}
      onSelectionChange={onSelectionChange}
      actions={null}
    >
      {viewSections.map((resultItem, sectionIndex) => {
        const sectionId = displaySectionIds[sectionIndex];
        return (
          <List.Section key={sectionId} title={resultItem.title}>
            {resultItem.items.map((item, itemIndex) => {
              const itemId = getListItemId(sectionId, itemIndex);
              return (
                <List.Item
                  key={itemId}
                  id={itemId}
                  icon={{
                    value: getListItemIcon(item),
                    tooltip: item.tooltip || "",
                  }}
                  title={item.title}
                  subtitle={item.subtitle}
                  accessories={getWordAccessories(item)}
                  detail={<List.Item.Detail markdown={itemId === selectedItemId ? selectedMarkdown : undefined} />}
                  actions={
                    <ListActionPanel
                      displayItem={item}
                      isShowingReleasePrompt={isShowingReleasePrompt}
                      onHideReleasePrompt={hideReleasePrompt}
                      isInstalledEudic={isInstalledEudic}
                      isFavorite={isFavorite}
                      onToggleFavorite={onToggleFavorite}
                      onLanguageUpdate={updateSelectedTargetLanguageItem}
                      onRequery={() => queryText(searchText, targetLanguage, { bypassCache: true })}
                      onRegenerate={
                        item.service.serviceId.startsWith("profile:")
                          ? () => regenerateService(item.service.serviceId)
                          : undefined
                      }
                    />
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
      <List.EmptyView
        icon={profileLoadError ? Icon.Warning : Icon.BlankDocument}
        title={profileLoadError ? "AI Provider Configuration Error" : "Type a word to look up or translate"}
        description={profileLoadError}
      />
    </List>
  );
}
