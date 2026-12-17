import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  openExtensionPreferences,
  updateCommandMetadata,
  useNavigation,
} from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { Fragment, useEffect, useState } from "react";
import useInitialValues from "./hooks/initialValues";
import usePreferences from "./hooks/preferences";
import { RecentSearch, useRecentSearches, useSearchTranslations } from "./hooks/translations";
import PreferencesTranslationDropdown from "./preferencesTranslationDropdown";
import { TranslationPreview, WordTranslation } from "./translationDetails";
import {
  WordReferenceErrorResponse,
  getSearchErrorDescription,
  getSearchErrorMarkdown,
  getDictionaryForLanguage,
  getWordReferenceUrl,
} from "./wordreference";

export default function Command(props: LaunchProps<{ arguments: Arguments.SearchTranslations }>) {
  const { preferences, setPreferences, translation } = usePreferences();
  const { word } = useInitialValues({ commandProps: props, preferences, setPreferences });
  const { searchText, setSearchText, data, isLoading, errorResponse } = useSearchTranslations({
    initialSearch: word,
    translationKey: preferences.translationKey,
  });
  const { clearRecentSearches, recentSearches, removeRecentSearch, addRecentSearch } = useRecentSearches();
  const trimmedSearchText = searchText.trim();
  const searchUrl = getWordReferenceUrl(preferences.translationKey, trimmedSearchText);
  const [isShowingDetail, setIsShowingDetail] = useCachedState("isShowingDetail", false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const togglePreview = () => setIsShowingDetail(!isShowingDetail);
  const getPreview = (id: string, word: string, dictionary: string) =>
    isShowingDetail && selectedItemId === id ? <TranslationPreview word={word} dictionary={dictionary} /> : undefined;

  useEffect(() => {
    updateCommandMetadata({ subtitle: `Translate from ${translation.from} to ${translation.to}` });
  }, [translation]);

  useEffect(() => {
    if (word) {
      setSearchText(word);
    }
  }, [word]);

  return (
    <List
      throttle
      isShowingDetail={isShowingDetail}
      onSelectionChange={setSelectedItemId}
      onSearchTextChange={setSearchText}
      actions={
        isLoading ? undefined : (
          <ActionPanel>
            <SettingsAction />
          </ActionPanel>
        )
      }
      searchBarAccessory={<PreferencesTranslationDropdown preferences={preferences} setPreferences={setPreferences} />}
      filtering={false}
      isLoading={isLoading}
      searchBarPlaceholder={`Search ${translation.from} to ${translation.to} translations...`}
      searchText={searchText}
    >
      {trimmedSearchText && isLoading ? (
        <List.EmptyView icon={Icon.MagnifyingGlass} title={`Searching for "${trimmedSearchText}"…`} />
      ) : null}
      {searchText ? (
        <List.Section title="Results">
          {errorResponse ? (
            <List.Item
              title="Search unavailable"
              subtitle={getSearchErrorDescription(errorResponse.status, errorResponse.statusText)}
              icon={Icon.Warning}
              accessories={[{ text: `HTTP ${errorResponse.status}` }]}
              detail={
                <List.Item.Detail
                  markdown={getSearchErrorMarkdown(errorResponse.status, errorResponse.statusText, trimmedSearchText)}
                />
              }
              actions={
                <ActionPanel>
                  <SearchErrorActions errorResponse={errorResponse} searchText={trimmedSearchText} url={searchUrl} />
                  <TogglePreviewAction isShowingDetail={isShowingDetail} onToggle={togglePreview} />
                  <SettingsAction />
                </ActionPanel>
              }
            />
          ) : null}
          {data?.map((translation, index) => {
            const dictionary = getDictionaryForLanguage(preferences.translationKey, translation.lang);
            const id = `result-${index}-${dictionary}-${translation.word}`;
            return (
              <List.Item
                key={id}
                id={id}
                title={translation.word}
                subtitle={translation.lang}
                detail={getPreview(id, translation.word, dictionary)}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title={translation.word}>
                      <DetailActions
                        word={translation.word}
                        lang={translation.lang}
                        translationKey={preferences.translationKey}
                        addRecentSearch={addRecentSearch}
                      />
                      <TogglePreviewAction isShowingDetail={isShowingDetail} onToggle={togglePreview} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <SettingsAction />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : (
        <List.Section title="Recent Searches">
          {recentSearches.map(({ word, sourceLangKey, targetLangKey }, index) => {
            const id = `recent-${index}-${sourceLangKey}${targetLangKey}-${word}`;
            return (
              <List.Item
                key={id}
                id={id}
                title={word}
                subtitle={`${sourceLangKey} -> ${targetLangKey}`}
                detail={getPreview(id, word, sourceLangKey + targetLangKey)}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title={word}>
                      <DetailActions
                        word={word}
                        lang={sourceLangKey}
                        translationKey={sourceLangKey + targetLangKey}
                        addRecentSearch={addRecentSearch}
                      />
                      <TogglePreviewAction isShowingDetail={isShowingDetail} onToggle={togglePreview} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Delete"
                        onAction={() => {
                          removeRecentSearch(index);
                        }}
                        icon={Icon.Trash}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        style={Action.Style.Destructive}
                      />
                      <Action
                        title="Clear Recent Searches"
                        onAction={() => {
                          clearRecentSearches();
                        }}
                        icon={Icon.Trash}
                        shortcut={Keyboard.Shortcut.Common.RemoveAll}
                        style={Action.Style.Destructive}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <SettingsAction />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

function SearchErrorActions({
  errorResponse,
  searchText,
  url,
}: {
  errorResponse: WordReferenceErrorResponse;
  searchText: string;
  url: string;
}) {
  const navigation = useNavigation();

  return (
    <Action
      title="Show Error Details"
      icon={Icon.Warning}
      onAction={() => {
        navigation.push(<SearchErrorDetail errorResponse={errorResponse} searchText={searchText} url={url} />);
      }}
    />
  );
}

function SearchErrorDetail({
  errorResponse,
  searchText,
  url,
}: {
  errorResponse: WordReferenceErrorResponse;
  searchText: string;
  url: string;
}) {
  return (
    <Detail
      navigationTitle="Search unavailable"
      markdown={getSearchErrorMarkdown(errorResponse.status, errorResponse.statusText, searchText)}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser url={url} />
          <SettingsAction />
        </ActionPanel>
      }
    />
  );
}

function DetailActions({
  word,
  lang,
  translationKey,
  addRecentSearch,
}: {
  word: string;
  lang: string;
  translationKey: string;
  addRecentSearch: (search: RecentSearch) => void;
}) {
  const navigation = useNavigation();
  const dictionary = getDictionaryForLanguage(translationKey, lang);
  const sourceLangKey = dictionary.slice(0, 2);
  const targetLangKey = dictionary.slice(2);
  const url = getWordReferenceUrl(dictionary, word);

  return (
    <Fragment>
      <Action
        title="Show Translation"
        onAction={() => {
          navigation.push(<WordTranslation word={word} dictionary={dictionary} />);
          addRecentSearch({ word, sourceLangKey, targetLangKey });
        }}
        icon={Icon.ChevronRight}
      />
      <Action.OpenInBrowser url={url} />
    </Fragment>
  );
}

function TogglePreviewAction({ isShowingDetail, onToggle }: { isShowingDetail: boolean; onToggle: () => void }) {
  return (
    <Action
      title={isShowingDetail ? "Hide Preview" : "Show Preview"}
      icon={Icon.Sidebar}
      shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
      onAction={onToggle}
    />
  );
}

function SettingsAction() {
  return (
    <Action
      title="Settings"
      onAction={openExtensionPreferences}
      shortcut={{ macOS: { modifiers: ["ctrl"], key: "," }, Windows: { modifiers: ["ctrl"], key: "," } }}
      icon={Icon.Gear}
    />
  );
}
