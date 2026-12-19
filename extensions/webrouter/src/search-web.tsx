import { Action, ActionPanel, Icon, Keyboard, LaunchProps, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { PageDetail } from "./page-detail";
import { parseDomains, search, SearchResult } from "./webrouter";

const RESULT_COUNT = 10;

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function ResultItem({ result, onClearDomain }: { result: SearchResult; onClearDomain?: () => void }) {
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
          {onClearDomain ? (
            <Action title="Clear Domain Filter" icon={Icon.XMarkCircle} onAction={onClearDomain} />
          ) : null}
        </ActionPanel>
      }
    />
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.SearchWeb }>) {
  const [query, setQuery] = useState(props.arguments.query ?? "");
  const [domainInput, setDomainInput] = useState(props.arguments.domain ?? "");
  const domains = parseDomains(domainInput);
  const domainFilter = domains.join(", ");
  const clearDomain = domains.length > 0 ? () => setDomainInput("") : undefined;

  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    async (text: string, activeDomain: string) =>
      text.trim()
        ? search(text.trim(), RESULT_COUNT, { domain: activeDomain, signal: abortable.current?.signal })
        : undefined,
    [query, domainFilter],
    {
      abortable,
      failureToastOptions: { title: "Search failed" },
    },
  );

  const results = data?.results ?? [];
  const sectionSubtitle = [data ? `via ${data.provider}` : undefined, domainFilter || undefined]
    .filter(Boolean)
    .join(" · ");

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={results.length > 0}
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      searchBarPlaceholder={domainFilter ? `Search ${domainFilter}` : "Search the web"}
    >
      {error && !isLoading ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Search failed"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {clearDomain ? (
                <Action title="Clear Domain Filter" icon={Icon.XMarkCircle} onAction={clearDomain} />
              ) : null}
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : query.trim() ? (
        !isLoading && results.length === 0 ? (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="No results found"
            description={domainFilter ? `No results found on ${domainFilter}.` : "Try a different search query."}
            actions={
              <ActionPanel>
                {clearDomain ? (
                  <Action title="Clear Domain Filter" icon={Icon.XMarkCircle} onAction={clearDomain} />
                ) : null}
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        ) : (
          <List.Section title="Results" subtitle={sectionSubtitle || undefined}>
            {results.map((result) => (
              <ResultItem key={result.url} result={result} onClearDomain={clearDomain} />
            ))}
          </List.Section>
        )
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Type to search the web"
          description={domainFilter ? `Filtering results to ${domainFilter}.` : "No API key needed."}
          actions={
            clearDomain ? (
              <ActionPanel>
                <Action title="Clear Domain Filter" icon={Icon.XMarkCircle} onAction={clearDomain} />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
    </List>
  );
}
