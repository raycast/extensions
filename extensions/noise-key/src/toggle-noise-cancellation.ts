import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { toggleNoiseCancellation } from "swift:../swift";

export default async function Command() {
  try {
    await showHUD(await toggleNoiseCancellation());
  } catch (error) {
    await showFailureToast(error, { title: "Could not toggle noise cancellation" });
  }
}
