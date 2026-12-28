import type { LaunchProps } from "@raycast/api";
import { runVolumeShortcut } from "./lib/command-feedback";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.VolumeDown }>,
) {
  await runVolumeShortcut(-1, props.arguments?.steps);
}
