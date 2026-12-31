import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.MouseDisplayId }>,
) {
  await runControl("mouse-display-id", props.arguments.target);
}
