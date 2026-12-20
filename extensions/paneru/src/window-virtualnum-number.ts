import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.WindowVirtualnumNumber }>,
) {
  await runControl("window-virtualnum-number", props.arguments.target);
}
