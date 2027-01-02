import { open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export async function openAccountSwapper(command: "next" | "accounts") {
  try {
    await open(`forit-account-swapper-desktop://${command}`);
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not open Account Swapper Desktop",
      primaryAction: {
        title: "Open Setup Instructions",
        onAction: () =>
          open(
            "https://github.com/ForITLLC/AccountSwapper/blob/main/README.md",
          ),
      },
    });
  }
}
