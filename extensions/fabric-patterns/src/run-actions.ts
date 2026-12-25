import { Alert } from "@raycast/api";
import type { RunRecord, StopOutcome } from "../lib/background";
import { shortTime } from "./deliver";

// What Fabric History and the Fabric Runs menu ask and say when a run is stopped or deleted, so both use the same words.

export const STOP_TITLE: Record<StopOutcome, string> = {
  stopped: "Stopped",
  stopping: "Still stopping. The list shows Stopped once it has ended",
  finished: "It had already finished",
  lost: "It had already ended without reporting back",
  refused: "Couldn't stop it safely",
};

/** A lost run isn't a success: it never reported how it ended. */
export const stopFailed = (outcome: StopOutcome) => outcome === "refused" || outcome === "lost";

/** Stopping throws away the partial answer, so it confirms first (ISC-37). */
export const stopAlert = (r: RunRecord): Alert.Options => ({
  title: "Stop this run?",
  message: `${r.pattern}: the partial answer isn't saved.`,
  primaryAction: { title: "Stop", style: Alert.ActionStyle.Destructive },
});

/** Deleting can't be undone, so it asks first and says what stays (ISC-134.2). */
export const deleteAlert = (r: RunRecord): Alert.Options => ({
  title: "Delete this run?",
  message: `${r.pattern}, ${shortTime(r.startedAt)}: its record and answer go. An answer saved to your Save Folder stays.`,
  primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
});
