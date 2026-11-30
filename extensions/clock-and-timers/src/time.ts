import { environment, LaunchType, showHUD, updateCommandMetadata } from "@raycast/api";

export default async function Command() {
  const now = new Date();
  await updateCommandMetadata({
    subtitle: now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
  });
  if (environment.launchType === LaunchType.UserInitiated) {
    await showHUD(now.toLocaleTimeString());
  }
}
