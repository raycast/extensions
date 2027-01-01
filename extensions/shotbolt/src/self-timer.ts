import { LaunchProps } from "@raycast/api";
import { runShotbolt, showFailure } from "./shotbolt";

export default async function Command({
  arguments: { mode, seconds },
}: LaunchProps<{ arguments: Arguments.SelfTimer }>) {
  const captureMode = mode || "area";
  if (
    captureMode !== "area" &&
    captureMode !== "window" &&
    captureMode !== "fullscreen"
  ) {
    await showFailure(
      "Invalid timer mode",
      "Choose Area, Window, or Fullscreen.",
    );
    return;
  }

  if (seconds && seconds !== "3" && seconds !== "5" && seconds !== "10") {
    await showFailure("Invalid timer delay", "Choose 3, 5, or 10 seconds.");
    return;
  }

  await runShotbolt(
    `capture-${captureMode}-timer`,
    seconds ? { seconds } : undefined,
  );
}
