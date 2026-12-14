import { Action, ActionPanel, Alert, closeMainWindow, confirmAlert, Icon, Keyboard, List, open } from "@raycast/api";
import { logger } from "@chrismessina/raycast-logger";
import { useLocalStorage } from "@raycast/utils";
import { memo, useCallback, useState } from "react";
import { getIcon, getItemUrl, SEARCH_MODES } from "./utils/resultUtils";
import { showErrorToast } from "./utils/showErrorToast";
import { DEFAULT_MODE, isSearchMode, SEARCH_MODE_IDS, SearchMode, SearchResult } from "./utils/types";
import { useSearch } from "./utils/useSearch";

const log = logger.child("[List]");

const MODE_KEY = "search-mode";
const CURRENT_SEARCH_ROW_KEY = "current-search";

const COPY_URL_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "return" },
  Windows: { modifiers: ["ctrl"], key: "return" },
};
const ALTERNATE_SEARCH_SHORTCUT: Keyboard.Shortcut = { modifiers: ["shift"], key: "return" };

interface GoogleSearchListProps {
  initialMode?: SearchMode;
  initialQuery?: string;
}

export function GoogleSearchList({ initialMode, initialQuery = "" }: GoogleSearchListProps) {
  const {
    value: storedMode,
    setValue: setStoredMode,
    isLoading: isStoredModeLoading,
  } = useLocalStorage<string>(MODE_KEY, DEFAULT_MODE);
  // The mode picked in this session, or passed as an argument, wins over the stored one. setStoredMode keeps the old
  // value until its revalidation finishes, so reading the new mode back from the hook would lag or blank the rows.
  const [pickedMode, setPickedMode] = useState(initialMode);
  // Undefined until the stored mode is first read; rows and actions wait for it so ↵ never fires in the wrong mode.
  const isFirstModeRead = isStoredModeLoading && storedMode === undefined;
  const mode: SearchMode | undefined =
    pickedMode ?? (isFirstModeRead ? undefined : isSearchMode(storedMode) ? storedMode : DEFAULT_MODE);
  const { isLoading, results, currentSearchUrl, search, searchText, recordSearch, removeHistoryItem, clearAllHistory } =
    useSearch(initialQuery);

  const stableRowKey = (item: SearchResult) => (item.url === currentSearchUrl ? CURRENT_SEARCH_ROW_KEY : item.url);

  const openSearch = useCallback(
    async (item: SearchResult, searchMode: SearchMode) => {
      log.debug("open", { query: item.query, mode: searchMode });
      try {
        await open(getItemUrl(item, searchMode));
      } catch (error) {
        await showErrorToast("Could not open the browser", error);
        return;
      }
      try {
        await recordSearch(item, searchMode);
      } catch (error) {
        await showErrorToast("Could not save to history", error);
        return;
      }
      await closeMainWindow();
    },
    [recordSearch],
  );

  const confirmClearAll = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Clear All History?",
      message: "This removes every saved search and cannot be undone.",
      primaryAction: { title: "Clear All History", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await clearAllHistory();
    } catch (error) {
      await showErrorToast("Could not clear history", error);
    }
  }, [clearAllHistory]);

  const removeFromHistory = useCallback(
    async (item: SearchResult) => {
      try {
        await removeHistoryItem(item);
      } catch (error) {
        await showErrorToast("Could not remove from history", error);
      }
    },
    [removeHistoryItem],
  );

  return (
    <List
      isLoading={isLoading || mode === undefined}
      searchText={searchText}
      onSearchTextChange={search}
      searchBarPlaceholder={SEARCH_MODES[mode ?? DEFAULT_MODE].placeholder}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Search Mode"
          value={mode ?? DEFAULT_MODE}
          onChange={(value) => {
            // Raycast can report a value that is not one of the items. While the saved mode is still loading,
            // the dropdown shows a placeholder value that must not overwrite it.
            if (mode === undefined || !isSearchMode(value)) return;
            setPickedMode(value);
            // A mode passed as an argument applies to this launch only and is never saved.
            if (initialMode === undefined) setStoredMode(value);
          }}
        >
          {SEARCH_MODE_IDS.map((value) => (
            <List.Dropdown.Item
              key={value}
              value={value}
              title={SEARCH_MODES[value].title}
              icon={SEARCH_MODES[value].menuIcon}
            />
          ))}
        </List.Dropdown>
      }
    >
      {mode !== undefined && (
        <List.Section title="Results" subtitle={String(results.length)}>
          {results.map((item) => (
            <SearchRow
              key={stableRowKey(item)}
              item={item}
              mode={mode}
              onOpen={openSearch}
              onSetSearchText={search}
              onRemove={removeFromHistory}
              onClearAll={confirmClearAll}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

interface SearchRowProps {
  item: SearchResult;
  mode: SearchMode;
  onOpen: (item: SearchResult, mode: SearchMode) => Promise<void>;
  onSetSearchText: (query: string) => void;
  onRemove: (item: SearchResult) => Promise<void>;
  onClearAll: () => Promise<void>;
}

const SearchRow = memo(function SearchRow({
  item,
  mode,
  onOpen,
  onSetSearchText,
  onRemove,
  onClearAll,
}: SearchRowProps) {
  const alternateMode: SearchMode | null = item.isNavigation ? null : mode === "ai" ? DEFAULT_MODE : "ai";
  const primary = item.isNavigation ? SEARCH_MODES[DEFAULT_MODE] : SEARCH_MODES[mode];

  const accessories: List.Item.Accessory[] = [];
  if (item.isHistory && item.mode && item.mode !== DEFAULT_MODE) {
    accessories.push({
      icon: SEARCH_MODES[item.mode].menuIcon,
      tooltip: `Last searched in ${SEARCH_MODES[item.mode].title}`,
    });
  }

  return (
    <List.Item
      title={item.query}
      subtitle={item.description}
      icon={getIcon(item)}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Result">
            <Action title={primary.actionTitle} icon={primary.actionIcon} onAction={() => onOpen(item, mode)} />
            <Action.CopyToClipboard
              title="Copy URL to Clipboard"
              content={getItemUrl(item, mode)}
              shortcut={COPY_URL_SHORTCUT}
            />
            {alternateMode && (
              <Action
                title={SEARCH_MODES[alternateMode].actionTitle}
                icon={SEARCH_MODES[alternateMode].actionIcon}
                shortcut={ALTERNATE_SEARCH_SHORTCUT}
                onAction={() => onOpen(item, alternateMode)}
              />
            )}
            <Action.CopyToClipboard
              title="Copy Suggestion to Clipboard"
              content={item.query}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action
              title="Set as Search Text"
              icon={Icon.MagnifyingGlass}
              shortcut={{ modifiers: ["shift"], key: "tab" }}
              onAction={() => onSetSearchText(item.query)}
            />
          </ActionPanel.Section>

          <ActionPanel.Section title="History">
            {item.isHistory && (
              <Action
                title="Remove from History"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => onRemove(item)}
              />
            )}
            <Action
              title="Clear All History"
              icon={Icon.ExclamationMark}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.RemoveAll}
              onAction={onClearAll}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
});
