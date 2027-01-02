import { Alert, confirmAlert, showHUD, trash } from "@raycast/api";
import { basename } from "node:path";
import { journalFor } from "./lib/create-flow";
import { showFailure } from "./lib/feedback";
import { undoOperation } from "./lib/operations/undo";
import { getPrefs } from "./lib/prefs";

export default async function Command() {
  const prefs = getPrefs();
  try {
    const journal = journalFor(prefs);
    const op = await journal.latestUndoable();
    if (!op) {
      await showHUD(prefs.operationHistory ? "Nothing to undo" : "Operation history is off in preferences");
      return;
    }
    if (prefs.confirmDestructive) {
      const names = op.items.map((i) => basename(i.path)).join(", ");
      const ok = await confirmAlert({
        title: `Undo “${op.label}”?`,
        message: `${names} will move to the Trash if it hasn't changed.`,
        primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) {
        return;
      }
    }
    const result = await undoOperation(op, (path) => trash(path));
    await journal.setStatus(op.id, result.status);
    await showHUD(result.summary);
  } catch (error) {
    await showFailure(error, "Couldn't undo");
  }
}
