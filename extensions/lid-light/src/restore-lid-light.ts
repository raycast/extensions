import { environment, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { resumeAutomatically, send } from "./helper";

export default async function RestoreLidLight() {
  try {
    if (environment.launchType === LaunchType.Background) {
      await resumeAutomatically();
    } else {
      await send({ operation: "status" });
      await showHUD("Lid Light ready");
    }
  } catch (error) {
    if (environment.launchType === LaunchType.UserInitiated) {
      await showFailureToast(error, { title: "Lid Light" });
    } else {
      console.error("Lid Light could not restore lighting", error);
    }
  }
}
