import type { LaunchProps } from "@raycast/api";
import { runControl } from "./lib/paneru";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.WindowVirtualmovenumNumber }>,
) {
  await runControl("window-virtualmovenum-number", props.arguments.target);
}
