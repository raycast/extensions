import { Action, ActionPanel, Icon, Keyboard, type LaunchProps, List } from "@raycast/api";
import { getFavicon, usePromise } from "@raycast/utils";
import { getClient } from "./lib/automatio";
import { ErrorActions } from "./lib/error-actions";
import { PageView } from "./lib/page-view";

export default function Command({ arguments: args, fallbackText }: LaunchProps<{ arguments: Arguments.SearchWeb }>) {
  const query = (args.query || fallbackText || "").trim();
  const { data, error, isLoading, revalidate } = usePromise(
    (words: string) => getClient().searchWeb({ query: words }),
    [query],
    { execute: query.length > 0, failureToastOptions: { title: "Could not search the web" } },
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter results">
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Search the Web"
          description={error.message}
          actions={<ErrorActions error={error} onRetry={revalidate} />}
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={isLoading ? "Searching" : "No Results Found"}
          description={query || "Type a search query after the command name."}
        />
      )}
      <List.Section title={query}>
        {data?.map((result, index) => (
          <List.Item
            key={`${index}-${result.url}`}
            title={result.title || result.url}
            subtitle={result.description}
            icon={getFavicon(result.url)}
            keywords={result.description?.split(/\s+/)}
            accessories={[{ text: result.date }, { text: new URL(result.url).hostname.replace(/^www\./, "") }]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser url={result.url} />
                <Action.Push
                  title="Read Page"
                  icon={Icon.Book}
                  target={<PageView url={result.url} navigationTitle="Web Page" />}
                />
                <Action.CopyToClipboard
                  title="Copy Link"
                  content={result.url}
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
