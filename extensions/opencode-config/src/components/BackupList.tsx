import { Action, ActionPanel, Alert, confirmAlert, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import fs from "node:fs/promises";
import { listBackups, restoreBackup } from "../lib/config-file";
import { contractHome } from "../lib/paths";
import { backupDir, writeOptions } from "../lib/raycast";
import type { Scope } from "../lib/scope";
import { LoadErrorList } from "./LoadErrorList";

const MAX_PREVIEW = 20_000;

async function loadBackups(filePath: string) {
  const backups = (await listBackups(filePath, backupDir)).slice(0, 50);
  return Promise.all(backups.map(async (backup) => ({ ...backup, content: await fs.readFile(backup.path, "utf8") })));
}

function formatSize(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

export function BackupList({ scope, onDidChange }: { scope: Scope; onDidChange?: () => void }) {
  const { pop } = useNavigation();
  const { data, isLoading, error, revalidate } = usePromise(loadBackups, [scope.path]);

  async function restore(backupPath: string, label: string) {
    const confirmed = await confirmAlert({
      title: "Restore this backup?",
      message: `${contractHome(scope.path)} will be replaced with the version from ${label}. The current content is backed up first.`,
      primaryAction: { title: "Restore", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await restoreBackup(backupPath, scope.path, writeOptions());
      await showToast({ style: Toast.Style.Success, title: "Backup restored" });
      onDidChange?.();
      pop();
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Couldn't restore backup", message: String(error) });
    }
  }

  if (error && !data) {
    return <LoadErrorList error={error} title="Couldn't Read Backups" onRetry={revalidate} />;
  }

  return (
    <List isLoading={isLoading} isShowingDetail navigationTitle={`Backups of ${contractHome(scope.path)}`}>
      <List.EmptyView
        icon={Icon.ArrowCounterClockwise}
        title="No Backups Yet"
        description="A backup is saved automatically every time this extension changes the file."
      />
      {data?.map((backup) => {
        const label = backup.createdAt.toLocaleString();
        const preview =
          backup.content.length > MAX_PREVIEW ? backup.content.slice(0, MAX_PREVIEW) + "\n…" : backup.content;
        return (
          <List.Item
            key={backup.path}
            icon={Icon.Clock}
            title={label}
            subtitle={formatSize(backup.size)}
            detail={<List.Item.Detail markdown={"```jsonc\n" + preview + "\n```"} />}
            actions={
              <ActionPanel>
                <Action
                  title="Restore Backup"
                  icon={Icon.ArrowCounterClockwise}
                  style={Action.Style.Destructive}
                  onAction={() => restore(backup.path, label)}
                />
                {/* A whole config file can hold API keys: keep it out of clipboard history. */}
                <Action.CopyToClipboard title="Copy Content" content={backup.content} concealed />
                <Action.ShowInFinder path={backup.path} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
