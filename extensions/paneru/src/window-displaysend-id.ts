import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.WindowDisplaysendId }>,
) {
  await runControl("window-displaysend-id", props.arguments.target);
}
