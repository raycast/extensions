import { closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openSubscription } from "./license";

/** Opens Stripe's billing portal for this Mac's license: cancel, change card, receipts. */
export default async function Command() {
  try {
    await closeMainWindow();
    await openSubscription();
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't open your subscription" });
  }
}
