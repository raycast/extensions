import { closeMainWindow } from "@raycast/api";
import { openSubscription } from "./license";

/** Opens Stripe's billing portal for this Mac's license: cancel, change card, receipts. */
export default async function Command() {
  await closeMainWindow();
  await openSubscription();
}
