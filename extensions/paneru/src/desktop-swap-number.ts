import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.DesktopSwapNumber }>,
) {
  await runControl("desktop-swap-number", props.arguments.target);
}
