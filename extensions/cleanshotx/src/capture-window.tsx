import { LaunchProps } from "@raycast/api";
import { launchCleanShot } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.CaptureWindow }>) {
  await launchCleanShot("capture-window", { action: props.arguments?.action });
}
