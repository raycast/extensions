import { LaunchProps } from "@raycast/api";
import { runMove } from "./shared";

export default async function Command({
  arguments: args,
}: LaunchProps<{ arguments: { source: string; destination: string } }>) {
  await runMove("swap", args.source, args.destination);
}
