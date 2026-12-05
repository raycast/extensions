import { open, showToast, Toast } from "@raycast/api";

export async function openAccountSwapper(command: "next" | "accounts") {
  try {
    await open(`forit-account-swapper://${command}`);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Account Swapper",
      message: "Install and open the Account Swapper Mac app, then try again.",
    });
  }
}
