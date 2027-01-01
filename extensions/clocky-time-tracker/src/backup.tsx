import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  environment,
  Form,
  Icon,
  List,
  open,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { useState } from "react";
import { readBackup, restoreBackup, snapshot, writeBackup } from "./backup-data";
import { formatDelta } from "./utils";

async function recoveryFolder() {
  const folder = join(environment.supportPath, "Recovery");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  return folder;
}

export default function Command() {
  return (
    <List searchBarPlaceholder="Search backup and recovery actions">
      <List.Item
        title="Create Backup"
        icon={Icon.Download}
        subtitle="Save a local JSON file"
        actions={
          <ActionPanel>
            <Action.Push title="Choose Folder" target={<BackupForm restore={false} />} />
          </ActionPanel>
        }
      />
      <List.Item
        title="Restore Backup"
        icon={Icon.Upload}
        subtitle="Validate and preview a file before replacing data"
        actions={
          <ActionPanel>
            <Action.Push title="Choose Backup" target={<BackupForm restore />} />
          </ActionPanel>
        }
      />
      <List.Item
        title="Recovery Copies"
        icon={Icon.Folder}
        subtitle="Local copies made before a restore"
        actions={
          <ActionPanel>
            <Action title="Open Recovery Folder" onAction={async () => open(await recoveryFolder())} />
          </ActionPanel>
        }
      />
    </List>
  );
}

function BackupForm({ restore }: { restore: boolean }) {
  const { pop } = useNavigation();
  const [busy, setBusy] = useState(false);
  const submit = async ({ paths }: { paths: string[] }) => {
    if (busy) return;
    if (!paths?.length) {
      await showToast(Toast.Style.Failure, restore ? "Select a backup file" : "Choose a destination folder");
      return;
    }
    setBusy(true);
    try {
      if (restore) {
        const data = await readBackup(paths[0]);
        const { sessions, calendar, account } = data;
        const confirmed = await confirmAlert({
          title: "Replace your Clocky data?",
          message: [
            `Backup from ${new Date(data.createdAt).toLocaleString()}`,
            `${sessions.length} sessions · ${Object.keys(calendar.leave).length} day overrides · ${calendar.plans.length} schedules`,
            account
              ? `Overtime from ${account.start} · Opening ${formatDelta(account.openingMs)} · ${account.adjustments.length} adjustments`
              : "No overtime account in this backup.",
            "All local records will be replaced. Clocky saves a recovery copy first. Raycast preferences stay unchanged.",
          ].join("\n"),
          primaryAction: { title: "Replace Data", style: Alert.ActionStyle.Destructive },
        });
        if (!confirmed) return;
        await restoreBackup(data, await recoveryFolder());
        await showToast(Toast.Style.Success, "Backup restored", "Your previous data is in Recovery Copies.");
      } else {
        const file = await writeBackup(paths[0], await snapshot());
        await showToast(Toast.Style.Success, "Backup saved", file);
        await showInFinder(file).catch(() => undefined);
      }
      pop();
    } catch (error) {
      await showFailureToast(error, { title: restore ? "Restore failed" : "Backup failed" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={restore ? "Review Backup" : "Save Backup"} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="paths"
        title={restore ? "Backup File" : "Destination"}
        canChooseDirectories={!restore}
        canChooseFiles={restore}
        allowMultipleSelection={false}
      />
      <Form.Description
        text={
          restore
            ? "Choose a Clocky JSON file. Clock out before restoring. You can review the contents before replacing local records."
            : "Includes sessions, breaks, day types, schedule history and overtime. An active session ends at the backup time in the file only. The file is unencrypted. Keep it in a private folder."
        }
      />
    </Form>
  );
}
