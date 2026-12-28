import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import { listSites } from "./api";

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(listSites, [], {
    keepPreviousData: true,
  });
  const sites = error ? [] : (data ?? []);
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
              icon={getFavicon(site.url, { fallback: Icon.Globe })}
              keywords={[domain, site.key, ...(site.tagline ? site.tagline.split(/\s+/) : [])]}
              accessories={[{ text: `${site.live_listings.toLocaleString()} live`, tooltip: "Live listings" }]}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser title="Open Site" icon={Icon.Globe} url={site.url} />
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
                    icon={Icon.Clipboard}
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
