import { LaunchProps } from "@raycast/api";
import { isValidCleanShotDisplay, launchCleanShot, showFailure } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.CaptureFullscreen }>) {
  const { action, cursor } = props.arguments ?? {};
  const display = props.arguments?.display?.trim();

  if (display && !isValidCleanShotDisplay(display)) {
    return showFailure("Invalid display", "Display must be a whole number, starting at 1 for the main display");
  }

  await launchCleanShot("capture-fullscreen", { display, cursor, action });
}
