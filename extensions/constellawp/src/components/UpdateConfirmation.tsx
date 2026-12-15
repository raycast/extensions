import { Action, ActionPanel, Detail, Icon, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";
import type { Account } from "../accounts";
import { updateSite, type UpdateSelection } from "../actions";
import type { PendingItem, Site, SiteUpdates } from "../api/types";
import { fetchSiteUpdates } from "../data";
import { describeError, showErrorToast } from "../errors";
import { backupAge, isFreshBackup, plural } from "../site-status";
import { displayDomain, siteUpdatesUrl, storageUrl } from "../urls";

type SiteLike = Pick<Site, "id" | "name"> & Partial<Pick<Site, "url" | "read_only">>;

interface Props {
  account: Account;
  site: SiteLike;
  selection: UpdateSelection;
  /** What the selection covers, one line each. Omitted for "everything": read from the site's updates. */
  items?: string[];
  /** The site's pending updates, when the caller already has them. */
  updates?: SiteUpdates;
  onDone?: () => void;
}

const SECONDARY_KEY = process.platform === "win32" ? "Ctrl+Enter" : "⌘↵";
const PRIMARY_KEY = process.platform === "win32" ? "Enter" : "↵";

/** "Nordic Forms 4.2.1 → 4.3.0 (inactive)" */
export function pendingLine(item: PendingItem): string {
  const versions = [item.installed, item.available].filter(Boolean).join(" → ");
  const notes = [item.active ? undefined : "inactive", item.blocked_by ? `blocked: ${item.blocked_by}` : undefined];
  const note = notes.filter(Boolean).join(", ");
  return `${item.name ?? item.slug} ${versions}${note ? ` (${note})` : ""}`.trim();
}

/** Every line of a site's pending updates. */
export function pendingLines(updates: SiteUpdates): string[] {
  const lines: string[] = [];
  if (updates.core?.available) {
    lines.push(
      `WordPress ${[updates.core.installed, updates.core.available].filter(Boolean).join(" → ")}${
        updates.core.managed_by_host ? " (managed by the host)" : ""
      }`,
    );
  }
  lines.push(...updates.plugins.map(pendingLine), ...updates.themes.map(pendingLine));
  if (updates.translations > 0) lines.push(plural(updates.translations, "translation", "translations"));
  return lines;
}

function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+\-.!|>])/g, "\\$1");
}

/**
 * Asks before any update, and always asks about the backup: the API requires
 * the choice and never decides it. When the last full backup is under an hour
 * old, updating without a new one comes first (↵); otherwise backing up first
 * does. Escape goes back without doing anything.
 */
export default function UpdateConfirmation({ account, site, selection, items, updates: known, onDone }: Props) {
  const { pop } = useNavigation();
  const {
    data: loaded,
    isLoading,
    error,
  } = usePromise((siteId: string) => fetchSiteUpdates(account, siteId), [site.id], {
    execute: known === undefined,
    onError: (failure) => showErrorToast(failure, account, "Couldn't Load Updates"),
  });
  const updates = known ?? loaded;
  const where = site.url ? displayDomain({ url: site.url }) : site.name;

  if (!updates) {
    const failure = error ? describeError(error) : undefined;
    return (
      <Detail
        isLoading={isLoading}
        navigationTitle="Confirm Updates"
        markdown={failure ? `# ${failure.title}\n\n${failure.message}` : ""}
      />
    );
  }

  const lines = items ?? pendingLines(updates);
  const count = selection.all ? updates.total : lines.length;
  const what = selection.all
    ? plural(count, "item", "items")
    : lines.length === 1
      ? lines[0]
      : plural(count, "item", "items");

  const go = (backupFirst: boolean) => {
    pop();
    void updateSite(account, site, selection, backupFirst, { onDone });
  };

  const withBackup = (
    <Action
      key="with"
      title="Update with Backup"
      icon={Icon.Upload}
      style={Action.Style.Destructive}
      onAction={() => go(true)}
    />
  );
  const withoutBackup = (
    <Action
      key="without"
      title="Update Without Backup"
      icon={Icon.ArrowUpCircle}
      style={Action.Style.Destructive}
      onAction={() => go(false)}
    />
  );

  const fresh = isFreshBackup(updates.last_full_backup_at);
  const blocked = updates.updates_unavailable ?? (site.read_only ? "This site is read-only on your plan." : null);

  let choice: string;
  let actions: ReactElement[];
  if (blocked) {
    choice = `**Updates can't run now:** ${blocked}`;
    actions = [];
  } else if (!updates.backup_possible) {
    choice = `No backup can be taken: no storage is configured. Press ${PRIMARY_KEY} to update without a backup.`;
    actions = [withoutBackup];
  } else if (fresh) {
    choice = `Press ${PRIMARY_KEY} to update without a new backup, or ${SECONDARY_KEY} to back up first.`;
    actions = [withoutBackup, withBackup];
  } else {
    choice = `Press ${PRIMARY_KEY} to back up first, then update, or ${SECONDARY_KEY} to update without a backup.`;
    actions = [withBackup, withoutBackup];
  }

  const markdown = [
    `# Update ${escapeMarkdown(what)} on ${escapeMarkdown(where)}?`,
    "",
    `**Last full backup:** ${backupAge(updates.last_full_backup_at)}`,
    "",
    choice,
    "",
    "---",
    "",
    ...lines.map((line) => `- ${escapeMarkdown(line)}`),
  ].join("\n");

  return (
    <Detail
      navigationTitle="Confirm Updates"
      markdown={markdown}
      actions={
        <ActionPanel title={site.name}>
          {actions}
          {!updates.backup_possible && (
            <Action.OpenInBrowser title="Open Storage Settings" icon={Icon.HardDrive} url={storageUrl(account)} />
          )}
          <Action.OpenInBrowser
            title="Open Updates in ConstellaWP"
            icon={Icon.AppWindow}
            url={siteUpdatesUrl(account, site.id)}
          />
        </ActionPanel>
      }
    />
  );
}
