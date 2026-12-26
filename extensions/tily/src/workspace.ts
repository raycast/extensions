import { LaunchProps } from "@raycast/api";
import { tily } from "./tily";

export default async function Command(props: LaunchProps<{ arguments: { number: string } }>) {
  const n = props.arguments.number.trim();
  await tily(`workspace/${encodeURIComponent(n)}`);
}
