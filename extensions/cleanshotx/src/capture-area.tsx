import { LaunchProps } from "@raycast/api";
import { launchCleanShot } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.CaptureArea }>) {
  await launchCleanShot("capture-area", { action: props.arguments?.action });
}
