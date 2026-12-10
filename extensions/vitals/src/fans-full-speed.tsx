import { LaunchProps, showHUD } from "@raycast/api";
import { minutes, quick } from "./lib/quick";

export default async function FansFullSpeed(props: LaunchProps<{ arguments: Arguments.FansFullSpeed }>) {
  const count = minutes(props.arguments.minutes, 15, 120);
  if (count === undefined) {
    await showHUD("Give minutes from 1 to 120");
    return;
  }
  await quick(
    ["fans", "max", String(count)],
    `The fans are at full speed for ${count} minutes`,
    "Couldn't set the fans",
  );
}
