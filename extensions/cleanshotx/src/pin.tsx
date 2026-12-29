import { LaunchProps } from "@raycast/api";
import { launchCleanShotForFiles } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.Pin }>) {
  await launchCleanShotForFiles("pin", props.arguments?.filepath, "ask");
}
