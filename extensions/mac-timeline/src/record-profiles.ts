import { environment, LaunchType, showHUD } from "@raycast/api";
import { compareProfilesNow, recordInBackground } from "./lib/profileSources";
import { profileStore } from "./profileStore";

export default async function Command() {
  if (environment.launchType === LaunchType.Background) {
    // Silent: a failed report leaves the stored state, and the timeline reports it.
    await recordInBackground(profileStore).catch(() => {});
    return;
  }
  try {
    const { added, count, problems } = await compareProfilesNow(profileStore);
    const changes = added.length === 1 ? "1 profile change" : `${added.length} profile changes`;
    await showHUD(problems[0] ?? (added.length > 0 ? `Recorded ${changes}` : `Recorded ${count} profiles, no changes`));
  } catch (error) {
    await showHUD(`Could not record profiles: ${error instanceof Error ? error.message : String(error)}`);
  }
}
