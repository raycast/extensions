import { LaunchProps } from "@raycast/api";
import { startStayAwake } from "./ephedrine";

export default async function Command(props: LaunchProps<{ arguments: Arguments.StayAwake }>) {
  await startStayAwake(Number(props.arguments.duration ?? "0") || 0);
}
