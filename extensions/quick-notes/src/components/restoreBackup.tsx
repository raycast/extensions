import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { format } from "date-fns";
import { useMemo } from "react";
import { useStore } from "../hooks/useStore";
import { DATE_FORMAT } from "../lib/listing";
import { dataPaths } from "../services/config";
import { plural } from "../services/feedback";
import { backupKind, backups, restoreOverNotes } from "../services/recovery";
import { getTintColor } from "../utils/utils";

export default function RestoreBackup() {
  const { pop } = useNavigation();
  // A change to the notes can add a backup, so the list follows the notes
  const { signature } = useStore();
  const found = useMemo(() => backups(), [signature]);

  return (
    <List navigationTitle="Restore Backup" searchBarPlaceholder="Search backups">
      <List.EmptyView
        icon={Icon.Clock}
        title="No Backups Yet"
        description="A backup is saved the first time your notes change on a day"
      />
      {found.map((backup) => (
        <List.Item
          key={backup.name}
          icon={{ source: Icon.Clock, tintColor: getTintColor("sky") }}
          title={format(backup.takenAt, DATE_FORMAT)}
          subtitle={backupKind(backup)}
          accessories={[{ text: plural(backup.noteCount, "note") }]}
          actions={
            <ActionPanel>
              <Action
                title="Restore Backup"
                icon={{ source: Icon.ArrowCounterClockwise, tintColor: getTintColor("green") }}
                onAction={async () => {
                  if (await restoreOverNotes(backup)) {
                    pop();
                  }
                }}
              />
              <Action.Open
                title="Show Data Folder"
                icon={{ source: Icon.Folder, tintColor: getTintColor("turquoise") }}
                target={dataPaths().dir}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
