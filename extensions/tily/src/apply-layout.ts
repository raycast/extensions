import { LaunchProps } from "@raycast/api";
import { tily } from "./tily";

export default async function Command(props: LaunchProps<{ arguments: { name: string } }>) {
  await tily(`layout/${encodeURIComponent(props.arguments.name.trim())}`, `Layout “${props.arguments.name.trim()}”`);
}
