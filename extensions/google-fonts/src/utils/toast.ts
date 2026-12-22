import { Clipboard, Keyboard, showInFinder, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { errorText, tilde } from "./format";
import { logger } from "./logger";

/**
 * Raycast has one toast slot and a Toast handle has no identity: mutating an old handle changes
 * whatever toast is on screen now. Every long-running action in this extension goes through here,
 * so a result that lands after another action has shown its own toast gets a fresh toast instead
 * of overwriting that one.
 */
let epoch = 0;

export type OwnedToast = {
  /** Change the progress message, only while this toast still owns the slot. */
  update: (message: string) => void;
  finish: (options: Toast.Options) => Promise<void>;
  dismiss: () => void;
};

export async function startToast(options: Toast.Options): Promise<OwnedToast> {
  const mine = ++epoch;
  const toast = await showToast(options);
  return {
    update: (message) => {
      if (epoch === mine) toast.message = message;
    },
    finish: async (next) => {
      if (epoch === mine) {
        Object.assign(toast, { message: undefined, primaryAction: undefined, secondaryAction: undefined }, next);
      } else {
        epoch++;
        await showToast(next);
      }
    },
    // Never awaited: a rejected hide must not fail the work.
    dismiss: () => {
      if (epoch === mine) toast.hide().catch((error) => logger.debug("Toast hide failed", error));
    },
  };
}

/** For a toast shown without a progress phase. Still claims the slot so an older owner won't mutate it. */
export async function showOwnedToast(options: Toast.Options): Promise<void> {
  epoch++;
  await showToast(options);
}

const copyError = (error: unknown): Toast.ActionOptions => ({
  title: "Copy Error",
  onAction: () => Clipboard.copy(errorText(error)),
});

/** What a progress toast turns into when its work fails. */
export function failure(title: string, error: unknown): Toast.Options {
  return { style: Toast.Style.Failure, title, message: errorText(error), primaryAction: copyError(error) };
}

/** A failure with no progress toast before it. */
export async function showFailure(title: string, error: unknown, message?: string): Promise<void> {
  epoch++;
  await showFailureToast(error, { title, message, primaryAction: copyError(error) });
}

/** A toast action that reveals a path, reporting (with Copy Error) if it has since moved. */
export const revealAction = (path: string): Toast.ActionOptions => ({
  title: process.platform === "darwin" ? "Show in Finder" : "Show in File Explorer",
  shortcut: Keyboard.Shortcut.Common.Open,
  onAction: async () => {
    try {
      await showInFinder(path);
    } catch (error) {
      logger.error(`Show in Finder failed: ${tilde(path)}`, error);
      await showFailure("Couldn't show the folder", error);
    }
  },
});
