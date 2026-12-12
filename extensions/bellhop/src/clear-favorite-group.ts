import { clearWithFeedback } from "./clear-notifications.ts";

/**
 * Use the favorite saved under the mutation lock. Never fall back to a global clear when
 * it is missing.
 */
export default async function Command(): Promise<void> {
  await clearWithFeedback("favorite");
}
