import { LaunchProps } from "@raycast/api";
import { runMove } from "./shared";

export default async function Command({
  arguments: args,
}: LaunchProps<{ arguments: Arguments.GatherWindows }>) {
  await runMove("gather", undefined, args.destination);
}
