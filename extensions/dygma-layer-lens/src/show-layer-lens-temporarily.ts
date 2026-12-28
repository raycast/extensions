import type { LaunchProps } from "@raycast/api";
import { run } from "./command";

export default async function command({
  arguments: args,
}: LaunchProps<{ arguments: Arguments.ShowLayerLensTemporarily }>) {
  await run("preview", args.seconds);
}
