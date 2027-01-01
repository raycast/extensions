import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { refreshSiteNow, type UpdateSelection } from "../actions";
import { can, type Account } from "../accounts";
import type { PendingItem, Site, SiteUpdates } from "../api/types";
import { fetchSiteUpdates } from "../data";
import { describeError, showErrorToast } from "../errors";
import { Shortcuts } from "../shortcuts";
import { plural, timeAgo } from "../site-status";
import { siteUpdatesUrl } from "../urls";
import ExtensionSitesList from "./ExtensionSitesList";
import UpdateConfirmation, { pendingLine, pendingLines } from "./UpdateConfirmation";

type SiteLike = Pick<Site, "id" | "name"> & Partial<Pick<Site, "url" | "read_only">>;

interface Props {
  account: Account;
  site: SiteLike;
  /** Reload the list that opened this one, after an update. */
  onChange?: () => void;
}

interface Row {
  key: string;
  title: string;
  subtitle?: string;
  icon: Icon;
  item?: PendingItem;
  kind: "core" | "plugin" | "theme" | "translations";
  selection: UpdateSelection;
  line: string;
}

export function updateRows(updates: SiteUpdates): Row[] {
  const rows: Row[] = [];
  if (updates.core?.available) {
    const versions = [updates.core.installed, updates.core.available].filter(Boolean).join(" → ");
    rows.push({
      key: "core",
      title: "WordPress",
      subtitle: versions,
      icon: Icon.Globe,
      kind: "core",
      selection: { core: true },
      line: `WordPress ${versions}`,
    });
  }
  for (const [kind, items] of [
    ["plugin", updates.plugins],
    ["theme", updates.themes],
  ] as const) {
    for (const item of items) {
      rows.push({
        key: `${kind}-${item.file ?? item.slug}`,
        title: item.name ?? item.slug,
        subtitle: [item.installed, item.available].filter(Boolean).join(" → "),
        icon: kind === "plugin" ? Icon.Plug : Icon.Brush,
        item,
        kind,
        selection:
          kind === "plugin"
            ? { plugins: [{ slug: item.slug, ...(item.file ? { file: item.file } : {}) }] }
            : { themes: [{ slug: item.slug }] },
        line: pendingLine(item),
      });
    }
  }
  if (updates.translations > 0) {
    rows.push({
      key: "translations",
      title: "Translations",
      subtitle: plural(updates.translations, "language pack", "language packs"),
      icon: Icon.SpeechBubble,
      kind: "translations",
      selection: { translations: true },
      line: plural(updates.translations, "translation", "translations"),
    });
  }
  return rows;
}

function rowAccessories(row: Row, updates: SiteUpdates): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (row.kind === "core" && updates.core?.managed_by_host) {
    accessories.push({ tag: { value: "Managed by Host", color: Color.SecondaryText } });
  }
  if (row.item?.blocked_by) accessories.push({ tag: { value: row.item.blocked_by, color: Color.Orange } });
  if (row.item && !row.item.active) accessories.push({ tag: { value: "Inactive", color: Color.SecondaryText } });
  return accessories;
}

