import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { listSites } from "./api";

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(listSites, [], {
    keepPreviousData: true,
    onError: (err) => void showFailureToast(err, { title: "Could not load the sites" }),
  });
  const sites = data ?? [];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter launch sites by name, tagline or domain">
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.Globe}
        title={error ? "Could not load the sites" : "No site matches"}
        description={error ? error.message : undefined}
        actions={
          error ? (
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          ) : undefined
        }
      />
      <List.Section title="Launch and Discovery Sites" subtitle={sites.length ? String(sites.length) : undefined}>
        {sites.map((site) => {
          const domain = new URL(site.url).hostname;
          return (
            <List.Item
              key={site.key}
              title={site.name}
              subtitle={site.tagline ?? undefined}
              icon={{ source: `https://www.google.com/s2/favicons?sz=64&domain=${domain}` }}
              keywords={[domain, site.key]}
              accessories={[{ text: `${site.live_listings.toLocaleString()} live`, tooltip: "Live listings" }]}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser title="Open Site" url={site.url} />
                  <Action.OpenInBrowser
                    title="Submit a Product"
                    icon={Icon.Upload}
                    url={site.submit}
                    shortcut={Keyboard.Shortcut.Common.Open}
                  />
                  {site.api_docs ? (
                    <Action.OpenInBrowser title="Open Developer Docs" icon={Icon.Code} url={site.api_docs} />
                  ) : null}
                  <Action.CopyToClipboard
                    title="Copy Site URL"
                    content={site.url}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
