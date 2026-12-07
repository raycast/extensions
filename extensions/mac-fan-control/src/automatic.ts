import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { setAutomatic } from "macos-fan-control-client";
import { describeError } from "./install";
import { setupPrimaryAction } from "./setup";

export default async function Command() {
  try {
    await setAutomatic();
    await showHUD("Fans on automatic");
  } catch (error) {
    await showFailureToast(describeError(error), {
      title: "Failed",
      primaryAction: setupPrimaryAction(error),
    });
  }
}
