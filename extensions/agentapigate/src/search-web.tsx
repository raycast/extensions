import { Action, ActionPanel, getPreferenceValues, Icon, LaunchProps, List, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { searchLiveWebResults, WebSearchResultItem } from "./lib/api";

export default function SearchWebCommand(props: LaunchProps<{ arguments: Arguments.SearchWeb }>) {
  const { apiKey } = getPreferenceValues<Preferences.SearchWeb>();
  const [query, setQuery] = useState(props.arguments.query ?? "");
  const [results, setResults] = useState<WebSearchResultItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    searchLiveWebResults({ query: trimmed, limit: 10, apiKey })
      .then((items) => {
        if (!cancelled) {
          setResults(items);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          showToast({
            style: Toast.Style.Failure,
            title: "Web search failed",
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
  }, [query, apiKey]);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      searchBarPlaceholder="Search live Google Web results via AgentAPIGate..."
    >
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
                <Action.OpenInBrowser title="Open Result" url={item.url} />
                <Action.CopyToClipboard title="Copy URL" content={item.url} />
                <Action.CopyToClipboard title="Copy Title & Snippet" content={`${item.title}\n${snippet}\n${item.url}`} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
