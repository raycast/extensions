import { Action, ActionPanel, getPreferenceValues, Icon, Image, Keyboard, List } from "@raycast/api";
import { useSQL } from "@raycast/utils";
import { join } from "path";
import { useMemo, useState } from "react";
import { openInApplication } from "./actions";
import { CHROMIUM_BROWSERS, detectBrowser, getUserDataDirectory } from "./chromium";
import { useLocalFavicons } from "./hooks/useLocalFavicons";
import { HistoryRow, suggest, Suggestion } from "./rank";
import { CHROMIUM_HISTORY_QUERY, ignoringLock } from "./sql";

const DEFAULT_SEARCH_ENGINE = "https://www.google.com/search?q={{query}}";

const ACCESS_HINT =
  process.platform === "darwin" ? "If yours is installed, allow Full Disk Access for Raycast in System Settings. " : "";

const supportedBrowserNames = CHROMIUM_BROWSERS.filter((browser) => getUserDataDirectory(browser)).map(
  ({ names }) => names[0],
);

const detected = detectBrowser();
const historyDatabase = detected ? ignoringLock(join(detected.profile, "History")) : "";

const originOf = (url: string) => URL.parse(url)?.origin ?? "";

function getIcon({ kind, url }: Suggestion, favicons: Record<string, string | undefined>): Image.ImageLike {
  if (kind === "search") return Icon.MagnifyingGlass;
  if (kind === "url") return Icon.Link;
  const favicon = favicons[originOf(url)];
  return favicon ? { source: favicon, fallback: Icon.Globe } : Icon.Globe;
}

export default function Command() {
  const { searchEngine } = getPreferenceValues<Preferences.OpenSite>();
  const [searchText, setSearchText] = useState("");
  // Read once per launch: filtering in memory is faster than a query on every key press.
  const { data, isLoading, error, revalidate, permissionView } = useSQL<HistoryRow>(
    historyDatabase,
    CHROMIUM_HISTORY_QUERY,
    {
      execute: !!detected,
    },
  );

  const suggestions = useMemo(
    () => suggest(searchText, data ?? [], searchEngine || DEFAULT_SEARCH_ENGINE),
    [searchText, data, searchEngine],
  );
  const historyOrigins = suggestions.filter(({ kind }) => kind === "history").map(({ url }) => originOf(url));
  const favicons = useLocalFavicons(detected?.profile, [...new Set(historyOrigins)].filter(Boolean));

  if (permissionView) return permissionView;

  return (
    <List
      filtering={false}
      onSearchTextChange={setSearchText}
      isLoading={isLoading}
      searchBarPlaceholder="Site or search query"
    >
      {!detected && (
        <List.EmptyView
          title="No Chromium browser history found"
          description={`${ACCESS_HINT}Supported: ${supportedBrowserNames.join(", ")}`}
        />
      )}
      {/* Keyed by position: the selection stays on the best guess when history loads above the search item. */}
      {suggestions.map((suggestion, index) => (
        <List.Item
          key={index}
          icon={getIcon(suggestion, favicons)}
          title={suggestion.title}
          subtitle={suggestion.subtitle}
          actions={
            <ActionPanel>
              <Action
                title={`Open in ${detected?.browser.names[0] ?? "Browser"}`}
                icon={Icon.Globe}
                onAction={() => openInApplication(detected?.browser.names ?? [], suggestion.url)}
              />
              <Action.CopyToClipboard
                title="Copy URL"
                icon={Icon.Clipboard}
                content={suggestion.url}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel>
          }
        />
      ))}
      {/* Last, so that Enter still opens the typed address or search. */}
      {error && (
        <List.Item
          icon={Icon.Warning}
          title="Cannot read browser history"
          subtitle={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action.CopyToClipboard title="Copy Error" icon={Icon.Clipboard} content={error.message} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
