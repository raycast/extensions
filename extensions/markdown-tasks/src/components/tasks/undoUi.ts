import { Keyboard, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { lastUndo, PartialTaskUpdateError, undoLast, withUndo } from "../../api/taskUndo";

/** Undoes the most recent task change, then refreshes the list. */
export async function undoAndReload(reload: () => Promise<void>): Promise<void> {
  try {
    const entry = await undoLast();
    if (!entry) {
      await showToast({ style: Toast.Style.Failure, title: "Nothing to undo" });
      return;
    }
    await reload();
    await showToast({ style: Toast.Style.Success, title: "Undone", message: entry.label });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't undo" });
  }
}

export const UNDO_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "z" },
  Windows: { modifiers: ["ctrl"], key: "z" },
};

/** Runs a change to one or more notes, recording it for undo; the success toast offers Undo. */
export async function runUndoable(opts: {
  work: () => Promise<void>;
  success: string;
  message?: string;
  reload: () => Promise<void>;
}): Promise<boolean> {
  try {
    await withUndo(opts.message ? `${opts.success}: ${opts.message}` : opts.success, opts.work);
    await showToast({
      style: Toast.Style.Success,
      title: opts.success,
      message: opts.message,
      primaryAction: {
        title: "Undo",
        shortcut: UNDO_SHORTCUT,
        onAction: (toast) => {
          toast.hide();
          undoAndReload(opts.reload);
        },
      },
    });
    return true;
  } catch (error) {
    if (error instanceof PartialTaskUpdateError) {
      await showFailureToast(error, {
        title: "Only Some Note Changes Were Saved",
        primaryAction: {
          title: "Undo Saved Changes",
          onAction: async (toast) => {
            if (lastUndo() !== error.entry) {
              await showFailureToast(new Error("Undo the more recent change first."), {
                title: "Couldn't undo this update",
              });
              return;
            }
            toast.hide();
            await undoAndReload(opts.reload);
          },
        },
      });
      await opts.reload().catch(() => undefined);
    } else {
      await showFailureToast(error, { title: "Couldn't update task" });
    }
    return false;
  }
}
