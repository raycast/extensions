import { Action, ActionPanel, getPreferenceValues, Icon, List, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { AGENTAPIGATE_BASE_URL, CatalogEndpointItem, fetchCatalogEndpoints } from "./lib/api";

export default function SearchCatalogCommand() {
  const { apiKey } = getPreferenceValues<Preferences.SearchCatalog>();
  const [searchText, setSearchText] = useState("");
  const [category, setCategory] = useState("all");
  const [items, setItems] = useState<CatalogEndpointItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    fetchCatalogEndpoints({ query: searchText, category, apiKey })
      .then((endpoints) => {
        if (!cancelled) {
          setItems(endpoints.slice(0, 60));
        }
      })
      .catch((error) => {
        if (!cancelled) {
          showToast({
            style: Toast.Style.Failure,
            title: "Failed to load catalog",
            message: error instanceof Error ? error.message : String(error),
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [searchText, category, apiKey]);

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search 300+ Real-Time Web Data APIs (e.g. youtube transcript, sec filings, crunchbase)..."
      throttle
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Pack" value={category} onChange={setCategory}>
          <List.Dropdown.Item title="All Packs" value="all" />
          <List.Dropdown.Item title="Web Search & SEO" value="search" />
          <List.Dropdown.Item title="X / Twitter" value="x" />
          <List.Dropdown.Item title="Social & Video" value="social" />
          <List.Dropdown.Item title="B2B & Jobs" value="b2b" />
          <List.Dropdown.Item title="SEC & Prediction Markets" value="finance" />
          <List.Dropdown.Item title="Commerce" value="commerce" />
          <List.Dropdown.Item title="Maps & Local" value="local" />
          <List.Dropdown.Item title="Security & Intel" value="intel" />
        </List.Dropdown>
      }
    >
      {items.map((item) => {
        const curlSnippet = `curl -s "${AGENTAPIGATE_BASE_URL}${item.route_path}?format=compact" \\\n  -H "Authorization: Bearer $AGENTAPIGATE_API_KEY" \\\n  -H "X-Client-Source: raycast"`;
        return (
          <List.Item
            key={item.id}
            icon={Icon.Globe}
            title={item.title}
            subtitle={item.id}
            accessories={[
              { text: `$${item.price_usd.toFixed(4)}/call` },
              ...(item.p50_latency_ms ? [{ text: `${item.p50_latency_ms}ms` }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy cURL Command" content={curlSnippet} />
                <Action.CopyToClipboard title="Copy Endpoint ID" content={item.id} />
                <Action.OpenInBrowser title="Open API Docs" url="https://agentapigate.ai/apis" />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
