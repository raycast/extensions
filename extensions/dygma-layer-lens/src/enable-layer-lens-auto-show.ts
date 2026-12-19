import type { LaunchProps } from "@raycast/api";
import { run } from "./command";

export default async function command({
  arguments: args,
}: LaunchProps<{ arguments: Arguments.EnableLayerLensAutoShow }>) {
  await run("enable-auto", args.seconds);
}
