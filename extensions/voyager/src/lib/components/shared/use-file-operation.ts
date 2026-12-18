import { showToast, Toast } from "@raycast/api";
import { useEffect, useRef } from "react";
import type { OperationOutcome } from "$lib/voyager/operations";

const titles = {
  duplicate: ["Duplicating…", "Duplicated", "Couldn’t Duplicate Item"],
  rename: ["Renaming…", "Renamed", "Couldn’t Rename Item"],
  edit: ["Saving…", "Saved Changes", "Couldn’t Confirm All Changes"],
  copy: ["Copying…", "Copied", "Failed to Copy Item"],
  move: ["Moving…", "Moved", "Failed to Move Item"],
  trash: ["Moving to Trash…", "Moved to Trash", "Failed to Move Item to Trash"],
  create: ["Creating Folder…", "Created Folder", "Couldn’t Create Folder"],
} as const;

export function useFileOperation(onMutated: (destination?: string) => void, onSuccess?: () => void) {
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return async (kind: keyof typeof titles, run: () => Promise<OperationOutcome>, destination?: string) => {
    if (busy.current) return false;
    busy.current = true;
    try {
      const [running, done, failed] = titles[kind];
      const toast = await showToast({ style: Toast.Style.Animated, title: running });
      const outcome = await run();
      toast.style = outcome === "done" ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = outcome === "done" ? done : failed;
      toast.message = outcomeMessage(outcome);
      if (
        kind === "trash" ||
        outcome === "done" ||
        outcome === "target_missing" ||
        outcome === "unconfirmed" ||
        outcome === "edit_unconfirmed" ||
        outcome === "recovery_required"
      ) {
        onMutated(destination);
      }
      // Esc can dismiss the form while the operation is still running.
      if (outcome === "done" && mounted.current) onSuccess?.();
      return outcome === "done";
    } finally {
      busy.current = false;
    }
  };
}

function outcomeMessage(outcome: OperationOutcome): string | undefined {
  switch (outcome) {
    case "invalid_name":
      return "Choose a different name.";
    case "invalid_destination":
      return "Choose a folder outside the item you selected.";
    case "target_missing":
      return "The item or destination changed. Select it again.";
    case "destination_exists":
      return "An item with the same name already exists there.";
    case "permission_denied":
      return "Raycast doesn't have access to the item or destination.";
    case "edit_unconfirmed":
      return "Check the name, tags, and comment before trying again.";
    case "unconfirmed":
      return "Check the item and destination in Finder before trying again.";
    case "recovery_required":
      return "Look for the item in a Voyager Recovery folder at its original location.";
    default:
      return undefined;
  }
}
