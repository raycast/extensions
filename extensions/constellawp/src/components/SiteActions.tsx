import { Action, ActionPanel, Icon, LaunchType, launchCommand } from "@raycast/api";
import { backUpSite, refreshSiteNow, updateAgentOnSite } from "../actions";
import { can, type Account } from "../accounts";
import type { Site } from "../api/types";
import { Shortcuts } from "../shortcuts";
import { siteDashboardUrl, wpAdminUrl } from "../urls";
import ActivityList from "./ActivityList";
import BackupForm from "./BackupForm";
import BackupsList from "./BackupsList";
import InventoryList from "./InventoryList";
import SiteDetail from "./SiteDetail";
import SiteUpdatesList from "./SiteUpdatesList";
import UpdateConfirmation from "./UpdateConfirmation";
import VulnerabilitiesList from "./VulnerabilitiesList";

interface Props {
  account: Account;
  site: Site;
  /** The whole fleet, for the info page. */
  sites: Site[];
  onReload: () => void;
  /** Shown on the info page itself: no "Show Info" action. */
  inDetail?: boolean;
}

/**
 * Actions of a site (raycast.md § 5.1). An action whose ability the token
 * lacks is not shown. One that is impossible for a passing reason (the site is
 * busy or read-only) stays, and its toast says why.
 */
export default function SiteActions({ account, site, sites, onReload, inDetail = false }: Props) {
  const openInConstellaWP = (
    <Action.OpenInBrowser title="Open in ConstellaWP" icon={Icon.AppWindow} url={siteDashboardUrl(account, site)} />
  );
  const done = { onDone: onReload };

  return (
    <ActionPanel title={site.name}>
      {inDetail ? (
        openInConstellaWP
      ) : (
        <>
          <Action.Push
            title="Show Info"
            icon={Icon.Sidebar}
            target={<SiteDetail account={account} site={site} sites={sites} onReload={onReload} />}
          />
          {openInConstellaWP}
        </>
      )}
      <ActionPanel.Section title="Maintenance">
        {can(account, "backups:create") && (
          <Action
            title="Run Backup"
            icon={Icon.Upload}
            shortcut={Shortcuts.RunBackup}
            onAction={() => backUpSite(account, site, undefined, done)}
          />
        )}
        {can(account, "updates:run") && site.pending_updates.total > 0 && (
          <Action.Push
            title="Update Everything…"
            icon={Icon.ArrowUpCircle}
            shortcut={Shortcuts.UpdateEverything}
            target={<UpdateConfirmation account={account} site={site} selection={{ all: true }} onDone={onReload} />}
          />
        )}
        {can(account, "updates:read") && (
          <Action.Push
            title="View Updates"
            icon={Icon.List}
            shortcut={Shortcuts.ViewUpdates}
            target={<SiteUpdatesList account={account} site={site} onChange={onReload} />}
          />
        )}
        {can(account, "updates:read") && (
          <Action.Push
            title="View Plugins and Themes"
            icon={Icon.Plug}
            shortcut={Shortcuts.ViewPlugins}
            target={<InventoryList account={account} site={site} onChange={onReload} />}
          />
        )}
        {can(account, "backups:read") && (
          <Action.Push
            title="View Backups"
            icon={Icon.HardDrive}
            shortcut={Shortcuts.ViewBackups}
            target={<BackupsList account={account} site={site} />}
          />
        )}
        {can(account, "vulnerabilities:read") && (site.open_vulnerabilities ?? 0) > 0 && (
          <Action.Push
            title="View Vulnerabilities"
            icon={Icon.Bug}
            target={<VulnerabilitiesList account={account} site={site} />}
          />
        )}
        {can(account, "sites:sync") && (
          <Action
            title="Refresh Site"
            icon={Icon.ArrowClockwise}
            shortcut={Shortcuts.RefreshSite}
            onAction={() => refreshSiteNow(account, site, done)}
          />
        )}
        {can(account, "backups:create") && (
          <Action.Push
            title="Run Backup with Description…"
            icon={Icon.Upload}
            target={<BackupForm account={account} site={site} onDone={onReload} />}
          />
        )}
        {can(account, "updates:run") && site.agent_update_available && (
          <Action
            title="Update Agent…"
            icon={Icon.ArrowUpCircle}
            onAction={() => updateAgentOnSite(account, site, done)}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Open">
        <Action.OpenInBrowser title="Open Site" icon={Icon.Globe} url={site.url} shortcut={Shortcuts.OpenSite} />
        <Action.OpenInBrowser
          title="Open WordPress Admin"
          icon={Icon.Gear}
          url={wpAdminUrl(site)}
          shortcut={Shortcuts.OpenAdmin}
        />
        {can(account, "jobs:read") && (
          <Action.Push
            title="View Site Activity"
            icon={Icon.BulletPoints}
            shortcut={Shortcuts.ViewActivity}
            target={<ActivityList account={account} site={site} />}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Copy">
        <Action.CopyToClipboard title="Copy Site URL" content={site.url} shortcut={Shortcuts.CopyUrl} />
        <Action.CopyToClipboard title="Copy Site ID" content={site.id} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={inDetail ? "Reload Site" : "Reload Sites"}
          icon={Icon.ArrowClockwise}
          shortcut={Shortcuts.Reload}
          onAction={onReload}
        />
        {!inDetail && (
          <Action
            title="Manage Accounts"
            icon={Icon.Person}
            onAction={() => launchCommand({ name: "manage-accounts", type: LaunchType.UserInitiated })}
          />
        )}
      </ActionPanel.Section>
    </ActionPanel>
  );
}
