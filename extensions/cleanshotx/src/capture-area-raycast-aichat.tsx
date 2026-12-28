import { AI, environment, showToast } from "@raycast/api";
import { launchCleanShot } from "./utils";

export default async function Command() {
  if (!environment.canAccess(AI)) {
    await showToast({ title: "Command requires Pro subscription" });
    return;
  }

  await launchCleanShot("capture-area-raycast-aichat");
}
