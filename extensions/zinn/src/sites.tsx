import { Action, ActionPanel, Keyboard, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { siteDashboardUrl, siteUrl } from "./api";
import { accountKey, client, failureText, showFailure, toneColor } from "./ui";

export default function Command() {
  const [search, setSearch] = useState("");
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (_account: string, q: string) => client().listSites(q),
    [accountKey(), search],
    {
      keepPreviousData: true,
      onError: (err) => showFailure("Could not load your sites", err),
    },
  );
  return (
    <List
      isLoading={isLoading}
      throttle
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search Zinn Hosting sites by domain or name"
    >
      <List.EmptyView
        icon={error ? Icon.Warning : undefined}
        title={error ? "Could not load your sites" : search ? "No site matches" : "No sites yet"}
        description={
          error ? failureText(error) : "WordPress, WooCommerce, PHP and static sites on Zinn Hosting show here."
        }
        actions={
          error ? (
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          ) : undefined
        }
      />
      {(error ? [] : (data ?? [])).map((site) => (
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
              <Action.OpenInBrowser title="Open Site" icon={Icon.Globe} url={siteUrl(site)} />
              <Action.OpenInBrowser
                title="Manage in Dashboard"
                icon={Icon.AppWindow}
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
              <Action.CopyToClipboard title="Copy Domain" icon={Icon.Clipboard} content={site.primary_domain} />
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
