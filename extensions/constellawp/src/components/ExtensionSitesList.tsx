import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type { Account } from "../accounts";
import { fetchExtensionSites } from "../data";
import { describeError, showErrorToast } from "../errors";
import { Shortcuts } from "../shortcuts";
import { displayDomain, siteDashboardUrl, siteUpdatesUrl } from "../urls";

interface Props {
  account: Account;
  extension: { plugin: string } | { theme: string };
  /** The plugin or theme's name, for the title. */
  name: string;
}

/** Every site where a plugin or theme is installed, and whether it is up to date. */
export default function ExtensionSitesList({ account, extension, name }: Props) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    // The account is part of the key: two accounts can share a plugin slug.
    (accountId: string, query: Props["extension"]) => fetchExtensionSites(account, query),
    [account.id, extension],
    { onError: (failure) => showErrorToast(failure, account, "Couldn't Load Sites") },
  );

  const failure = error ? describeError(error) : undefined;
  const outdated = data?.filter((row) => row.has_update).length ?? 0;
  const reload = (
    <Action title="Reload Sites" icon={Icon.ArrowClockwise} shortcut={Shortcuts.Reload} onAction={revalidate} />
  );

  return (
    <List isLoading={isLoading} navigationTitle={`Sites with ${name}`} searchBarPlaceholder="Filter sites…">
      <List.EmptyView
        icon={failure ? Icon.Warning : Icon.Plug}
        title={failure ? failure.title : "Not Installed Anywhere"}
        description={failure ? failure.message : `No site has ${name}.`}
        actions={<ActionPanel>{reload}</ActionPanel>}
      />
      <List.Section title={name} subtitle={data ? `${data.length} sites, ${outdated} to update` : undefined}>
        {data?.map((row) => (
          <List.Item
            key={row.site.id}
            icon={
              row.has_update
                ? { source: Icon.ArrowUpCircle, tintColor: Color.Orange }
                : { source: Icon.CheckCircle, tintColor: Color.Green }
            }
            title={row.site.name}
            subtitle={displayDomain(row.site)}
            accessories={[
              ...(row.active ? [] : [{ tag: { value: "Inactive", color: Color.SecondaryText } }]),
              {
                text: row.has_update
                  ? `${row.installed ?? "?"} → ${row.available ?? "?"}`
                  : (row.installed ?? undefined),
                tooltip: row.has_update ? "Update available" : "Up to date",
              },
            ]}
            actions={
              <ActionPanel title={row.site.name}>
                <Action.OpenInBrowser
                  title="Open Updates in ConstellaWP"
                  icon={Icon.AppWindow}
                  url={siteUpdatesUrl(account, row.site.id)}
                />
                <Action.OpenInBrowser
                  title="Open Site in ConstellaWP"
                  icon={Icon.AppWindow}
                  url={siteDashboardUrl(account, row.site)}
                />
                <Action.OpenInBrowser title="Open Site" icon={Icon.Globe} url={row.site.url} />
                <ActionPanel.Section>{reload}</ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
