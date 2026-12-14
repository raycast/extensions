import { planRowActions } from "$lib/voyager/browse";
import { SharedActionPanel } from "../shared/action-panel";
import type { EntryRowActionPanelProps } from "./types";

/** Browse targets push in with ⏎; other rows open in Voyager. */
export const EntryRowActionPanel = ({
  entry,
  target,
  detailTarget,
  mutation,
  onOpenInVoyager,
}: EntryRowActionPanelProps) => (
  <SharedActionPanel
    plan={planRowActions({ kind: entry.kind, hasPath: entry.path !== undefined, hasBrowseTarget: target != null })}
    path={entry.path}
    fileSelection={entry.fileSelection}
    target={target}
    detailTarget={detailTarget}
    mutation={mutation}
    onOpenInVoyager={onOpenInVoyager}
  />
);
