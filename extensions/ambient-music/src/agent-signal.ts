import { LaunchProps } from "@raycast/api";
import { signal } from "./lib";

export default async function Command(props: LaunchProps<{ arguments: Arguments.AgentSignal }>) {
  signal(props.arguments.event || "done");
}
