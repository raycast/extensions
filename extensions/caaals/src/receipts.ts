import { showToast, Toast } from "@raycast/api";
import { ApiError, deleteDiaryEntry, removePlan } from "./api";
import type { DiaryEntry } from "./types";
import { errorMessage } from "./utils";

/**
 * Every change ends on one receipt, with Undo where the change can be put back
 * exactly. Where it cannot, no Undo is offered.
 *
 * `undo` does the putting back. `undone` is what the toast says after it and
 * `after` runs once it worked (reload the list).
 */
export interface Receipt {
  title: string;
  message?: string;
  undo?: () => Promise<void>;
  undone?: string;
  after?: () => void;
}

/** Show progress, run the change, end on its receipt. Returns false when the change did not happen. */
export async function withReceipt(
  doing: string,
  failed: string,
  change: () => Promise<Receipt>,
  toast?: Toast,
): Promise<boolean> {
  const shown = toast ?? (await showToast({ style: Toast.Style.Animated, title: doing }));
  shown.style = Toast.Style.Animated;
  shown.title = doing;
  shown.message = undefined;
  shown.primaryAction = undefined;
  try {
    const receipt = await change();
    showReceipt(shown, receipt);
    return true;
  } catch (err) {
    shown.style = Toast.Style.Failure;
    shown.title = failed;
    shown.message = errorMessage(err);
    return false;
  }
}

function showReceipt(toast: Toast, receipt: Receipt) {
  toast.style = Toast.Style.Success;
  toast.title = receipt.title;
  toast.message = receipt.message;
  const undo = receipt.undo;
  if (!undo) {
    toast.primaryAction = undefined;
    return;
  }
  const action: Toast.ActionOptions = {
    title: "Undo",
    shortcut: { modifiers: ["cmd"], key: "z" },
    onAction: async (shown) => {
      shown.style = Toast.Style.Animated;
      shown.title = "Undoing";
      shown.message = undefined;
      shown.primaryAction = undefined;
      try {
        await undo();
        shown.style = Toast.Style.Success;
        shown.title = receipt.undone ?? "Undone";
        receipt.after?.();
      } catch (err) {
        // Nothing was put back, so Undo stays on offer.
        shown.style = Toast.Style.Failure;
        shown.title = "Couldn't undo that";
        shown.message = errorMessage(err);
        shown.primaryAction = { ...action, title: "Try Undo Again" };
      }
    },
  };
  toast.primaryAction = action;
}

/**
 * An Undo that can be reached two ways (the toast and the screen) and must run
 * once. A second call gets the first one's outcome. A failed one can be tried again.
 */
export function once(undo: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | null = null;
  return () => {
    running ??= undo().catch((err) => {
      running = null;
      throw err;
    });
    return running;
  };
}

export async function showFailure(title: string, err: unknown): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title, message: errorMessage(err) });
}

/**
 * An Undo made of several requests. Each step runs once: trying again after one
 * failed picks up at that step, so what was already put back is not asked for
 * a second time. A second call gets the first one's outcome, as with `once`.
 */
export function inSteps(steps: (() => Promise<unknown>)[]): () => Promise<void> {
  let next = 0;
  return once(async () => {
    while (next < steps.length) {
      await steps[next]!();
      next += 1;
    }
  });
}

/** A removal that finds the row already gone has nothing left to do. */
export async function gone(removal: Promise<unknown>): Promise<void> {
  try {
    await removal;
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 404)) throw err;
  }
}

/**
 * The Undo of entries that were just written. Logged food is deleted. A planned
 * meal is dropped, once per meal (dropping one entry drops the planned rest of
 * its meal). One request per step, so an Undo that failed half way carries on
 * from there when it is tried again.
 */
export function undoWritten(entries: DiaryEntry[]): () => Promise<void> {
  const steps: (() => Promise<void>)[] = [];
  const droppedMeals = new Set<string>();
  for (const entry of entries) {
    if (entry.status === "planned") {
      const meal = entry.mealGroupId ?? entry.id;
      if (droppedMeals.has(meal)) continue;
      droppedMeals.add(meal);
      steps.push(() => gone(removePlan(entry.id)));
    } else {
      steps.push(() => gone(deleteDiaryEntry(entry.id)));
    }
  }
  return inSteps(steps);
}
