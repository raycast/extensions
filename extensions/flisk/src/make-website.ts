import { LaunchProps, open, showHUD } from "@raycast/api";
import { chatUrl } from "./flisk";

export default async function Command(props: LaunchProps<{ arguments: { idea: string } }>) {
  await open(chatUrl(`Make a website: ${props.arguments.idea.trim()}`));
  await showHUD("Building your website in Flisk Chat");
}
