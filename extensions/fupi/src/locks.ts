import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { isLockedError, Link } from "./api";

export interface LockedChange {
  /** What will happen, as a question, like "Turn it off anyway?". */
  question: string;
  /** The confirm button, like "Turn Off". */
  button: string;
  /** Said after the reason the link is locked, like "This cannot be undone." */
  warning?: string;
}

/** Asks before changing or deleting a locked link. */
export function confirmLockedChange(
  link: Pick<Link, "short_url">,
  change: LockedChange,
  lockedSinceLoaded = false,
): Promise<boolean> {
  return confirmAlert({
    title: `${link.short_url} is locked`,
    message: [
      lockedSinceLoaded
        ? "Someone locked this link after the list loaded."
        : "It is locked so it is not changed by accident, for example a link people already have on an invoice.",
      change.warning,
      change.question,
    ]
      .filter(Boolean)
      .join(" "),
    primaryAction: {
      title: change.button,
      style: Alert.ActionStyle.Destructive,
    },
  });
}

/**
 * Runs a change that Fupi refuses on a locked link unless it is confirmed
 * (a new destination, ending or status, or deleting it). A link known to be
 * locked is asked about first. One that was locked after it loaded is
 * refused with link_locked: then ask, and send it again confirmed.
 *
 * Returns false when the person chose not to go ahead.
 */
export async function runLockedChange(
  link: Pick<Link, "short_url" | "locked">,
  change: LockedChange,
  run: (confirmLocked: boolean) => Promise<void>,
): Promise<boolean> {
  if (link.locked) {
    if (!(await confirmLockedChange(link, change))) return false;
    await run(true);
    return true;
  }
  try {
    await run(false);
    return true;
  } catch (e) {
    if (!isLockedError(e)) throw e;
    if (!(await confirmLockedChange(link, change, true))) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Not changed",
        message: "The link is locked.",
      });
      return false;
    }
    await run(true);
    return true;
  }
}
