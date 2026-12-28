import { Action, ActionPanel, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ErrorActions } from "./components/error-actions";
import { PageDetail } from "./components/page-detail";
import { searchWeb } from "./lib/brightdata";

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export default function Command(props: LaunchProps<{ arguments: Arguments.Search }>) {
  const query = props.arguments.query.trim();
  const { data, isLoading, error, revalidate } = useCachedPromise((q: string) => searchWeb(q), [query], {
    failureToastOptions: { title: "Search failed" },
  });
  const results = data?.results;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter results" isShowingDetail={Boolean(results?.length)}>
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Search failed"
          description={error.message}
          actions={
            <ActionPanel>
              <ErrorActions error={error} onRetry={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="No results" description={`Nothing found for "${query}"`} />
      )}
      <List.Section title={data?.note}>
        {results?.map((result) => (
          <List.Item
            key={result.link}
            title={result.title}
            icon={Icon.Globe}
            keywords={[hostOf(result.displayLink?.split(" ")[0] ?? result.link)]}
            detail={
              <List.Item.Detail
                markdown={`### ${result.title}\n\n${result.description || "_No description._"}\n\n${result.displayLink ?? result.link}`}
              />
            }
            actions={
              <ActionPanel>
                {result.displayLink ? null : (
                  <Action.Push
                    title="Read Page"
                    icon={Icon.Document}
                    target={<PageDetail url={result.link} navigationTitle={hostOf(result.link)} />}
                  />
                )}
                <Action.OpenInBrowser url={result.link} />
                <Action.CopyToClipboard title="Copy URL" content={result.link} />
                <Action.CopyToClipboard
                  title="Copy as Markdown Link"
                  content={`[${result.title}](${result.link})`}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
