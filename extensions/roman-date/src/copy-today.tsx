import { Clipboard, launchCommand, LaunchProps, LaunchType, showHUD } from "@raycast/api";
import { getRomanDateOptions } from "./lib/preferences";
import { toRomanDate, today } from "./lib/roman-calendar";

type LaunchContext = { refreshMenuBar?: boolean };

export default async function Command(props: LaunchProps<{ launchContext?: LaunchContext }>) {
  // Raycast rejects a command launching itself, so the menu bar command asks this one to redraw it
  // in the background after Remove from Menu Bar.
  if (props.launchContext?.refreshMenuBar) {
    await launchCommand({ name: "menu-bar", type: LaunchType.Background });
    return;
  }

  const result = toRomanDate(today(), getRomanDateOptions());
  const text = `${result.abbreviated} ${result.yearAbbreviated}`;
  try {
    await Clipboard.copy(text);
  } catch {
    await showHUD("Could not copy the Roman date");
    return;
  }
  await showHUD(`Copied · ${text}`);
}
