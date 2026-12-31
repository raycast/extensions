import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.WindowVirtualsendnumNumber }>,
) {
  await runControl("window-virtualsendnum-number", props.arguments.target);
}
