import { environment, LaunchType, showHUD } from "@raycast/api";
import { compareProfilesNow, describeRecording, recordInBackground } from "./lib/profileSources";
import { profileStore } from "./profileStore";

export default async function Command() {
  if (environment.launchType === LaunchType.Background) {
    // Silent: a failed report leaves the stored state, and the timeline reports it.
    await recordInBackground(profileStore).catch(() => {});
    return;
  }
  try {
    await showHUD(describeRecording(await compareProfilesNow(profileStore)));
  } catch (error) {
    await showHUD(`Could not record profiles: ${error instanceof Error ? error.message : String(error)}`);
  }
}
