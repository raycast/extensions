import { LaunchProps } from "@raycast/api";
import { wrong } from "./lib/quick";
import { change, wholeNumber } from "./lib/soundbar";

export default async function SetAppVolume(props: LaunchProps<{ arguments: Arguments.SetAppVolume }>) {
  const level = wholeNumber(props.arguments.percent, 0, 200);
  if (level === undefined) return wrong("Give a volume from 0 to 200");
  await change(["set", ...props.arguments.app.trim().split(/\s+/), String(level)], "Couldn't set the volume");
}
