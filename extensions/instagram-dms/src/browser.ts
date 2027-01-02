import { getPreferenceValues, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { recordRecent } from "./contacts";
import { LaunchTarget } from "./instagram";

export async function openInstagramLink(url: string): Promise<boolean> {
  try {
    await open(url, getPreferenceValues<Preferences>().browser);
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Instagram" });
    return false;
  }
}

export async function openLaunchTarget(target: LaunchTarget): Promise<boolean> {
  if (!(await openInstagramLink(target.url))) return false;

  try {
    if (target.kind === "user") {
      await recordRecent("user", target.username);
    } else {
      await recordRecent("group", target.threadId);
    }
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Update Recents" });
  }
  return true;
}
