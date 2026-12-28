import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.WindowDisplaymoveId }>,
) {
  await runControl("window-displaymove-id", props.arguments.target);
}
