import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.DesktopMoveNumber }>,
) {
  await runControl("desktop-move-number", props.arguments.target);
}
