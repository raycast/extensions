import { Action, ActionPanel, closeMainWindow, getPreferenceValues, Icon, Keyboard, List, open } from "@raycast/api";
import { useState } from "react";
import { buildDictionaryDetailMarkdown, formatWordAndMeaning, getCopyableMeaning, getIcon } from "./resultUtils";
import { DictSearchType, NaverSearchPreferences, SearchResult, SearchTypeDict } from "./types";
import { useSearch } from "./useSearch";

interface DictionarySearchListProps {
  searchType: DictSearchType;
}

export function DictionarySearchList({ searchType }: DictionarySearchListProps) {
  const { dictionaryPrimaryAction = "openInBrowser" } = getPreferenceValues<NaverSearchPreferences>();
  const isCopyWordPrimary = dictionaryPrimaryAction === "copyWord";
  const [isShowingDetail, setIsShowingDetail] = useState(false);

  const {
    isLoading,
    error,
    retry,
    autoResults,
    staticResults,
    historyResults,
    history,
    searchText,
    search,
    addHistory,
    deleteAllHistory,
    deleteHistoryItem,
  } = useSearch(searchType);

  const dictConfig = SearchTypeDict[searchType];
  const trimmedSearch = searchText.trim();
  const directSearchItem = staticResults[0];

  const matchItems = autoResults.filter((item) => item.group !== "related");
  const relatedItems = autoResults.filter((item) => item.group === "related");

  const shownQueries = new Set(autoResults.map((item) => item.query.toLowerCase()));
  const visibleHistory = trimmedSearch
    ? historyResults.filter((item) => !shownQueries.has(item.query.toLowerCase()))
    : history;

  const showDirectSearchSection =
    !error &&
    Boolean(trimmedSearch && directSearchItem) &&
    ((autoResults.length > 0 && !shownQueries.has(trimmedSearch.toLowerCase())) ||
      (autoResults.length === 0 && visibleHistory.length > 0));

  async function openInBrowser(item: SearchResult) {
    await addHistory(item);
    await open(item.url);
    await closeMainWindow();
  }

  function renderItem(item: SearchResult, categoryLabel: string) {
    const meaning = getCopyableMeaning(item);

    const openAction = (
      <Action
        key="open"
        title="Open in Browser"
        icon={Icon.Globe}
        shortcut={isCopyWordPrimary ? Keyboard.Shortcut.Common.Open : undefined}
        onAction={() => openInBrowser(item)}
      />
    );

    const copyWordAction = (
      <Action.CopyToClipboard
        key="copy-word"
        title="Copy Word"
        content={item.query}
        shortcut={isCopyWordPrimary ? undefined : Keyboard.Shortcut.Common.CopyName}
      />
    );

    return (
      <List.Item
        key={item.id}
        title={item.query}
        subtitle={isShowingDetail ? undefined : item.description}
        icon={getIcon(item, true)}
        detail={
          isShowingDetail ? (
            <List.Item.Detail
              markdown={buildDictionaryDetailMarkdown(item)}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="Dictionary" text={dictConfig.name} />
                  {item.reading && <List.Item.Detail.Metadata.Label title="Reading" text={item.reading} />}
                  <List.Item.Detail.Metadata.Label title="Section" text={categoryLabel} />
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Link title="Naver Dictionary" target={item.url} text={item.query} />
                </List.Item.Detail.Metadata>
              }
            />
          ) : undefined
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section title="Result">
              {isCopyWordPrimary ? (
                <>
                  {copyWordAction}
                  {openAction}
                </>
              ) : (
                <>
                  {openAction}
                  {copyWordAction}
                </>
              )}

              {meaning && (
                <Action.CopyToClipboard
                  title="Copy Meaning"
                  content={meaning}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}

              {meaning && (
                <Action.CopyToClipboard
                  title="Copy Word and Meaning"
                  content={formatWordAndMeaning(item)}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "m" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "m" },
                  }}
                />
              )}

              <Action.CopyToClipboard
                title="Copy URL"
                content={item.url}
                shortcut={Keyboard.Shortcut.Common.CopyPath}
              />

              <Action
                title={isShowingDetail ? "Hide Details" : "Show Details"}
                icon={Icon.AppWindowSidebarRight}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "d" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "d" },
                }}
                onAction={() => setIsShowingDetail((previous) => !previous)}
              />
            </ActionPanel.Section>

            {(item.isHistory || history.length > 0) && (
              <ActionPanel.Section title="History">
                {item.isHistory && (
                  <Action
                    title="Remove from History"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={async () => {
                      await deleteHistoryItem(item);
                    }}
                  />
                )}

                {history.length > 0 && (
                  <Action
                    title="Clear All History"
                    icon={Icon.ExclamationMark}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.RemoveAll}
                    onAction={async () => {
                      await deleteAllHistory();
                    }}
                  />
                )}
              </ActionPanel.Section>
            )}
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={search}
      searchBarPlaceholder={dictConfig.placeholder}
      throttle={true}
      filtering={false}
      isShowingDetail={isShowingDetail}
    >
      {trimmedSearch ? (
        error && !isLoading && directSearchItem ? (
          <List.EmptyView
            icon={Icon.ExclamationMark}
            title="Could Not Load Dictionary Results"
            description={`${error}. Retry or search '${trimmedSearch}' directly on ${dictConfig.name}.`}
            actions={
              <ActionPanel>
                <Action
                  title="Retry Search"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={retry}
                />
                <Action
                  title={`Search '${trimmedSearch}' in Browser`}
                  icon={Icon.Globe}
                  onAction={() => openInBrowser(directSearchItem)}
                />
                <Action.CopyToClipboard
                  title="Copy URL"
                  content={directSearchItem.url}
                  shortcut={Keyboard.Shortcut.Common.CopyPath}
                />
              </ActionPanel>
            }
          />
        ) : (
          <>
            {matchItems.length > 0 && (
              <List.Section title="Words" subtitle={String(matchItems.length)}>
                {matchItems.map((item) => renderItem(item, "Word"))}
              </List.Section>
            )}

            {relatedItems.length > 0 && (
              <List.Section title="Related Expressions" subtitle={String(relatedItems.length)}>
                {relatedItems.map((item) => renderItem(item, "Related Expression"))}
              </List.Section>
            )}

            {showDirectSearchSection && directSearchItem && (
              <List.Section title="Direct Search">{renderItem(directSearchItem, "Direct Search")}</List.Section>
            )}

            {visibleHistory.length > 0 && (
              <List.Section title="History" subtitle={String(visibleHistory.length)}>
                {visibleHistory.map((item) => renderItem(item, "History"))}
              </List.Section>
            )}

            {!isLoading && directSearchItem && (
              <List.EmptyView
                icon={Icon.MagnifyingGlass}
                title="No Dictionary Results"
                description={`Press Enter to search '${trimmedSearch}' on ${dictConfig.name}.`}
                actions={
                  <ActionPanel>
                    <Action
                      title={`Search '${trimmedSearch}' in Browser`}
                      icon={Icon.Globe}
                      onAction={() => openInBrowser(directSearchItem)}
                    />
                    <Action.CopyToClipboard
                      title="Copy URL"
                      content={directSearchItem.url}
                      shortcut={Keyboard.Shortcut.Common.CopyPath}
                    />
                  </ActionPanel>
                }
              />
            )}
          </>
        )
      ) : (
        <>
          {visibleHistory.length > 0 && (
            <List.Section title="Recent Searches" subtitle={String(visibleHistory.length)}>
              {visibleHistory.map((item) => renderItem(item, "History"))}
            </List.Section>
          )}

          <List.EmptyView
            icon={Icon.Book}
            title={dictConfig.name}
            description="Type a word to search Naver Dictionary."
          />
        </>
      )}
    </List>
  );
}
