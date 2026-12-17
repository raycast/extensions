import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.DesktopFocusNumber }>,
) {
  await runControl("desktop-focus-number", props.arguments.target);
}
