import { Color, Detail } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { can, type Account } from "../accounts";
import type { Inventory, InventoryItem, Site } from "../api/types";
import { fetchInventory, fetchSite } from "../data";
import { describeError } from "../errors";
import {
  ENVIRONMENT_LABELS,
  backupAge,
  formatDateTime,
  plural,
  siteState,
  timeAgo,
  updatesBreakdown,
  updatesLabel,
  vulnerabilitiesLabel,
} from "../site-status";
import { displayDomain, wpAdminUrl } from "../urls";
import { sortInventory } from "./InventoryList";
import SiteActions from "./SiteActions";

interface Props {
  account: Account;
  site: Site;
  /** The whole fleet, to name the main site and the other environments. */
  sites: Site[];
  onReload: () => void;
}

function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+\-.!|>])/g, "\\$1");
}

/** A table cell: no pipe or line break may leak out of it. */
function cell(text: string): string {
  return escapeMarkdown(text).replace(/\n/g, " ");
}

function inventoryTable(kind: "Plugin" | "Theme", items: InventoryItem[]): string[] {
  if (items.length === 0) return [];
  const lines = [`## ${kind}s (${items.length})`, "", `| ${kind} | Version | |`, "|---|---|---|"];
  for (const item of sortInventory(items)) {
    const notes = [
      item.active ? undefined : "Inactive",
      item.has_update ? `**Update to ${cell(item.available_version ?? "a new version")}**` : undefined,
    ].filter(Boolean);
    lines.push(`| ${cell(item.name ?? item.slug)} | ${cell(item.version ?? "?")} | ${notes.join(" · ")} |`);
  }
  lines.push("");
  return lines;
}

function inventorySection(account: Account, inventory: Inventory | undefined, error: Error | undefined): string[] {
  const heading = ["## Plugins and Themes", ""];
  if (!can(account, "updates:read")) {
    return [
      ...heading,
      'This API token can\'t read plugins and themes. Create a token with the "Read only" or "Read and maintenance" access under Settings > API tokens, then replace this one.',
    ];
  }
  if (error) return [...heading, describeError(error).message];
  if (!inventory) return [...heading, "Loading…"];
  if (inventory.plugins.length === 0 && inventory.themes.length === 0) {
    return [...heading, "ConstellaWP hasn't listed them yet. Refresh the site to ask it."];
  }
  const checked = inventory.last_inventory_at ? [`_Checked ${timeAgo(inventory.last_inventory_at)}._`, ""] : [];
  return [...inventoryTable("Plugin", inventory.plugins), ...inventoryTable("Theme", inventory.themes), ...checked];
}

function markdown(account: Account, site: Site, inventory: Inventory | undefined, error: Error | undefined): string {
  const state = siteState(site);
  const lines = [
    `# ${escapeMarkdown(site.name)}`,
    "",
    `${escapeMarkdown(state.detail)} · [${escapeMarkdown(displayDomain(site))}](${site.url})`,
    "",
  ];

  if (site.busy) lines.push("**Busy:** an update, a backup or a restore is running.", "");
  if (site.read_only) lines.push("**Read-only:** beyond what your plan covers, nothing new runs on it.", "");

  const updates = updatesLabel(site.pending_updates);
  lines.push(
    updates ? `**Updates:** ${updates} (${updatesBreakdown(site.pending_updates)})` : "**Updates:** up to date",
  );
  const vulnerabilities = vulnerabilitiesLabel(site.open_vulnerabilities);
  if (vulnerabilities) lines.push("", `**Vulnerabilities:** ${vulnerabilities} open`);
  lines.push("", `**Last full backup:** ${backupAge(site.last_full_backup_at)}`, "");

  lines.push(...inventorySection(account, inventory, error));
  return lines.join("\n");
}

