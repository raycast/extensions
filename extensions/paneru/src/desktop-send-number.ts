import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.DesktopSendNumber }>,
) {
  await runControl("desktop-send-number", props.arguments.target);
}
