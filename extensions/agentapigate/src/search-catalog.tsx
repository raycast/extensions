import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { fetchCatalogEndpoints, tryBuildSafeCurlSnippet } from "./lib/api";

export default function SearchCatalogCommand() {
  const { apiKey } = getPreferenceValues<Preferences.SearchCatalog>();
  const [searchText, setSearchText] = useState("");
  const [category, setCategory] = useState("all");

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (query: string, pack: string, key: string) => {
      const endpoints = await fetchCatalogEndpoints({
        query,
        category: pack,
        apiKey: key,
      });
      return endpoints.slice(0, 60);
    },
    [searchText, category, apiKey],
  );

  const items = data ?? [];

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search real-time web data APIs (e.g. youtube transcript, sec filings, jobs)..."
      throttle
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by Pack"
          value={category}
          onChange={setCategory}
        >
          <List.Dropdown.Item title="All Packs" value="all" />
          <List.Dropdown.Item title="Web Search & SEO" value="search" />
          <List.Dropdown.Item title="Jobs & ATS" value="jobs" />
          <List.Dropdown.Item title="Social & Video" value="social" />
          <List.Dropdown.Item title="B2B & LinkedIn" value="b2b" />
          <List.Dropdown.Item
            title="SEC & Prediction Markets"
            value="finance"
          />
          <List.Dropdown.Item title="Commerce" value="commerce" />
          <List.Dropdown.Item title="Maps & Local" value="local" />
          <List.Dropdown.Item title="Security & Intel" value="intel" />
        </List.Dropdown>
      }
    >
      {error ? (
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
      ) : (
        items.map((item) => {
          const curlSnippet = tryBuildSafeCurlSnippet(item);
          return (
            <List.Item
              key={item.id}
              icon={Icon.Globe}
              title={item.title}
              subtitle={item.id}
              accessories={[
                { text: `$${item.price_usd.toFixed(4)}/call` },
                ...(item.p50_latency_ms
                  ? [{ text: `${item.p50_latency_ms}ms` }]
                  : []),
              ]}
              actions={
                <ActionPanel>
                  {curlSnippet !== null ? (
                    <Action.CopyToClipboard
                      title="Copy Curl Command"
                      icon={Icon.Terminal}
                      content={curlSnippet}
                    />
                  ) : null}
                  <Action.CopyToClipboard
                    title="Copy Endpoint ID"
                    icon={Icon.Clipboard}
                    content={item.id}
                  />
                  <Action.OpenInBrowser
                    title="Open API Docs"
                    icon={Icon.Globe}
                    url="https://agentapigate.ai/apis"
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
