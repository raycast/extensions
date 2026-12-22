import { LaunchProps, showToast, Toast } from "@raycast/api";
import { runAction } from "./maczones";

const isNumber = (text: string) => /^[1-9]\d*$/.test(text);

export default async function Command(props: LaunchProps<{ arguments: { zone: string; display?: string } }>) {
  const zone = props.arguments.zone.trim();
  const display = props.arguments.display?.trim() ?? "";
  if (!isNumber(zone) || (display && !isNumber(display))) {
    await showToast({ style: Toast.Style.Failure, title: "Use a number, such as 2" });
    return;
  }
  await runAction("zone", { number: zone, display });
}
