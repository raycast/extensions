import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { setMaximum } from "macos-fan-control-client";
import { describeError } from "./install";
import { setupPrimaryAction } from "./setup";

export default async function Command() {
  try {
    await setMaximum();
    await showHUD("Fans at maximum");
  } catch (error) {
    await showFailureToast(describeError(error), {
      title: "Failed",
      primaryAction: setupPrimaryAction(error),
    });
  }
}
