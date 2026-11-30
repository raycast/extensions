import { LaunchProps, open, showHUD } from "@raycast/api";
import { chatUrl, selectionOrClipboard } from "./flisk";

export default async function Command(props: LaunchProps<{ arguments: { task?: string } }>) {
  const typed = props.arguments.task?.trim() ?? "";
  const text = typed || (await selectionOrClipboard());
  await open(text ? chatUrl(text) : "https://chat.flisk.si/");
  await showHUD("Opening Flisk Chat");
}
