import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { setMaximum } from "macos-fan-control-client";
import { describeError, needsSetup } from "./install";
import { openCommand } from "./launch";

export default async function Command() {
  try {
    await setMaximum();
    await showHUD("Fans at maximum");
  } catch (error) {
    await showFailureToast(describeError(error), {
      title: "Failed",
      primaryAction:
        error instanceof Error && needsSetup(error)
          ? {
              title: "Set up Fan Control",
              onAction: () =>
                openCommand(
                  "fan-control-setup",
                  "Could not open Set Up Fan Control",
                ),
            }
          : undefined,
    });
  }
}
