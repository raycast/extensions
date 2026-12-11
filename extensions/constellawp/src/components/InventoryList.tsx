import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { refreshSiteNow } from "../actions";
import { can, type Account } from "../accounts";
import type { InventoryItem, Site } from "../api/types";
import { fetchInventory } from "../data";
import { describeError, showErrorToast } from "../errors";
import { Shortcuts } from "../shortcuts";
import { timeAgo } from "../site-status";
import { siteUpdatesUrl } from "../urls";
import ExtensionSitesList from "./ExtensionSitesList";
import UpdateConfirmation from "./UpdateConfirmation";

type SiteLike = Pick<Site, "id" | "name"> & Partial<Pick<Site, "url" | "read_only">>;

interface Props {
  account: Account;
  site: SiteLike;
  onChange?: () => void;
}

/** Active ones first, then by name. */
export function sortInventory(items: InventoryItem[]): InventoryItem[] {
  return [...items].sort(
    (a, b) => Number(b.active) - Number(a.active) || (a.name ?? a.slug).localeCompare(b.name ?? b.slug),
  );
}

function accessories(item: InventoryItem): List.Item.Accessory[] {
  const list: List.Item.Accessory[] = [];
  if (!item.active) list.push({ tag: { value: "Inactive", color: Color.SecondaryText } });
  if (item.has_update) {
    list.push({
      tag: { value: item.available_version ? `Update to ${item.available_version}` : "Update", color: Color.Orange },
    });
  }
  return list;
}

/** Every plugin and theme installed on a site. */
export default function InventoryList({ account, site, onChange }: Props) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (siteId: string) => fetchInventory(account, siteId),
    [site.id],
    { onError: (failure) => showErrorToast(failure, account, "Couldn't Load Plugins and Themes") },
  );

  const failure = error ? describeError(error) : undefined;
  const checked = data?.last_inventory_at ? `Checked ${timeAgo(data.last_inventory_at)}` : undefined;
  const afterChange = () => {
    revalidate();
    onChange?.();
  };

  const section = (kind: "plugin" | "theme", items: InventoryItem[]) => (
    <List.Section
      title={kind === "plugin" ? "Plugins" : "Themes"}
      subtitle={`${items.length}${items.some((item) => item.has_update) ? `, ${items.filter((item) => item.has_update).length} to update` : ""}`}
    >
      {sortInventory(items).map((item) => {
        const name = item.name ?? item.slug;
        return (
          <List.Item
            key={`${kind}-${item.file ?? item.slug}`}
            icon={{
              source: kind === "plugin" ? Icon.Plug : Icon.Brush,
              tintColor: item.active ? Color.PrimaryText : Color.SecondaryText,
            }}
            title={name}
            subtitle={item.version ?? undefined}
            keywords={[item.slug]}
            accessories={accessories(item)}
            actions={
              <ActionPanel title={name}>
                {item.has_update && can(account, "updates:run") && (
                  <Action.Push
                    title={`Update ${name}…`}
                    icon={Icon.ArrowUpCircle}
                    target={
                      <UpdateConfirmation
                        account={account}
                        site={site}
                        selection={
                          kind === "plugin"
                            ? { plugins: [{ slug: item.slug, ...(item.file ? { file: item.file } : {}) }] }
                            : { themes: [{ slug: item.slug }] }
                        }
                        items={[
                          `${name} ${[item.version, item.available_version].filter(Boolean).join(" → ")}${item.active ? "" : " (inactive)"}`,
                        ]}
                        onDone={afterChange}
                      />
                    }
                  />
                )}
                <Action.Push
                  title={`Show Sites with This ${kind === "plugin" ? "Plugin" : "Theme"}`}
                  icon={Icon.MagnifyingGlass}
                  shortcut={Shortcuts.OtherSites}
                  target={
                    <ExtensionSitesList
                      account={account}
                      extension={kind === "plugin" ? { plugin: item.slug } : { theme: item.slug }}
                      name={name}
                    />
                  }
                />
                <Action.OpenInBrowser
                  title="Open Updates in ConstellaWP"
                  icon={Icon.AppWindow}
                  url={siteUpdatesUrl(account, site.id)}
                />
                <Action.CopyToClipboard title="Copy Slug" content={item.slug} />
                <ActionPanel.Section>
                  {can(account, "sites:sync") && (
                    <Action
                      title="Refresh Site"
                      icon={Icon.ArrowClockwise}
                      shortcut={Shortcuts.RefreshSite}
                      onAction={() => refreshSiteNow(account, site, { onDone: afterChange })}
                    />
                  )}
                  <Action
                    title="Reload List"
                    icon={Icon.ArrowClockwise}
                    shortcut={Shortcuts.Reload}
                    onAction={revalidate}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List.Section>
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Plugins and Themes of ${site.name}`}
      searchBarPlaceholder={
        checked ? `Filter plugins and themes… (${checked.toLowerCase()})` : "Filter plugins and themes…"
      }
    >
      <List.EmptyView
        icon={failure ? Icon.Warning : Icon.Plug}
        title={failure ? failure.title : "No Inventory Yet"}
        description={
          failure ? failure.message : `ConstellaWP hasn't listed the plugins and themes of ${site.name} yet.`
        }
        actions={
          <ActionPanel>
            {can(account, "sites:sync") && (
              <Action
                title="Refresh Site"
                icon={Icon.ArrowClockwise}
                onAction={() => refreshSiteNow(account, site, { onDone: afterChange })}
              />
            )}
            <Action title="Reload List" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
      {data && data.plugins.length > 0 && section("plugin", data.plugins)}
      {data && data.themes.length > 0 && section("theme", data.themes)}
    </List>
  );
}
