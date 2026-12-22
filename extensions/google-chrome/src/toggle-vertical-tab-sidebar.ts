import { closeMainWindow, showToast, Toast } from "@raycast/api";
import { toggleSidebar } from "swift:../swift";

export default async function Command() {
  try {
    await Promise.all([closeMainWindow(), toggleSidebar()]);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not toggle Chrome's vertical tab sidebar",
      message: error instanceof Error ? error.message : undefined,
    });
  }
}
