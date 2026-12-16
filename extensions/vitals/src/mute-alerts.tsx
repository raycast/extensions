import { LaunchProps, showHUD } from "@raycast/api";
import { minutes, quick } from "./lib/quick";

export default async function MuteAlerts(props: LaunchProps<{ arguments: Arguments.MuteAlerts }>) {
  const count = minutes(props.arguments.minutes, 60, 1440);
  if (count === undefined) {
    await showHUD("Give minutes from 1 to 1440");
    return;
  }
  const span = count % 60 === 0 ? `${count / 60} hour${count === 60 ? "" : "s"}` : `${count} minutes`;
  await quick(["mute", String(count)], `Vitals' alerts are muted for ${span}`, "Couldn't mute Vitals' alerts");
}