/** Rows of a site's pending updates, with their actions. Shared with View Pending Updates. */
export function UpdateRows({
  account,
  site,
  updates,
  onChange,
  reload,
}: {
  account: Account;
  site: SiteLike;
  updates: SiteUpdates;
  onChange?: () => void;
  reload: () => void;
}) {
  const mayRun = can(account, "updates:run");
  const afterUpdate = () => {
    reload();
    onChange?.();
  };

  return (
    <>
      {updateRows(updates).map((row) => (
        <List.Item
          key={row.key}
          icon={row.icon}
          title={row.title}
          subtitle={row.subtitle}
          keywords={[site.name, row.item?.slug ?? row.kind]}
          accessories={rowAccessories(row, updates)}
          actions={
            <ActionPanel title={row.title}>
              {mayRun && (
                <Action.Push
                  title={`Update ${row.kind === "translations" ? "Translations" : row.title}…`}
                  icon={Icon.ArrowUpCircle}
                  target={
                    <UpdateConfirmation
                      account={account}
                      site={site}
                      selection={row.selection}
                      items={[row.line]}
                      updates={updates}
                      onDone={afterUpdate}
                    />
                  }
                />
              )}
              {mayRun && (
                <Action.Push
                  title="Update Everything…"
                  icon={Icon.ArrowUpCircle}
                  shortcut={Shortcuts.UpdateEverything}
                  target={
                    <UpdateConfirmation
                      account={account}
                      site={site}
                      selection={{ all: true }}
                      items={pendingLines(updates)}
                      updates={updates}
                      onDone={afterUpdate}
                    />
                  }
                />
              )}
              <Action.OpenInBrowser
                title="Open Updates in ConstellaWP"
                icon={Icon.AppWindow}
                url={siteUpdatesUrl(account, site.id)}
              />
              {row.item && (row.kind === "plugin" || row.kind === "theme") && (
                <Action.Push
                  title={`Show Sites with This ${row.kind === "plugin" ? "Plugin" : "Theme"}`}
                  icon={Icon.MagnifyingGlass}
                  shortcut={Shortcuts.OtherSites}
                  target={
                    <ExtensionSitesList
                      account={account}
                      extension={row.kind === "plugin" ? { plugin: row.item.slug } : { theme: row.item.slug }}
                      name={row.title}
                    />
                  }
                />
              )}
              <ActionPanel.Section>
                {can(account, "sites:sync") && (
                  <Action
                    title="Refresh Site"
                    icon={Icon.ArrowClockwise}
                    shortcut={Shortcuts.RefreshSite}
                    onAction={() => refreshSiteNow(account, site, { onDone: afterUpdate })}
                  />
                )}
                <Action
                  title="Reload Updates"
                  icon={Icon.ArrowClockwise}
                  shortcut={Shortcuts.Reload}
                  onAction={reload}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </>
  );
}

/** What waits to be updated on one site, item by item. */
export default function SiteUpdatesList({ account, site, onChange }: Props) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (siteId: string) => fetchSiteUpdates(account, siteId),
    [site.id],
    { onError: (failure) => showErrorToast(failure, account, "Couldn't Load Updates") },
  );

  const failure = error ? describeError(error) : undefined;
  const checked = data?.last_inventory_at ? `Checked ${timeAgo(data.last_inventory_at)}.` : "";

  return (
    <List isLoading={isLoading} navigationTitle={`Updates of ${site.name}`} searchBarPlaceholder="Filter updates…">
      <List.EmptyView
        icon={failure ? Icon.Warning : Icon.CheckCircle}
        title={failure ? failure.title : "Up to Date"}
        description={failure ? failure.message : `Nothing waits to be updated on ${site.name}. ${checked}`.trim()}
        actions={
          <ActionPanel>
            {can(account, "sites:sync") && (
              <Action
                title="Refresh Site"
                icon={Icon.ArrowClockwise}
                shortcut={Shortcuts.RefreshSite}
                onAction={() => refreshSiteNow(account, site, { onDone: revalidate })}
              />
            )}
            <Action
              title="Reload Updates"
              icon={Icon.ArrowClockwise}
              shortcut={Shortcuts.Reload}
              onAction={revalidate}
            />
            <Action.OpenInBrowser
              title="Open Updates in ConstellaWP"
              icon={Icon.AppWindow}
              url={siteUpdatesUrl(account, site.id)}
            />
          </ActionPanel>
        }
      />
      {data && data.total > 0 && (
        <List.Section
          title={data.updates_unavailable ? `Can't update now: ${data.updates_unavailable}` : "Pending Updates"}
          subtitle={checked}
        >
          <UpdateRows account={account} site={site} updates={data} onChange={onChange} reload={revalidate} />
        </List.Section>
      )}
    </List>
  );
}
