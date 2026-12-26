import { LaunchProps, showHUD } from "@raycast/api";
import { savedLayoutNames, tily } from "./tily";

export default async function Command(props: LaunchProps<{ arguments: Arguments.ApplyLayout }>) {
  const name = props.arguments.name.trim();
  if (!name) {
    await showHUD("Enter the name of a layout saved in Tily");
    return;
  }
  const names = await savedLayoutNames();
  const layout = names.find((n) => n.localeCompare(name, undefined, { sensitivity: "accent" }) === 0);
  if (!layout) {
    await showHUD(
      names.length > 0
        ? `No layout named “${name}”. Saved layouts: ${names.join(", ")}`
        : "No saved layouts yet — save one from Tily's menu first",
    );
    return;
  }
  await tily(`layout/${encodeURIComponent(layout)}`, `Applied layout “${layout}”`);
}
