import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ListErrorView } from "./components/error-view";
import { cacheKey } from "./lib/jamf";
import { getConfigurationProfiles, configurationProfileConsoleUrl } from "./lib/api";
import { ConfigProfileDetail } from "./components/config-profile-detail";

export default function SearchConfigurationProfiles() {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (_key: string) => getConfigurationProfiles(),
    [cacheKey("getConfigurationProfiles")],
  );
  const profiles = (data ?? []).filter((p) => p.name);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter configuration profiles by name…">
      {error ? (
        <ListErrorView title="Failed to load profiles" error={error} onRetry={revalidate} />
      ) : !isLoading && profiles.length === 0 ? (
        <List.EmptyView
          icon={Icon.Document}
          title="No configuration profiles"
          description="The API Role may be missing Read macOS Configuration Profiles."
        />
      ) : (
        <List.Section title="Configuration Profiles" subtitle={`${profiles.length}`}>
          {profiles.map((p) => {
            const id = String(p.id ?? "");
            const name = p.name ?? "Untitled Profile";
            return (
              <List.Item
                key={id}
                icon={Icon.Document}
                title={name}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="View Details"
                      icon={Icon.Sidebar}
                      target={<ConfigProfileDetail id={id} name={name} />}
                    />
                    <Action.OpenInBrowser
                      title="Open in Jamf Pro"
                      url={configurationProfileConsoleUrl(id)}
                      icon={Icon.Globe}
                    />
                    <Action.CopyToClipboard title="Copy Profile Name" content={name} icon={Icon.Document} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
