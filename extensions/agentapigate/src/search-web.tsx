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
  const initialQuery = (props.arguments.query ?? "").trim();
  const { apiKey } = getPreferenceValues<Preferences.SearchWeb>();
  const [searchText, setSearchText] = useState(props.arguments.query ?? "");
  const [submittedQuery, setSubmittedQuery] = useState(initialQuery);
  const pendingQuery = searchText.trim();

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (q: string, key: string) =>
      searchLiveWebResults({ query: q, limit: 10, apiKey: key }),
    [submittedQuery, apiKey],
    {
      execute: submittedQuery.length >= 2,
    },
  );

  const results = submittedQuery.length >= 2 ? (data ?? []) : [];
  const hasUnsubmittedQuery =
    pendingQuery.length >= 2 && pendingQuery !== submittedQuery;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={results.length > 0 && !error}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Type query and press Enter to search live Google Web..."
    >
      {hasUnsubmittedQuery ? (
        <List.Section title="Submit Query">
          <List.Item
            key="__submit_paid_search__"
            icon={Icon.MagnifyingGlass}
            title={`Search "${pendingQuery}"`}
            subtitle="Press Enter to run live web search (uses prepaid credits)"
            actions={
              <ActionPanel>
                <Action
                  title="Run Web Search"
                  icon={Icon.MagnifyingGlass}
                  onAction={() => setSubmittedQuery(pendingQuery)}
                />
                <Action
                  title="Open Extension Preferences"
                  icon={Icon.Gear}
                  onAction={openExtensionPreferences}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Unable to Load Results"
          description={error.message}
          actions={
            <ActionPanel>
              {pendingQuery.length >= 2 ? (
                <Action
                  title="Run Web Search"
                  icon={Icon.MagnifyingGlass}
                  onAction={() => {
                    if (pendingQuery !== submittedQuery) {
                      setSubmittedQuery(pendingQuery);
                    } else {
                      revalidate();
                    }
                  }}
                />
              ) : null}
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
      ) : submittedQuery.length < 2 && !hasUnsubmittedQuery ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search the Live Web"
          description="Type at least 2 characters, then press Enter to run a live Google Web search."
          actions={
            <ActionPanel>
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : results.length > 0 ? (
        <List.Section title={`Results for "${submittedQuery}"`}>
          {results.map((item, idx) => {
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
          })}
        </List.Section>
      ) : null}
    </List>
  );
}
