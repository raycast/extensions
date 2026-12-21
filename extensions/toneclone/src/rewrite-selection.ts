import { LaunchProps } from "@raycast/api";
import { runOnSelection } from "./utils/selection-action";

export default async function Command(props: LaunchProps<{ arguments: Arguments.RewriteSelection }>) {
  await runOnSelection("rewrite", props.arguments.instructions);
}
