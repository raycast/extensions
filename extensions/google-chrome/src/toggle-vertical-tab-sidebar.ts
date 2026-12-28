import { closeMainWindow } from "@raycast/api";
import { toggleSidebar } from "swift:../swift";

export default async function Command() {
  try {
    await Promise.all([closeMainWindow(), toggleSidebar()]);
  } catch (error) {
    const { showFailureToast } = await import("@raycast/utils");
    await showFailureToast(error, { title: "Could not toggle Chrome's vertical tab sidebar" });
  }
}
