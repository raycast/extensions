import { LaunchProps } from "@raycast/api";
import { launchCleanShotForFiles } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.Annotate }>) {
  await launchCleanShotForFiles("annotate", props.arguments?.filepath, "ask");
}
