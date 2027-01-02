import { environment, LaunchType } from "@raycast/api";
import { refreshSongs } from "./sonora";
import { toggle } from "./toggle";

export default async function ToggleShuffle() {
  await toggle("shuffle", { on: "Shuffle on", off: "Shuffle off" });
  if (environment.launchType === LaunchType.Background) return;
  // Shuffling changes what comes next.
  await refreshSongs(["next-track"]);
}
