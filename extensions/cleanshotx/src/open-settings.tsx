import { LaunchProps } from "@raycast/api";
import { launchCleanShot } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.OpenSettings }>) {
  await launchCleanShot("open-settings", { tab: props.arguments?.tab });
}
