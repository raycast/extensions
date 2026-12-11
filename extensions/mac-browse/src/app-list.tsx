import { Action, ActionPanel, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { AppItem } from "./app-item";
import { ErrorView } from "./error-view";
import { AppsResponse, HEADERS, absolute } from "./api";

/** The apps of one Mac Browse page (alternatives, a guide, a Best list), in the site's order: Featured and paid first. */
export function AppList({ url, title, empty }: { url: string; title: string; empty?: string }) {
  const { data, isLoading, error, revalidate } = useFetch<AppsResponse>(url, { headers: HEADERS });
  const page = data?.href ? absolute(data.href) : undefined;

  return (
    <List isLoading={isLoading} navigationTitle={title} searchBarPlaceholder={`Filter ${title}…`}>
      {error ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          title={empty ?? "No apps here yet"}
          actions={
            page ? (
              <ActionPanel>
                <Action.OpenInBrowser title="Open on Mac Browse" url={page} />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
      {data?.items.map((app) => (
        <AppItem key={app.id} app={app} pageUrl={page} />
      ))}
    </List>
  );
}
