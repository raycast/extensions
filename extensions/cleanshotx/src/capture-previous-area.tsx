import { LaunchProps } from "@raycast/api";
import { launchCleanShot } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.CapturePreviousArea }>) {
  await launchCleanShot("capture-previous-area", { action: props.arguments?.action });
}
