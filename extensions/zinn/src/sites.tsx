import { Action, ActionPanel, Keyboard, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { siteDashboardUrl, siteUrl } from "./api";
import { client, showFailure, toneColor } from "./ui";

export default function Command() {
  const [search, setSearch] = useState("");
  const { data, isLoading, revalidate } = useCachedPromise((q: string) => client().listSites(q), [search], {
    keepPreviousData: true,
    onError: (err) => showFailure("Could not load your sites", err),
  });
  return (
    <List
      isLoading={isLoading}
      throttle
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search Zinn Hosting sites by domain or name"
    >
      <List.EmptyView
        title={search ? "No site matches" : "No sites yet"}
        description="WordPress, WooCommerce, PHP and static sites on Zinn Hosting show here."
      />
      {(data ?? []).map((site) => (
        <List.Item
          key={site.id}
          title={site.primary_domain}
          subtitle={site.name && site.name !== site.primary_domain ? site.name : undefined}
          accessories={[
            ...(site.stack_type ? [{ text: site.stack_type }] : []),
            { tag: { value: site.status, color: toneColor(site.status) } },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Site" url={siteUrl(site)} />
              <Action.OpenInBrowser
                title="Manage in Dashboard"
                url={siteDashboardUrl(site)}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              {/wordpress|woocommerce/i.test(site.stack_type ?? "") ? (
                <Action.OpenInBrowser
                  title="Open WordPress Admin"
                  icon={Icon.Gear}
                  url={`${siteUrl(site)}/wp-admin/`}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "w" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "w" },
                  }}
                />
              ) : null}
              <Action.CopyToClipboard title="Copy Domain" content={site.primary_domain} />
              <Action
                title="Reload"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
