import { clearWithFeedback } from "./clear-notifications.ts";

/**
 * Add the frontmost app to the exclusions for this invocation without modifying its
 * saved protection.
 */
export default async function Command(): Promise<void> {
  await clearWithFeedback("except-current");
}
