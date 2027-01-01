import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { deliverCode, findCodes, preferredDelivery } from "./lib/deliverCode";
import { showSparkFailure } from "./lib/ui";

/// No window unless there's a choice to make: one code is pasted or copied,
/// none shows a failure toast, and only several open Pick Verification Code.
export default async function Command() {
  try {
    const matches = await findCodes();
    if (matches.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "No verification codes in the last 10 minutes" });
    } else if (matches.length === 1) {
      await deliverCode(matches[0].code, preferredDelivery());
    } else {
      await launchCommand({ name: "pick-verification-code", type: LaunchType.UserInitiated, context: { matches } });
    }
  } catch (error) {
    await showSparkFailure(error, "Couldn't look for verification codes");
  }
}
