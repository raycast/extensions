import { LaunchProps } from "@raycast/api";
import { launchCleanShotForFiles } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.AddQuickAccessOverlay }>) {
  await launchCleanShotForFiles("add-quick-access-overlay", props.arguments?.filepath, "fail");
}
