import { LaunchProps } from "@raycast/api";
import { wrong } from "./lib/quick";
import { change, wholeNumber } from "./lib/soundbar";

export default async function SetMacVolume(props: LaunchProps<{ arguments: Arguments.SetMacVolume }>) {
  const level = wholeNumber(props.arguments.percent, 0, 100);
  if (level === undefined) return wrong("Give a volume from 0 to 100");
  await change(["volume", String(level)], "Couldn't set the Mac's volume");
}
