import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { stopHiding } from "./lib/hider";

export default async function Command() {
  try {
    await stopHiding();
    await showHUD("Protection icon shown");
  } catch (error) {
    await showFailureToast(error, { title: "Could not show the protection icon" });
  }
}
