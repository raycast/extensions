import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { format } from "date-fns";
import { useMemo } from "react";
import { DATE_FORMAT } from "../lib/listing";
import { dataPaths } from "../services/config";
import { plural } from "../services/feedback";
import { backups, recoverFromBackup, startWithNoNotes } from "../services/recovery";
import type { BackupInfo } from "../storage/store";
import { getTintColor } from "../utils/utils";

const describe = (backup: BackupInfo): string =>
  `${format(backup.takenAt, DATE_FORMAT)} · ${plural(backup.noteCount, "note")}`;

/** Shown instead of a command's own screen while the notes file cannot be read. */
export default function Recovery({ reason }: { reason?: string }) {
  const found = useMemo(() => backups(), [reason]);
  const [latest, ...older] = found;

  const markdown = [
    "# Quick Notes can't read your notes",
    `The file that holds your notes is still there, but it can't be read because ${reason ?? "something is wrong with it"}. ` +
      "Nothing has been deleted, and nothing is saved until this is sorted out.",
    latest
      ? `The latest backup is from **${describe(latest)}**. Restoring it keeps the unreadable file next to it under another name.`
      : "There is no backup to restore yet.",
    "Open the data folder to look at the files yourself, or start again with an empty list (the unreadable file is kept, not deleted).",
  ].join("\n\n");

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          {latest && (
            <Action
              title="Restore Latest Backup"
              icon={{ source: Icon.ArrowCounterClockwise, tintColor: getTintColor("green") }}
              onAction={() => recoverFromBackup(latest)}
            />
          )}
          {older.length > 0 && (
            <ActionPanel.Submenu
              title="Restore Another Backup"
              icon={{ source: Icon.Clock, tintColor: getTintColor("sky") }}
            >
              {older.map((backup) => (
                <Action key={backup.name} title={describe(backup)} onAction={() => recoverFromBackup(backup)} />
              ))}
            </ActionPanel.Submenu>
          )}
          <Action.Open
            title="Show Data Folder"
            icon={{ source: Icon.Folder, tintColor: getTintColor("turquoise") }}
            target={dataPaths().dir}
          />
          <Action
            title="Start with No Notes"
            icon={{ source: Icon.Trash, tintColor: getTintColor("red") }}
            style={Action.Style.Destructive}
            onAction={startWithNoNotes}
          />
        </ActionPanel>
      }
    />
  );
}
