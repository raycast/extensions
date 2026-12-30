import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.DesktopReorderNumber }>,
) {
  await runControl("desktop-reorder-number", props.arguments.target);
}
