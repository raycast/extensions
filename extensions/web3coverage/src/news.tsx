import { Action, ActionPanel, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { callTool, tag } from "./api";
import { ErrorEmpty } from "./error-view";

type News = { items: { headline: string; outlet: string; published_utc: string; summary_url: string }[] };

export default function Command() {
  const [query, setQuery] = useState("");
  const { data, isLoading, error, revalidate } = usePromise(
    (q: string) => callTool<News>("get_crypto_news", q ? { limit: 30, query: q.slice(0, 60) } : { limit: 30 }),
    [query],
  );
  return (
    <List
      isLoading={isLoading}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search by coin or keyword, e.g. ETF"
    >
      {error && !data ? <ErrorEmpty error={error} retry={revalidate} /> : null}
      {(data?.items || []).map((n) => (
        <List.Item
          key={n.summary_url}
          title={n.headline}
          accessories={[{ text: n.outlet }, { date: new Date(n.published_utc) }]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Read Summary" url={tag(n.summary_url, "news")} />
              <Action.CopyToClipboard title="Copy Headline" content={n.headline} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
