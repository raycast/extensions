import { environment, launchCommand, LaunchType } from "@raycast/api";
import { toggle } from "./toggle";

export default async function ToggleMute() {
  await toggle("mute", { on: "Muted", off: "Unmuted" });
  if (environment.launchType === LaunchType.Background) return;
  // Muting changes the level shown next to the Volume command. It fails if that command is disabled.
  await launchCommand({ name: "volume", type: LaunchType.Background }).catch(() => {});
}
