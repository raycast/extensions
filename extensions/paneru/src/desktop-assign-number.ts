import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.DesktopAssignNumber }>,
) {
  await runControl("desktop-assign-number", props.arguments.target);
}
