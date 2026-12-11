import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { backUpSite } from "../actions";
import { can, type Account } from "../accounts";
import type { Backup, Site } from "../api/types";
import { fetchBackupsPage } from "../data";
import { describeError, showErrorToast } from "../errors";
import { Shortcuts } from "../shortcuts";
import { siteBackupsUrl } from "../urls";

const SCOPE_LABELS: Record<string, string> = {
  full: "Full",
  "database-only": "Database Only",
  differential: "Differential",
};

const ORIGIN_TAGS: Record<string, { value: string; color: Color }> = {
  policy: { value: "Scheduled", color: Color.Blue },
  manual: { value: "Manual", color: Color.Purple },
  pre_update: { value: "Before Update", color: Color.Orange },
};

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function formatBytes(bytes: number | null): string | undefined {
  if (bytes === null || bytes < 0) return undefined;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function accessories(backup: Backup): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  const origin = backup.origin ? ORIGIN_TAGS[backup.origin] : undefined;
  if (origin) items.push({ tag: origin });

  const names = backup.destinations.map((destination) => destination.name);
  if (names.length > 0) {
    items.push({
      icon: Icon.HardDrive,
      text: names.length === 1 ? names[0] : `${names.length} copies`,
      tooltip: `Stored in ${names.join(", ")}`,
    });
  }

  const size = formatBytes(backup.size_bytes);
  if (size) items.push({ text: size });

  items.push({
    date: new Date(backup.created_at),
    tooltip: `Taken on ${dateFormat.format(new Date(backup.created_at))}`,
  });
  return items;
}

/** A site's backups, newest first, loaded one page at a time. */
export default function BackupsList({ account, site }: { account: Account; site: Site }) {
  const { data, isLoading, pagination, error, revalidate } = useCachedPromise(
    // Site ids are UUIDs: the site alone keys the cache, whatever the account.
    (siteId: string) =>
      async ({ cursor }: { cursor?: string | null }) => {
        const page = await fetchBackupsPage(account, siteId, cursor);
        return { data: page.data, hasMore: page.next !== null, cursor: page.next };
      },
    [site.id],
    { onError: (failure) => showErrorToast(failure, account, "Couldn't Load Backups") },
  );

  const failure = error ? describeError(error) : undefined;
  const backupsUrl = siteBackupsUrl(account, site.id);
  const runBackup = can(account, "backups:create") ? (
    <Action
      title="Run Backup"
      icon={Icon.Upload}
      shortcut={Shortcuts.RunBackup}
      onAction={() => backUpSite(account, site, undefined, { onDone: revalidate })}
    />
  ) : null;

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      navigationTitle={`Backups of ${site.name}`}
      searchBarPlaceholder="Filter backups…"
    >
      <List.EmptyView
        icon={failure ? Icon.Warning : Icon.HardDrive}
        title={failure ? failure.title : "No Backups Yet"}
        description={failure ? failure.message : `${site.name} has no backup in ConstellaWP.`}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Open Backups in ConstellaWP" url={backupsUrl} />
            {runBackup}
            <Action
              title="Reload Backups"
              icon={Icon.ArrowClockwise}
              shortcut={Shortcuts.Reload}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
      {data?.map((backup) => {
        const scope = backup.scope ? (SCOPE_LABELS[backup.scope] ?? backup.scope) : "Backup";
        return (
          <List.Item
            key={backup.id}
            icon={{ source: Icon.HardDrive, tintColor: backup.scope === "full" ? Color.Green : Color.SecondaryText }}
            title={dateFormat.format(new Date(backup.created_at))}
            subtitle={scope}
            keywords={[scope, backup.origin ?? "", ...backup.destinations.map((destination) => destination.name)]}
            accessories={accessories(backup)}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Backups in ConstellaWP" url={backupsUrl} />
                {runBackup}
                <Action.CopyToClipboard title="Copy Backup ID" content={backup.id} />
                <Action
                  title="Reload Backups"
                  icon={Icon.ArrowClockwise}
                  shortcut={Shortcuts.Reload}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
