import type { LaunchProps } from "@raycast/api";
import { setVolume } from "./broadcasts";
import { command } from "./feedback";

export default function SetVolume({ arguments: args }: LaunchProps<{ arguments: Arguments.SetVolume }>) {
  return command(async () => "Broadcasts volume: " + (await setVolume(args.volume)) + "%");
}
