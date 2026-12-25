import { LaunchProps } from "@raycast/api";
import { runMove } from "./shared";

export default async function Command({
  arguments: args,
}: LaunchProps<{ arguments: Arguments.MoveAllWindows }>) {
  await runMove("move", args.source, args.destination);
}
