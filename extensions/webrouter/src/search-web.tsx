import { Action, ActionPanel, Icon, Keyboard, LaunchProps, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { PageDetail } from "./page-detail";
import { search, SearchResult } from "./webrouter";

const RESULT_COUNT = 10;

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function ResultItem({ result }: { result: SearchResult }) {
  const markdown = [`## ${result.title || result.url}`, result.description ?? "", `[${result.url}](${result.url})`]
    .filter(Boolean)
    .join("\n\n");
  return (
    <List.Item
      title={result.title || result.url}
      icon={Icon.Globe}
      accessories={[{ text: hostname(result.url) }]}
      detail={<List.Item.Detail markdown={markdown} />}
      actions={
        <ActionPanel>
          <Action.Push title="Read Page" icon={Icon.Document} target={<PageDetail url={result.url} pushed />} />
          <Action.OpenInBrowser url={result.url} />
          <Action.CopyToClipboard title="Copy URL" content={result.url} />
          <Action.CopyToClipboard
            title="Copy as Markdown Link"
            content={`[${result.title || result.url}](${result.url})`}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.SearchWeb }>) {
  const [query, setQuery] = useState(props.arguments.query ?? "");
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    async (text: string) => (text.trim() ? search(text.trim(), RESULT_COUNT, abortable.current?.signal) : undefined),
    [query],
    {
      abortable,
      failureToastOptions: { title: "Search failed" },
    },
  );

  const results = data?.results ?? [];
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={results.length > 0}
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      searchBarPlaceholder="Search the web"
    >
      {error && !isLoading ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Search failed"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : query.trim() ? (
        <List.Section title="Results" subtitle={data ? `via ${data.provider}` : undefined}>
          {results.map((result) => (
            <ResultItem key={result.url} result={result} />
          ))}
        </List.Section>
      ) : (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="Type to search the web" description="No API key needed." />
      )}
    </List>
  );
}
