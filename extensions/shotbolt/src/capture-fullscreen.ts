import { LaunchProps } from "@raycast/api";
import { captureRequest } from "./capture-options";
import { runShotbolt } from "./shotbolt";

export default async function Command({
  arguments: { action },
}: LaunchProps<{ arguments: Arguments.CaptureFullscreen }>) {
  await runShotbolt(...captureRequest("fullscreen", action));
}
