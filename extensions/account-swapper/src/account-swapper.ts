import { open, showToast, Toast } from "@raycast/api";

export async function openAccountSwapper(command: "next" | "accounts") {
  try {
    await open(`forit-account-swapper-desktop://${command}`);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Account Swapper Desktop",
      message: "Install and open Account Swapper Desktop, then try again.",
    });
  }
}
