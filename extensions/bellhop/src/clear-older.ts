import { clearWithFeedback } from "./clear-notifications.ts";

/**
 * Apply the age preference to whole app histories. The engine excludes mixed-age and
 * undated sources.
 */
export default async function Command(): Promise<void> {
  await clearWithFeedback("older");
}
