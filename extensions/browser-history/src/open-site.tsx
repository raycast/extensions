import { Action, ActionPanel, getPreferenceValues, Icon, Image, Keyboard, List } from "@raycast/api";
import { useSQL } from "@raycast/utils";
import { join } from "path";
import { useState } from "react";
import { openInApplication } from "./actions";
import { CHROMIUM_BROWSERS, detectBrowser, getUserDataDirectory } from "./chromium";
import { useLocalFavicons } from "./hooks/useLocalFavicons";
import { HistoryRow, suggest, Suggestion } from "./rank";
import { escapeLike } from "./util";

const DEFAULT_SEARCH_ENGINE = "https://www.google.com/search?q={{query}}";

const detected = detectBrowser();

function candidatesQuery(searchText: string): string {
  const conditions = searchText
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeLike)
    .map((term) => `AND (url LIKE '%${term}%' ESCAPE '\\' OR title LIKE '%${term}%' ESCAPE '\\')`);
  // Chromium counts microseconds since 1601, which overflows JavaScript numbers.
  return `SELECT url, title, visit_count, typed_count, last_visit_time / 1000 - 11644473600000 AS last_visit_ms
    FROM urls WHERE hidden = 0 ${conditions.join(" ")} ORDER BY visit_count DESC LIMIT 500;`;
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

function getIcon({ kind, url }: Suggestion, favicons: Record<string, string>): Image.ImageLike {
  if (kind === "search") return Icon.MagnifyingGlass;
  if (kind === "url") return Icon.Link;
  const favicon = favicons[originOf(url)];
  return favicon ? { source: favicon, fallback: Icon.Globe } : Icon.Globe;
}

export default function Command() {
  const { searchEngine } = getPreferenceValues<Preferences.OpenSite>();
  const [searchText, setSearchText] = useState("");
  const database = detected ? join(detected.profile, "History") : "";
  const { data, isLoading, error, revalidate, permissionView } = useSQL<HistoryRow>(
    database,
    candidatesQuery(searchText),
    { execute: !!detected },
  );

  const suggestions = suggest(searchText, data ?? [], searchEngine || DEFAULT_SEARCH_ENGINE);
  const historyOrigins = suggestions.filter(({ kind }) => kind === "history").map(({ url }) => originOf(url));
  const favicons = useLocalFavicons(detected?.profile, [...new Set(historyOrigins)].filter(Boolean));

  if (permissionView) return permissionView;

  return (
    <List
      filtering={false}
      onSearchTextChange={setSearchText}
      isLoading={!!detected && isLoading}
      searchBarPlaceholder="Site or search query"
      throttle
    >
      {!detected && (
        <List.EmptyView
          title="No Chromium browser history found"
          description={CHROMIUM_BROWSERS.filter((browser) => getUserDataDirectory(browser))
            .map(({ names }) => names[0])
            .join(", ")}
        />
      )}
      {/* A list item stays visible above the address and search items, an EmptyView would not. */}
      {error && (
        <List.Item
          icon={Icon.Warning}
          title="Cannot read browser history"
          subtitle={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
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
                content={suggestion.url}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
