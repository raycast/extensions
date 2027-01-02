import { Action, ActionPanel, getPreferenceValues, Icon, Image, Keyboard, List, open } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { join } from "path";
import { useMemo, useState } from "react";
import { openInApplication } from "./actions";
import { CHROMIUM_BROWSERS, detectBrowser, getUserDataDirectory } from "./chromium";
import { useLocalFavicons } from "./hooks/useLocalFavicons";
import { HistoryRow, prepareHistory, suggest, Suggestion } from "./rank";
import { queryInPlace } from "./database";
import { CHROMIUM_HISTORY_QUERY } from "./sql";

const DEFAULT_SEARCH_ENGINE = "https://www.google.com/search?q={{query}}";

const ACCESS_HINT =
  process.platform === "darwin" ? "If yours is installed, allow Full Disk Access for Raycast in System Settings. " : "";

const supportedBrowserNames = CHROMIUM_BROWSERS.filter((browser) => getUserDataDirectory(browser)).map(
  ({ names }) => names[0],
);

const detected = detectBrowser();

const originOf = (url: string) => URL.parse(url)?.origin ?? "";

const loadHistory = async (profile: string) =>
  prepareHistory(await queryInPlace<HistoryRow>(join(profile, "History"), CHROMIUM_HISTORY_QUERY));

function getIcon({ kind, url }: Suggestion, favicons: Record<string, string | undefined>): Image.ImageLike {
  if (kind === "search") return Icon.MagnifyingGlass;
  if (kind === "url") return Icon.Link;
  const favicon = favicons[originOf(url)];
  return favicon ? { source: favicon, fallback: Icon.Globe } : Icon.Globe;
}

function OpenAccessSettingsAction() {
  if (process.platform !== "darwin") return null;
  const settings = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";
  return <Action title="Open Full Disk Access Settings" icon={Icon.Gear} onAction={() => open(settings)} />;
}

export default function Command() {
  const { searchEngine } = getPreferenceValues<Preferences.OpenSite>();
  const [searchText, setSearchText] = useState("");
  // Read once per launch: searching in memory is faster than a query on every key press.
  const { data, isLoading, error, revalidate } = usePromise(loadHistory, [detected?.profile ?? ""], {
    execute: !!detected,
  });

  const suggestions = useMemo(
    () => suggest(searchText, data ?? [], searchEngine || DEFAULT_SEARCH_ENGINE),
    [searchText, data, searchEngine],
  );
  const historyOrigins = suggestions.filter(({ kind }) => kind === "history").map(({ url }) => originOf(url));
  const favicons = useLocalFavicons(detected?.profile, [...new Set(historyOrigins)].filter(Boolean));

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
          actions={
            <ActionPanel>
              <OpenAccessSettingsAction />
            </ActionPanel>
          }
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
              <OpenAccessSettingsAction />
              <Action.CopyToClipboard title="Copy Error" icon={Icon.Clipboard} content={error.message} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
