import { LaunchProps, showHUD } from "@raycast/api";
import { isTilyInstalled, savedLayoutNames, showNotInstalled, tily } from "./tily";

export default async function Command(props: LaunchProps<{ arguments: Arguments.ApplyLayout }>) {
  const name = props.arguments.name.trim();
  if (!name) {
    await showHUD("Enter the name of a layout saved in Tily");
    return;
  }
  try {
    if (!(await isTilyInstalled())) {
      await showNotInstalled();
      return;
    }
  } catch (error) {
    await showHUD(`Couldn't check for Tily: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  const names = await savedLayoutNames();
  if (names === null) {
    await showHUD("Couldn't read Tily's saved layouts — open Tily once, then try again");
    return;
  }
  if (names.length === 0) {
    await showHUD("No saved layouts yet — save one from Tily's menu first");
    return;
  }
  const layout = names.find((n) => n.localeCompare(name, undefined, { sensitivity: "accent" }) === 0);
  if (!layout) {
    await showHUD(`No layout named “${name}”. Saved layouts: ${names.join(", ")}`);
    return;
  }
  await tily(`layout/${encodeURIComponent(layout)}`, `Applied layout “${layout}”`);
}
