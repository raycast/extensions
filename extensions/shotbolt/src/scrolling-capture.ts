import { LaunchProps } from "@raycast/api";
import { runShotbolt, showFailure } from "./shotbolt";

export default async function Command({
  arguments: { direction },
}: LaunchProps<{
  arguments: Arguments.ScrollingCapture;
}>) {
  if (direction && direction !== "up" && direction !== "down") {
    await showFailure("Invalid scrolling direction", "Choose Up or Down.");
    return;
  }

  await runShotbolt("scrolling-capture", direction ? { direction } : undefined);
}
