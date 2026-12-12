import { clearWithFeedback } from "./clear-notifications.ts";

/**
 * Dismiss the frontmost app’s notifications, even if protected. An unresolved frontmost
 * app stops the operation.
 */
export default async function Command(): Promise<void> {
  await clearWithFeedback("current");
}
