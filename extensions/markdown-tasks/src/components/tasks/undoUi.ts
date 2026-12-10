import { Keyboard, showToast, Toast } from "@raycast/api";
import { undoLast, withUndo } from "../../api/taskUndo";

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
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't undo",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export const UNDO_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "z" },
  Windows: { modifiers: ["ctrl"], key: "z" },
};

/** Runs a change to one or more notes, recording it for undo; the success toast offers Undo. */
export async function runUndoable(opts: {
  rootPath: string;
  files: string[];
  work: () => Promise<void>;
  success: string;
  message?: string;
  reload: () => Promise<void>;
}): Promise<boolean> {
  try {
    await withUndo(
      opts.rootPath,
      opts.files,
      opts.message ? `${opts.success}: ${opts.message}` : opts.success,
      opts.work
    );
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
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't update task",
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}
