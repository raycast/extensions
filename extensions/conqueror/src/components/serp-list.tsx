import { Action, ActionPanel, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getSerp } from "../lib/api";
import { ErrorEmptyView } from "../lib/views";

export function SerpList(props: { projectId: string; keyword: string }) {
  const { data: items = [], isLoading, error } = useCachedPromise(getSerp, [props.projectId, props.keyword]);
  const results = items.filter((item) => item.url);

  return (
    <List isLoading={isLoading} navigationTitle={`Google results for "${props.keyword}"`}>
      {error ? (
        <ErrorEmptyView error={error} />
      ) : (
        results.map((item, index) => (
          <List.Item
            key={`${item.url}-${index}`}
            icon={{ source: `https://www.google.com/s2/favicons?domain=${item.domain ?? ""}&sz=64` }}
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
