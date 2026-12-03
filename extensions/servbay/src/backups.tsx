import { useCallback, useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  Toast,
  confirmAlert,
  showToast,
  Keyboard,
} from "@raycast/api";
import { isServBayInstalled } from "./lib/servbay";
import {
  BACKUP_CATEGORIES,
  BackupCategory,
  BackupInfo,
  BackupSchedule,
  createBackupViaMcp,
  listBackupsViaMcp,
  restoreBackupViaMcp,
} from "./lib/mcp";
import { ServBayNotInstalledView } from "./components/NotInstalledView";

const CATEGORY_TITLES: Record<BackupCategory, string> = {
  config: "Configuration",
  websites: "Websites",
  ssl: "SSL Certificates",
  mysql: "MySQL Databases",
  mariadb: "MariaDB Databases",
  postgresql: "PostgreSQL Databases",
};

function formatCreatedAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function ServBayBackupsCommandContent() {
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [schedule, setSchedule] = useState<BackupSchedule | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await listBackupsViaMcp();
      setBackups(
        [...res.backups].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
      setSchedule(res.schedule);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to list backups",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const create = async (category: BackupCategory) => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Backing up ${CATEGORY_TITLES[category]}...`,
    });
    try {
      await createBackupViaMcp(category);
      toast.style = Toast.Style.Success;
      toast.title = `${CATEGORY_TITLES[category]} backup created`;
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to create backup";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  const restore = async (backup: BackupInfo) => {
    const confirmed = await confirmAlert({
      title: `Restore ${backup.category} backup?`,
      message: `Current ${backup.category.toLowerCase()} data will be overwritten with the backup from ${formatCreatedAt(backup.createdAt)}.`,
      primaryAction: {
        title: "Restore Backup",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Restoring backup...",
    });
    try {
      await restoreBackupViaMcp(backup.id);
      toast.style = Toast.Style.Success;
      toast.title = "Backup restored";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to restore backup";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  const createActions = (
    <ActionPanel.Section title="Create Backup">
      {BACKUP_CATEGORIES.map((category) => (
        <Action
          key={category}
          title={`Create ${CATEGORY_TITLES[category]} Backup`}
          icon={Icon.Plus}
          onAction={() => create(category)}
        />
      ))}
    </ActionPanel.Section>
  );

  const scheduleText = schedule
    ? schedule.enabled
      ? `Auto backup on (${schedule.cron})`
      : "Auto backup off"
    : undefined;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search backups..."
      actions={<ActionPanel>{createActions}</ActionPanel>}
    >
      <List.EmptyView
        icon={Icon.HardDrive}
        title="No Backups Yet"
        description="Use the action panel (Cmd+K) to back up websites, databases, SSL certificates, or configuration."
        actions={<ActionPanel>{createActions}</ActionPanel>}
      />
      <List.Section title="Backups" subtitle={scheduleText}>
        {backups.map((backup) => (
          <List.Item
            key={backup.id}
            icon={Icon.HardDrive}
            title={backup.category}
            subtitle={formatCreatedAt(backup.createdAt)}
            accessories={[{ tag: { value: backup.size, color: Color.Blue } }]}
            actions={
              <ActionPanel>
                <ActionPanel.Section title={backup.category}>
                  <Action.ShowInFinder
                    title="Show in Finder"
                    path={backup.path}
                  />
                  <Action.CopyToClipboard
                    title="Copy Path"
                    content={backup.path}
                    shortcut={Keyboard.Shortcut.Common.CopyPath}
                  />
                </ActionPanel.Section>
                {createActions}
                <ActionPanel.Section title="Manage">
                  <Action
                    title="Refresh List"
                    icon={Icon.RotateClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={refresh}
                  />
                  <Action
                    title="Restore Backup"
                    icon={Icon.ArrowClockwise}
                    onAction={() => restore(backup)}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

export default function ServBayBackupsCommand() {
  if (!isServBayInstalled()) return <ServBayNotInstalledView />;
  return <ServBayBackupsCommandContent />;
}
