import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.DesktopPinNumber }>,
) {
  await runControl("desktop-pin-number", props.arguments.target);
}
