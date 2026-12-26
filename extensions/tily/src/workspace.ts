import { LaunchProps, showHUD } from "@raycast/api";
import { tily } from "./tily";

export default async function Command(props: LaunchProps<{ arguments: Arguments.Workspace }>) {
  const n = Number(props.arguments.number.trim());
  if (!Number.isInteger(n) || n < 1 || n > 9) {
    await showHUD("Enter a workspace number from 1 to 9");
    return;
  }
  await tily(`workspace/${n}`, `Workspace ${n}`);
}
