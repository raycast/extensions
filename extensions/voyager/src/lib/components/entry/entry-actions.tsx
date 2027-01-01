import { planRowActions } from "$lib/voyager/browse";
import { SharedActionPanel } from "../shared/action-panel";
import { useReadableFile } from "../shared/file-actions";
import { EntryRow } from "./entry-row";
import type { BrowseEntryRowProps } from "./types";

/** Browse targets push in with ⏎; other rows open in Voyager. */
export function BrowseEntryRow({
  entry,
  target,
  detailTarget,
  containingFolder,
  mutation,
  onOpenInVoyager,
  ...row
}: BrowseEntryRowProps) {
  const file = useReadableFile(entry.kind === "file" ? entry.path : undefined, entry.fileSelection);
  return (
    <EntryRow
      {...row}
      entry={entry}
      file={file}
      actions={
        <SharedActionPanel
          plan={planRowActions({
            kind: entry.kind,
            hasPath: entry.path !== undefined,
            hasBrowseTarget: target != null,
          })}
          path={entry.path}
          fileSelection={entry.fileSelection}
          file={file}
          isFolder={entry.kind === "folder"}
          containingFolder={containingFolder}
          target={target}
          detailTarget={detailTarget}
          mutation={mutation}
          onOpenInVoyager={onOpenInVoyager}
        />
      }
    />
  );
}
