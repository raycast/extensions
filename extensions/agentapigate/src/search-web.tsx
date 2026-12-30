import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  LaunchProps,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { searchLiveWebResults } from "./lib/api";

export default function SearchWebCommand(
  props: LaunchProps<{ arguments: Arguments.SearchWeb }>,
) {
  const { apiKey } = getPreferenceValues<Preferences.SearchWeb>();
  const [query, setQuery] = useState(props.arguments.query ?? "");
  const trimmedQuery = query.trim();

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (q: string, key: string) =>
      searchLiveWebResults({ query: q, limit: 10, apiKey: key }),
    [trimmedQuery, apiKey],
    {
      execute: trimmedQuery.length >= 2,
    },
  );

  const results = trimmedQuery.length >= 2 ? (data ?? []) : [];

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={results.length > 0}
      filtering={false}
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      searchBarPlaceholder="Search live Google Web results via AgentAPIGate..."
    >
      {error && results.length === 0 ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Unable to Load Results"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.RotateClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : trimmedQuery.length < 2 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search the Live Web"
          description="Type at least 2 characters to search live Google Web results."
        />
      ) : (
        results.map((item, idx) => {
          const snippet = item.snippet ?? item.description ?? "";
          const detailMd = `### ${item.title}\n\n${snippet}\n\n---\n[${item.url}](${item.url})`;
          return (
            <List.Item
              key={`${item.url}-${idx}`}
              icon={Icon.MagnifyingGlass}
              title={item.title}
              detail={<List.Item.Detail markdown={detailMd} />}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser
                    title="Open Result"
                    icon={Icon.Globe}
                    url={item.url}
                  />
                  <Action.CopyToClipboard
                    title="Copy URL"
                    icon={Icon.Link}
                    content={item.url}
                  />
                  <Action.CopyToClipboard
                    title="Copy Title & Snippet"
                    icon={Icon.Clipboard}
                    content={`${item.title}\n${snippet}\n${item.url}`}
                  />
                  <Action
                    title="Open Extension Preferences"
                    icon={Icon.Gear}
                    onAction={openExtensionPreferences}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
