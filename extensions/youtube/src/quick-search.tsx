import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  closeMainWindow,
  confirmAlert,
  Alert,
  open,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { setTimeout as delay } from "node:timers/promises";
import { Suggestion, openSearch, readHistory, removeHistory, searchUrl, suggestions } from "./lib/browser-search";

export default function QuickSearch(props: LaunchProps<{ arguments: Arguments.QuickSearch }>) {
  const [text, setText] = useState(props.arguments.query?.trim() || props.fallbackText || "");
  const query = text.trim();
  const { data: history = [], revalidate } = usePromise(readHistory);
  const { showSuggestions } = getPreferenceValues<Preferences.QuickSearch>();
  const abortable = useRef<AbortController | null>(null);
  const { data: response, isLoading } = usePromise(
    async (query: string) => {
      const signal = abortable.current?.signal;
      if (!query || !signal) return;
      try {
        await delay(180, undefined, { signal });
        return { query, items: await suggestions(query, signal) };
      } catch {
        // The typed search and history remain available when autocomplete is offline.
        return { query, items: [] };
      }
    },
    [query],
    { abortable, execute: showSuggestions },
  );

  async function forget(item?: string) {
    if (
      !(await confirmAlert({
        title: item ? "Remove from Search History?" : "Clear Search History?",
        message: item ?? "Remove all YouTube browser searches saved by this extension.",
        primaryAction: { title: item ? "Remove" : "Clear", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    try {
      await removeHistory(item);
      await revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Could not update search history" });
    }
  }

  function result({ text, url }: Suggestion, source: "query" | "history" | "suggestion") {
    const target = url ?? searchUrl(text);
    return (
      <List.Item
        key={source + target}
        title={text}
        subtitle={url ? new URL(url).hostname : undefined}
        icon={url ? Icon.Globe : source === "history" ? Icon.Clock : Icon.MagnifyingGlass}
        actions={
          <ActionPanel>
            <Action
              title={url ? "Open in Browser" : "Search YouTube"}
              icon={Icon.Globe}
              onAction={async () => {
                try {
                  if (url) await open(url);
                  else await openSearch(text);
                  await closeMainWindow({ clearRootSearch: true });
                } catch (error) {
                  await showFailureToast(error, { title: "Could not open YouTube result" });
                }
              }}
            />
            <Action.CopyToClipboard title="Copy URL" content={target} shortcut={Keyboard.Shortcut.Common.Copy} />
            <Action.CopyToClipboard
              title="Copy Text"
              content={text}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "c" },
                Windows: { modifiers: ["ctrl", "shift"], key: "c" },
              }}
            />
            <Action
              title="Use as Search Text"
              icon={Icon.ArrowLeft}
              onAction={() => setText(text)}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "e" }, Windows: { modifiers: ["ctrl"], key: "e" } }}
            />
            {source === "history" && (
              <ActionPanel.Section>
                <Action
                  title="Remove from History"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => forget(text)}
                />
                <Action
                  title="Clear Search History"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => forget()}
                />
              </ActionPanel.Section>
            )}
          </ActionPanel>
        }
      />
    );
  }

  const matches = history.filter((item) => item.toLowerCase().includes(query.toLowerCase()));
  const items = showSuggestions && response && response.query === query ? response.items : [];
  return (
    <List
      isLoading={showSuggestions && isLoading}
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Search YouTube in your browser"
    >
      {query.length > 0 && result({ text: query }, "query")}
      <List.Section title="Search History">{matches.map((text) => result({ text }, "history"))}</List.Section>
      <List.Section title="Suggestions">
        {items.filter((item) => item.url || !matches.includes(item.text)).map((item) => result(item, "suggestion"))}
      </List.Section>
      <List.EmptyView title="Type to search YouTube" icon={Icon.MagnifyingGlass} />
    </List>
  );
}