/** The info page of a site: what ConstellaWP knows about it, plugins and themes included. */
export default function SiteDetail({ account, site: initial, sites, onReload }: Props) {
  // The list's copy, until an action on this page asks for a fresh one.
  const [site, setSite] = useState(initial);

  const {
    data: inventory,
    error,
    isLoading,
    revalidate: revalidateInventory,
  } = useCachedPromise((siteId: string) => fetchInventory(account, siteId), [site.id], {
    execute: can(account, "updates:read"),
  });

  const reload = () => {
    onReload();
    fetchSite(account, site.id)
      .then(setSite)
      .catch(() => undefined);
    revalidateInventory();
  };

  const state = siteState(site);
  const environment = site.environment ? ENVIRONMENT_LABELS[site.environment] : undefined;
  const mainSite = site.main_site_id ? sites.find((candidate) => candidate.id === site.main_site_id) : undefined;
  const environments = sites.filter((candidate) => candidate.main_site_id === site.id);
  const updates = updatesLabel(site.pending_updates);
  const vulnerabilities = vulnerabilitiesLabel(site.open_vulnerabilities);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={site.name}
      markdown={markdown(account, site, inventory, error)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={state.label} color={state.color} />
            {site.busy && <Detail.Metadata.TagList.Item text="Busy" color={Color.Blue} />}
            {site.read_only && <Detail.Metadata.TagList.Item text="Read-Only" color={Color.SecondaryText} />}
          </Detail.Metadata.TagList>
          {site.last_seen_at && <Detail.Metadata.Label title="Last Heard From" text={timeAgo(site.last_seen_at)} />}
          <Detail.Metadata.TagList title="Updates">
            <Detail.Metadata.TagList.Item text={updates ?? "Up to date"} color={updates ? Color.Orange : Color.Green} />
          </Detail.Metadata.TagList>
          {site.open_vulnerabilities !== null && (
            <Detail.Metadata.TagList title="Vulnerabilities">
              <Detail.Metadata.TagList.Item
                text={vulnerabilities ?? "None known"}
                color={vulnerabilities ? Color.Red : Color.Green}
              />
            </Detail.Metadata.TagList>
          )}
          <Detail.Metadata.Link title="Site" text={displayDomain(site)} target={site.url} />
          <Detail.Metadata.Link title="WordPress Admin" text="wp-admin" target={wpAdminUrl(site)} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="WordPress" text={site.wp_version ?? "Unknown"} />
          <Detail.Metadata.Label title="PHP" text={site.php_version ?? "Unknown"} />
          <Detail.Metadata.Label
            title="Agent"
            text={`${site.agent_version ?? "Unknown"}${site.agent_update_available ? " (update available)" : ""}`}
          />
          {site.is_multisite && <Detail.Metadata.Label title="Multisite" text="Yes" />}
          {environment && (
            <Detail.Metadata.TagList title="Environment">
              <Detail.Metadata.TagList.Item text={environment.value} color={environment.color} />
            </Detail.Metadata.TagList>
          )}
          {site.main_site_id && (
            <Detail.Metadata.Label title="Environment Of" text={mainSite?.name ?? "Another site"} />
          )}
          {environments.length > 0 && (
            <Detail.Metadata.Label
              title="Other Environments"
              text={environments.map((candidate) => candidate.name).join(", ")}
            />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Client" text={site.client?.name ?? "None"} />
          {site.tags.length > 0 && (
            <Detail.Metadata.TagList title="Tags">
              {site.tags.map((tag) => (
                <Detail.Metadata.TagList.Item key={tag.id} text={tag.name} color={tag.color ?? Color.SecondaryText} />
              ))}
            </Detail.Metadata.TagList>
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Backups" text={plural(site.backups_count, "backup", "backups")} />
          <Detail.Metadata.Label
            title="Last Backup"
            text={site.last_backup_at ? formatDateTime(site.last_backup_at) : "None yet"}
          />
          <Detail.Metadata.Label
            title="Last Full Backup"
            text={site.last_full_backup_at ? formatDateTime(site.last_full_backup_at) : "None yet"}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Account" text={account.name} />
          <Detail.Metadata.Label title="Site ID" text={site.id} />
        </Detail.Metadata>
      }
      actions={<SiteActions account={account} site={site} sites={sites} onReload={reload} inDetail />}
    />
  );
}
