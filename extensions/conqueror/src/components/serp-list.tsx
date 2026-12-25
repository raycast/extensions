import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import { getSerp } from "../lib/api";
import { ErrorEmptyView } from "../lib/views";

export function SerpList(props: { projectId: string; keyword: string }) {
  const { data: items = [], isLoading, error } = useCachedPromise(getSerp, [props.projectId, props.keyword]);
  const results = items.filter((item) => item.url);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter Google results"
      navigationTitle={`Google results for "${props.keyword}"`}
    >
      {error ? (
        <ErrorEmptyView error={error} />
      ) : (
        results.map((item, index) => (
          <List.Item
            key={`${item.url}-${index}`}
            icon={item.url ? getFavicon(item.url, { fallback: Icon.Globe }) : Icon.Globe}
            title={item.title ?? item.url ?? ""}
            subtitle={item.domain ?? undefined}
            accessories={[{ text: item.rank !== null ? `#${item.rank}` : undefined, tooltip: "Position" }]}
            actions={
              <ActionPanel>
                {item.url && <Action.OpenInBrowser url={item.url} />}
                {item.url && <Action.CopyToClipboard title="Copy URL" content={item.url} />}
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
